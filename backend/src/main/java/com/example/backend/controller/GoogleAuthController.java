package com.example.backend.controller;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClientResponseException;

import com.example.backend.database.DatabaseWorkerClient;
import com.example.backend.security.GoogleTokenVerifier;
import com.example.backend.security.GoogleTokenVerifier.GoogleIdentity;
import com.example.backend.security.JwtService;

import jakarta.servlet.http.HttpServletRequest;

@RestController
@RequestMapping("/api/v1/auth")
public class GoogleAuthController {

    private static final String REFRESH_COOKIE = "hanmate_refresh";
    private static final Duration REFRESH_TTL = Duration.ofDays(7);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final JwtService jwtService;
    private final DatabaseWorkerClient databaseWorkerClient;
    private final GoogleTokenVerifier googleTokenVerifier;
    private final List<String> allowedOrigins;
    private final boolean cookieSecure;

    public GoogleAuthController(
            JwtService jwtService,
            DatabaseWorkerClient databaseWorkerClient,
            GoogleTokenVerifier googleTokenVerifier,
            @Value("${security.auth.allowed-origins:http://localhost:5174}") String origins,
            @Value("${security.auth.cookie-secure:false}") boolean cookieSecure) {
        this.jwtService = jwtService;
        this.databaseWorkerClient = databaseWorkerClient;
        this.googleTokenVerifier = googleTokenVerifier;
        this.allowedOrigins = Arrays.stream(origins.split(","))
                .map(origin -> origin == null ? "" : origin.trim())
                .filter(origin -> !origin.isEmpty())
                .toList();
        this.cookieSecure = cookieSecure;
    }

    @PostMapping("/google")
    public ResponseEntity<?> googleLogin(
            @RequestBody GoogleLoginRequest request,
            HttpServletRequest servletRequest) {
        if (!isTrustedBrowserRequest(servletRequest)) {
            return forbiddenOrigin();
        }
        if (request == null || request.idToken() == null || request.idToken().isBlank()
                || request.idToken().length() > 10_000) {
            return badRequest("Google credential không hợp lệ");
        }

        final GoogleIdentity identity;
        try {
            identity = googleTokenVerifier.verify(request.idToken());
        } catch (java.security.GeneralSecurityException | java.io.IOException exception) {
            return unauthorizedGoogle();
        }
        if (identity == null) return unauthorizedGoogle();

        Map<String, Object> user = databaseWorkerClient.findUserByEmail(identity.email());
        if (user == null) {
            Map<String, Object> newUser = new java.util.LinkedHashMap<>();
            newUser.put("id", java.util.UUID.randomUUID().toString());
            newUser.put("email", identity.email());
            newUser.put("google_id", identity.subject());
            newUser.put("full_name", identity.fullName());
            newUser.put("email_verified", true);
            newUser.put("roles", List.of("STUDENT"));
            try {
                user = asMap(databaseWorkerClient.createUser(newUser).get("user"));
            } catch (RestClientResponseException exception) {
                if (exception.getStatusCode().value() != HttpStatus.CONFLICT.value()) throw exception;
                user = databaseWorkerClient.findUserByEmail(identity.email());
            }
        }

        if (user == null) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "success", false, "message", "Không thể tạo hoặc tìm tài khoản Google"));
        }
        if (!"ACTIVE".equals(stringValue(user.get("status")))) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "success", false, "message", "Tài khoản đã bị khóa hoặc không hoạt động"));
        }
        if (!isTrue(user.get("email_verified"))) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "success", false, "message", "Email của tài khoản chưa được xác minh"));
        }
        if (!identity.subject().equals(stringValue(user.get("google_id")))) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "success", false,
                    "code", "GOOGLE_ACCOUNT_LINK_REQUIRED",
                    "message", "Email này đã được sử dụng cho một tài khoản HanMate khác. Hãy đăng nhập bằng phương thức hiện tại của tài khoản đó."));
        }

        String userId = stringValue(user.get("id"));
        String email = stringValue(user.get("email"));
        List<String> roles = stringList(user.get("roles"));
        if (userId == null || email == null || roles.isEmpty()) {
            throw new IllegalStateException("User record is missing required authentication data");
        }

        String refreshToken = newRefreshToken();
        Map<String, Object> session;
        try {
            session = databaseWorkerClient.createSession(
                    userId, deviceInfo(servletRequest), sha256(refreshToken),
                    Instant.now().plus(REFRESH_TTL).toString());
        } catch (RestClientResponseException exception) {
            if (exception.getStatusCode().value() != HttpStatus.CONFLICT.value()) throw exception;
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "success", false,
                    "code", "MAX_ACTIVE_SESSIONS",
                    "message", "Tài khoản đã đạt giới hạn 3 thiết bị. Vui lòng đăng xuất một thiết bị trước."));
        }

        String sessionId = stringValue(session.get("sessionId"));
        if (sessionId == null) throw new IllegalStateException("Worker did not return a session ID");
        String accessToken = jwtService.generateToken(userId, email, roles, sessionId);
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, refreshCookie(refreshToken).toString())
                .body(Map.of(
                        "success", true,
                        "accessToken", accessToken,
                        "tokenType", "Bearer",
                        "expiresIn", 900,
                        "user", Map.of(
                                "id", userId,
                                "email", email,
                                "fullName", stringValue(user.get("full_name")) == null
                                        ? "" : stringValue(user.get("full_name")),
                                "roles", roles)));
    }

    private boolean isTrustedBrowserRequest(HttpServletRequest request) {
        String origin = request.getHeader("Origin");
        return origin != null && allowedOrigins.contains(origin)
                && "HanMate".equals(request.getHeader("X-Requested-With"));
    }

    private ResponseCookie refreshCookie(String token) {
        return ResponseCookie.from(REFRESH_COOKIE, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path("/api/v1/auth")
                .maxAge(REFRESH_TTL)
                .build();
    }

    private static String deviceInfo(HttpServletRequest request) {
        String agent = request.getHeader("User-Agent");
        if (agent == null) return "Unknown device";
        return agent.substring(0, Math.min(agent.length(), 255));
    }

    private static String newRefreshToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            return java.util.HexFormat.of().formatHex(digest);
        } catch (java.security.NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    private static Map<String, Object> asMap(Object value) {
        if (!(value instanceof Map<?, ?> map)) return null;
        @SuppressWarnings("unchecked")
        Map<String, Object> result = (Map<String, Object>) map;
        return result;
    }

    private static String stringValue(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static boolean isTrue(Object value) {
        return value instanceof Boolean ? Boolean.TRUE.equals(value)
                : value instanceof Number number ? number.intValue() == 1
                : "1".equals(String.valueOf(value)) || "true".equalsIgnoreCase(String.valueOf(value));
    }

    private static List<String> stringList(Object value) {
        if (!(value instanceof List<?> list)) return List.of();
        return list.stream().filter(String.class::isInstance).map(String.class::cast).toList();
    }

    private ResponseEntity<Map<String, Object>> forbiddenOrigin() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("success", false, "message", "Origin không được phép"));
    }

    private ResponseEntity<Map<String, Object>> badRequest(String message) {
        return ResponseEntity.badRequest().body(Map.of("success", false, "message", message));
    }

    private ResponseEntity<Map<String, Object>> unauthorizedGoogle() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("success", false, "message", "Google credential không hợp lệ"));
    }

    public record GoogleLoginRequest(String idToken) {}
}
