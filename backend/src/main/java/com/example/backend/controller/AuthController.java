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
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClientResponseException;

import com.example.backend.database.DatabaseWorkerClient;
import com.example.backend.security.JwtService;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private static final String REFRESH_COOKIE = "hanmate_refresh";
    private static final Duration REFRESH_TTL = Duration.ofDays(7);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final JwtService jwtService;
    private final DatabaseWorkerClient databaseWorkerClient;
    private final PasswordEncoder passwordEncoder;
    private final List<String> allowedOrigins;
    private final boolean cookieSecure;

    public AuthController(
            JwtService jwtService,
            DatabaseWorkerClient databaseWorkerClient,
            PasswordEncoder passwordEncoder,
            @Value("${security.auth.allowed-origins:http://localhost:5174}") String origins,
            @Value("${security.auth.cookie-secure:false}") boolean cookieSecure) {
        this.jwtService = jwtService;
        this.databaseWorkerClient = databaseWorkerClient;
        this.passwordEncoder = passwordEncoder;
        this.allowedOrigins = Arrays.stream(origins.split(","))
                .map(value -> value.trim())
                .filter(value -> !value.isEmpty())
                .toList();
        this.cookieSecure = cookieSecure;
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(
            @RequestBody LoginRequest request,
            HttpServletRequest servletRequest) {
        if (!isTrustedBrowserRequest(servletRequest)) {
            return forbiddenOrigin();
        }
        if (request == null || request.email() == null || request.password() == null
                || request.email().isBlank() || request.password().isBlank()
                || request.email().length() > 254
                || !request.email().trim().matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false, "message", "Email hoặc mật khẩu không hợp lệ"));
        }

        Map<String, Object> user = databaseWorkerClient.findUserByEmail(request.email().trim());
        if (user == null) {
            return unauthorized();
        }

        if (!"ACTIVE".equals(stringValue(user.get("status")))) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "success", false, "message", "Tài khoản đã bị khóa hoặc không hoạt động"));
        }
        if (!isTrue(user.get("email_verified"))) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "success", false, "message", "Vui lòng xác minh email trước khi đăng nhập"));
        }

        String passwordHash = stringValue(user.get("password_hash"));
        if (passwordHash == null || !passwordEncoder.matches(request.password(), passwordHash)) {
            return unauthorized();
        }

        String userId = stringValue(user.get("id"));
        String email = stringValue(user.get("email"));
        List<String> roles = stringList(user.get("roles"));
        if (userId == null || email == null || roles.isEmpty()) {
            throw new IllegalStateException("User record is missing required authentication data");
        }

        String refreshToken = newRefreshToken();
        String refreshHash = sha256(refreshToken);
        String expiresAt = Instant.now().plus(REFRESH_TTL).toString();
        Map<String, Object> session;
        try {
            session = databaseWorkerClient.createSession(
                    userId, deviceInfo(servletRequest), refreshHash, expiresAt);
        } catch (RestClientResponseException exception) {
            if (exception.getStatusCode().value() == 409) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                        "success", false,
                        "code", "MAX_ACTIVE_SESSIONS",
                        "message", "Tài khoản đã đạt giới hạn 3 thiết bị. Vui lòng đăng xuất một thiết bị trước."));
            }
            throw exception;
        }

        String sessionId = stringValue(session.get("sessionId"));
        if (sessionId == null) {
            throw new IllegalStateException("Worker did not return a session ID");
        }
        String accessToken = jwtService.generateToken(userId, email, roles, sessionId);

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, refreshCookie(refreshToken).toString())
                .body(Map.of(
                        "success", true,
                        "accessToken", accessToken,
                        "tokenType", "Bearer",
                        "expiresIn", 900,
                        "user", publicUser(userId, email, user.get("full_name"), roles)));
    }

    @PostMapping("/refresh")
    public ResponseEntity<?> refresh(HttpServletRequest request) {
        if (!isTrustedBrowserRequest(request)) {
            return forbiddenOrigin();
        }
        String currentToken = readRefreshCookie(request);
        if (currentToken == null) {
            return clearCookie(ResponseEntity.status(401).body(Map.of(
                    "success", false, "code", "INVALID_REFRESH_TOKEN", "message", "Phiên đăng nhập không hợp lệ")));
        }

        String newRefreshToken = newRefreshToken();
        String expiresAt = Instant.now().plus(REFRESH_TTL).toString();
        try {
            Map<String, Object> result = databaseWorkerClient.rotateRefreshToken(
                    sha256(currentToken), sha256(newRefreshToken), expiresAt);
            Map<String, Object> user = asMap(result.get("user"));
            if (user == null || !"ACTIVE".equals(stringValue(user.get("status")))) {
                return clearCookie(ResponseEntity.status(403).body(Map.of(
                        "success", false, "code", "ACCOUNT_UNAVAILABLE", "message", "Tài khoản không khả dụng")));
            }

            String userId = stringValue(user.get("id"));
            String email = stringValue(user.get("email"));
            String sessionId = stringValue(result.get("sessionId"));
            List<String> roles = stringList(user.get("roles"));
            if (userId == null || email == null || sessionId == null || roles.isEmpty()) {
                throw new IllegalStateException("Worker returned incomplete session data");
            }
            String accessToken = jwtService.generateToken(userId, email, roles, sessionId);
            return ResponseEntity.ok()
                    .header(HttpHeaders.SET_COOKIE, refreshCookie(newRefreshToken).toString())
                    .body(Map.of(
                            "success", true,
                            "accessToken", accessToken,
                            "tokenType", "Bearer",
                            "expiresIn", 900,
                            "user", publicUser(userId, email, user.get("full_name"), roles)));
        } catch (RestClientResponseException exception) {
            int status = exception.getStatusCode().value();
            if (status == 401 || status == 403) {
                return clearCookie(ResponseEntity.status(status).body(Map.of(
                        "success", false,
                        "code", "SESSION_INVALID",
                        "message", "Phiên đăng nhập đã hết hạn hoặc bị thu hồi")));
            }
            throw exception;
        }
    }

    @PostMapping("/logout")
    public ResponseEntity<?> logout(HttpServletRequest request) {
        if (!isTrustedBrowserRequest(request)) {
            return forbiddenOrigin();
        }
        String token = readRefreshCookie(request);
        if (token != null) {
            databaseWorkerClient.revokeSession(sha256(token));
        }
        return clearCookie(ResponseEntity.ok().body(Map.of("success", true)));
    }

    @PostMapping("/logout-all")
    public ResponseEntity<?> logoutAll(Authentication authentication, HttpServletRequest request) {
        if (!isTrustedBrowserRequest(request)) {
            return forbiddenOrigin();
        }
        databaseWorkerClient.revokeAllSessions(authentication.getName());
        return clearCookie(ResponseEntity.ok().body(Map.of("success", true)));
    }

    @GetMapping("/sessions")
    public ResponseEntity<?> sessions(Authentication authentication, HttpServletRequest request) {
        if (!isTrustedBrowserRequest(request)) {
            return forbiddenOrigin();
        }
        return ResponseEntity.ok(databaseWorkerClient.listSessions(authentication.getName()));
    }

    @DeleteMapping("/sessions/{sessionId}")
    public ResponseEntity<?> revokeSession(
            @PathVariable String sessionId,
            Authentication authentication,
            HttpServletRequest request) {
        if (!isTrustedBrowserRequest(request)) {
            return forbiddenOrigin();
        }
        Object currentSessionId = request.getAttribute("hanmate.sessionId");
        if (sessionId.equals(currentSessionId)) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "Không thể đăng xuất thiết bị hiện tại tại đây. Hãy sử dụng chức năng đăng xuất."));
        }
        databaseWorkerClient.revokeSession(authentication.getName(), sessionId);
        return ResponseEntity.ok(Map.of("success", true));
    }

    private boolean isTrustedBrowserRequest(HttpServletRequest request) {
        String origin = request.getHeader("Origin");
        String customHeader = request.getHeader("X-Requested-With");
        return origin != null && allowedOrigins.contains(origin)
                && "HanMate".equals(customHeader);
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

    private ResponseEntity<?> clearCookie(ResponseEntity<?> response) {
        ResponseCookie expired = ResponseCookie.from(REFRESH_COOKIE, "")
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path("/api/v1/auth")
                .maxAge(Duration.ZERO)
                .build();
        return ResponseEntity.status(response.getStatusCode())
                .header(HttpHeaders.SET_COOKIE, expired.toString())
                .body(response.getBody());
    }

    private static String readRefreshCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (REFRESH_COOKIE.equals(cookie.getName()) && !cookie.getValue().isBlank()
                    && cookie.getValue().length() <= 256) {
                return cookie.getValue();
            }
        }
        return null;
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

    private static String deviceInfo(HttpServletRequest request) {
        String agent = request.getHeader("User-Agent");
        if (agent == null) {
            return "Unknown device";
        }
        return agent.substring(0, Math.min(agent.length(), 255));
    }

    private static Map<String, Object> publicUser(
            String id, String email, Object fullName, List<String> roles) {
        return Map.of("id", id, "email", email,
                "fullName", fullName == null ? "" : String.valueOf(fullName),
                "roles", roles);
    }

    private static Map<String, Object> asMap(Object value) {
        if (!(value instanceof Map<?, ?> map)) {
            return null;
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> result = (Map<String, Object>) map;
        return result;
    }

    private ResponseEntity<Map<String, Object>> forbiddenOrigin() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                "success", false, "message", "Origin không được phép"));
    }

    private ResponseEntity<Map<String, Object>> unauthorized() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of(
                "success", false, "message", "Email hoặc mật khẩu không chính xác"));
    }

    private static String stringValue(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static boolean isTrue(Object value) {
        if (value instanceof Boolean booleanValue) {
            return booleanValue;
        }
        if (value instanceof Number number) {
            return number.intValue() == 1;
        }
        return "1".equals(String.valueOf(value)) || "true".equalsIgnoreCase(String.valueOf(value));
    }

    private static List<String> stringList(Object value) {
        if (!(value instanceof List<?> list)) {
            return List.of();
        }
        return list.stream().filter(String.class::isInstance).map(String.class::cast).toList();
    }

    public record LoginRequest(String email, String password) {}
}
