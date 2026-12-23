package com.example.backend.controller;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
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
import com.example.backend.security.DeviceCookie;
import com.example.backend.security.JwtService;
import com.example.backend.security.GoogleTokenVerifier;
import com.example.backend.security.GoogleTokenVerifier.GoogleIdentity;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private static final String REFRESH_COOKIE = "hanmate_refresh";
    private static final Duration REFRESH_TTL = Duration.ofDays(7);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final String INITIAL_PASSWORD_ALPHABET =
            "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    // Structurally valid cost-12 BCrypt hash of a random unknown preimage.
    // Login always runs one BCrypt comparison (against this hash when the
    // account does not exist or has no password) so response timing does not
    // reveal whether an email is registered.
    private static final String DUMMY_PASSWORD_HASH = "$2a$12$" + "A".repeat(53);

    private final JwtService jwtService;
    private final GoogleTokenVerifier googleTokenVerifier;
    private final DatabaseWorkerClient databaseWorkerClient;
    private final PasswordEncoder passwordEncoder;
    private final List<String> allowedOrigins;
    private final boolean cookieSecure;
    private final String cookieSameSite;
    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final String mailFrom;
    private final String otpPepper;

    public AuthController(
            JwtService jwtService,
            GoogleTokenVerifier googleTokenVerifier,
            DatabaseWorkerClient databaseWorkerClient,
            PasswordEncoder passwordEncoder,
            @Value("${security.auth.allowed-origins:http://localhost:5174}") String origins,
            @Value("${security.auth.cookie-secure:false}") boolean cookieSecure,
            @Value("${security.auth.cookie-same-site:Lax}") String cookieSameSite,
            ObjectProvider<JavaMailSender> mailSenderProvider,
            @Value("${spring.mail.username:}") String mailFrom,
            @Value("${OTP_PEPPER:}") String otpPepper) {
        this.jwtService = jwtService;
        this.googleTokenVerifier = googleTokenVerifier;
        this.databaseWorkerClient = databaseWorkerClient;
        this.passwordEncoder = passwordEncoder;
        this.allowedOrigins = Arrays.stream(origins.split(","))
                .map(value -> value.trim())
                .filter(value -> !value.isEmpty())
                .toList();
        this.cookieSecure = cookieSecure;
        this.cookieSameSite = normalizeSameSite(cookieSameSite);
        this.mailSenderProvider = mailSenderProvider;
        this.mailFrom = mailFrom;
        this.otpPepper = otpPepper;
    }

    @PostMapping("/register/request-otp")
    public ResponseEntity<?> requestRegistrationOtp(@RequestBody RegisterOtpRequest request, HttpServletRequest servletRequest) {
        if (!isTrustedBrowserRequest(servletRequest)) return forbiddenOrigin();
        if (request == null || request.fullName() == null || request.fullName().isBlank() || request.fullName().trim().length() > 150
                || !validEmail(request.email()) || request.password() == null || request.password().length() < 8 || request.password().length() > 72) {
            return badRequest("Thông tin đăng ký không hợp lệ (mật khẩu tối thiểu 8 ký tự)");
        }
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        Map<String, Object> existingUser = databaseWorkerClient.findUserByEmail(email);
        if (existingUser != null && !isSoftDeleted(existingUser)) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("success", false, "message", "Email đã được đăng ký"));
        }
        String otp = newOtp();
        try {
            databaseWorkerClient.requestOtp(Map.of("email", email, "purpose", "REGISTER", "codeHash", otpHash(email, "REGISTER", otp),
                    "expiresAt", Instant.now().plus(Duration.ofMinutes(5)).toString(), "fullName", request.fullName().trim(),
                    "passwordHash", passwordEncoder.encode(request.password())));
        } catch (RestClientResponseException exception) {
            int status = exception.getStatusCode().value();
            if (status == HttpStatus.CONFLICT.value()) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                        "success", false,
                        "message", "Email đã được đăng ký"));
            }
            if (status == HttpStatus.TOO_MANY_REQUESTS.value()) {
                return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(Map.of(
                        "success", false,
                        "message", "Vui lòng đợi 60 giây trước khi yêu cầu mã xác minh mới"));
            }
            throw exception;
        }
        sendOtp(email, otp, "xác minh đăng ký HanMate");
        return ResponseEntity.ok(Map.of("success", true, "message", "Mã OTP đã được gửi tới email của bạn"));
    }

    @PostMapping("/register/verify-otp")
    public ResponseEntity<?> verifyRegistrationOtp(@RequestBody OtpRequest request, HttpServletRequest servletRequest) {
        if (!isTrustedBrowserRequest(servletRequest)) return forbiddenOrigin();
        if (request == null || !validEmail(request.email()) || !validOtp(request.otp())) return badRequest("Email hoặc OTP không hợp lệ");
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        try {
            databaseWorkerClient.verifyOtp(Map.of("email", email, "purpose", "REGISTER",
                    "codeHash", otpHash(email, "REGISTER", request.otp())));
        } catch (RestClientResponseException exception) {
            if (exception.getStatusCode().value() == HttpStatus.CONFLICT.value()) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                        "success", false, "message", "Email đã được đăng ký"));
            }
            if (exception.getStatusCode().value() == HttpStatus.BAD_REQUEST.value()) {
                return badRequest("Mã OTP không hợp lệ hoặc đã hết hạn");
            }
            throw exception;
        }
        return ResponseEntity.ok(Map.of("success", true, "message", "Xác minh email thành công. Bạn có thể đăng nhập."));
    }

    @PostMapping("/forgot-password/request-otp")
    public ResponseEntity<?> requestPasswordOtp(@RequestBody EmailRequest request, HttpServletRequest servletRequest) {
        if (!isTrustedBrowserRequest(servletRequest)) return forbiddenOrigin();
        if (request == null || !validEmail(request.email())) return badRequest("Email không hợp lệ");
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        Map<String, Object> user = databaseWorkerClient.findUserByEmail(email);
        // Không tiết lộ email nào đã đăng ký.
        if (user != null && "ACTIVE".equals(stringValue(user.get("status")))) {
            String otp = newOtp();
            try {
                databaseWorkerClient.requestOtp(Map.of("email", email, "purpose", "PASSWORD_RESET", "codeHash", otpHash(email, "PASSWORD_RESET", otp),
                        "expiresAt", Instant.now().plus(Duration.ofMinutes(5)).toString()));
            } catch (RestClientResponseException exception) {
                // Rate-limited by the worker (cooldown): keep the generic
                // response so this endpoint never reveals account existence.
                if (exception.getStatusCode().value() != HttpStatus.TOO_MANY_REQUESTS.value()) {
                    throw exception;
                }
                return ResponseEntity.ok(Map.of("success", true, "message", "Nếu email tồn tại, mã OTP sẽ được gửi tới hộp thư của bạn"));
            }
            sendOtp(email, otp, "khôi phục mật khẩu HanMate");
        }
        return ResponseEntity.ok(Map.of("success", true, "message", "Nếu email tồn tại, mã OTP sẽ được gửi tới hộp thư của bạn"));
    }

    @PostMapping("/forgot-password/verify-otp")
    public ResponseEntity<?> verifyPasswordOtp(@RequestBody OtpRequest request, HttpServletRequest servletRequest) {
        if (!isTrustedBrowserRequest(servletRequest)) return forbiddenOrigin();
        if (request == null || !validEmail(request.email()) || !validOtp(request.otp())) return badRequest("Email hoặc OTP không hợp lệ");
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        String resetToken = newRefreshToken();
        databaseWorkerClient.verifyOtp(Map.of("email", email, "purpose", "PASSWORD_RESET", "codeHash", otpHash(email, "PASSWORD_RESET", request.otp()),
                "resetTokenHash", sha256(resetToken), "resetExpiresAt", Instant.now().plus(Duration.ofMinutes(10)).toString()));
        return ResponseEntity.ok(Map.of("success", true, "resetToken", resetToken));
    }

    @PostMapping("/forgot-password/reset")
    public ResponseEntity<?> resetPassword(@RequestBody ResetPasswordRequest request, HttpServletRequest servletRequest) {
        if (!isTrustedBrowserRequest(servletRequest)) return forbiddenOrigin();
        if (request == null || request.token() == null || request.token().length() > 256
                || request.newPassword() == null || request.newPassword().length() < 8 || request.newPassword().length() > 72) {
            return badRequest("Mật khẩu mới không hợp lệ (tối thiểu 8 ký tự)");
        }
        databaseWorkerClient.resetPassword(Map.of("tokenHash", sha256(request.token()), "passwordHash", passwordEncoder.encode(request.newPassword())));
        return ResponseEntity.ok(Map.of("success", true, "message", "Đặt lại mật khẩu thành công"));
    }

    private static boolean validEmail(String email) {
        return email != null && email.length() <= 254 && email.trim().matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    }
    private static boolean validOtp(String otp) { return otp != null && otp.matches("^[0-9]{6}$"); }
    private static String newOtp() { return String.format(Locale.ROOT, "%06d", SECURE_RANDOM.nextInt(1_000_000)); }
    private String otpHash(String email, String purpose, String otp) {
        if (otpPepper == null || otpPepper.length() < 32) throw new IllegalStateException("OTP_PEPPER must be configured with at least 32 characters");
        return sha256(otpPepper + ":" + email + ":" + purpose + ":" + otp);
    }
    private void sendOtp(String email, String otp, String purpose) {
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (sender == null || mailFrom == null || mailFrom.isBlank()) throw new IllegalStateException("Gmail SMTP is not configured");
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(mailFrom);
        message.setTo(email);
        message.setSubject("Mã OTP " + purpose);
        message.setText("Mã OTP HanMate của bạn là: " + otp + "\n\nMã có hiệu lực trong 5 phút và chỉ sử dụng được một lần. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email.");
        sender.send(message);
    }
    private void sendInitialPassword(String email, String password) {
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (sender == null || mailFrom == null || mailFrom.isBlank()) {
            throw new IllegalStateException("Gmail SMTP is not configured");
        }
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(mailFrom);
        message.setTo(email);
        message.setSubject("Mật khẩu tạm thời HanMate");
        message.setText("Tài khoản HanMate của bạn đã được tạo bằng Google.\n\n"
                + "Mật khẩu tạm thời: " + password + "\n\n"
                + "Bạn có thể đăng nhập bằng Google hoặc email và mật khẩu này. "
                + "Lần đầu đăng nhập bằng mật khẩu, bạn sẽ cần đặt mật khẩu mới. Không chia sẻ email này.");
        sender.send(message);
    }

    private static String newInitialPassword() {
        StringBuilder password = new StringBuilder(24);
        for (int i = 0; i < 24; i++) {
            password.append(INITIAL_PASSWORD_ALPHABET.charAt(
                    SECURE_RANDOM.nextInt(INITIAL_PASSWORD_ALPHABET.length())));
        }
        return password.toString();
    }
    private ResponseEntity<Map<String, Object>> badRequest(String message) {
        return ResponseEntity.badRequest().body(Map.of("success", false, "message", message));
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
                || request.password().length() > 128
                || !request.email().trim().matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false, "message", "Email hoặc mật khẩu không hợp lệ"));
        }

        Map<String, Object> user = databaseWorkerClient.findUserByEmail(request.email().trim());
        // Verify the password first — against a dummy hash when the account
        // is missing or passwordless — so neither timing nor the locked /
        // unverified branches reveal account state to unauthenticated callers.
        String passwordHash = user == null ? null : stringValue(user.get("password_hash"));
        boolean passwordMatches = passwordEncoder.matches(
                request.password(), passwordHash == null ? DUMMY_PASSWORD_HASH : passwordHash);
        if (passwordHash == null || !passwordMatches) {
            return unauthorized();
        }

        if (!"ACTIVE".equals(stringValue(user.get("status"))) || isSoftDeleted(user)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "success", false, "message", "Tài khoản đã bị khóa hoặc không hoạt động"));
        }
        if (!isTrue(user.get("email_verified"))) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "success", false, "message", "Vui lòng xác minh email trước khi đăng nhập"));
        }

        String userId = stringValue(user.get("id"));
        String email = stringValue(user.get("email"));
        List<String> roles = stringList(user.get("roles"));
        if (userId == null || email == null || roles.isEmpty()) {
            throw new IllegalStateException("User record is missing required authentication data");
        }

        if (isPasswordChangeRequired(user)) {
            String setupToken = newRefreshToken();
            databaseWorkerClient.createPasswordSetupToken(
                    userId,
                    sha256(setupToken),
                    Instant.now().plus(Duration.ofMinutes(30)).toString());
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "success", false,
                    "code", "PASSWORD_CHANGE_REQUIRED",
                    "resetToken", setupToken,
                    "message", "Mật khẩu tạm thời cần được đổi trước khi tiếp tục."));
        }

        DeviceIdentity device = deviceIdentity(servletRequest);
        Instant now = Instant.now();
        String refreshToken = newRefreshToken();
        String refreshHash = sha256(refreshToken);
        String expiresAt = now.plus(REFRESH_TTL).toString();
        Map<String, Object> session;
        try {
            session = databaseWorkerClient.createSession(
                    userId, deviceInfo(servletRequest), clientIpAddress(servletRequest), "LOCAL",
                    device.id(), refreshHash, expiresAt);
        } catch (RestClientResponseException exception) {
            if (exception.getStatusCode().value() == 409) {
                return sessionConflict(exception);
            }
            throw exception;
        }

        String sessionId = stringValue(session.get("sessionId"));
        if (sessionId == null) {
            throw new IllegalStateException("Worker did not return a session ID");
        }
        String accessToken = jwtService.generateToken(userId, email, roles, sessionId);

        return withSessionCookies(ResponseEntity.ok(), refreshToken, device)
                .body(Map.of(
                        "success", true,
                        "accessToken", accessToken,
                        "tokenType", "Bearer",
                        "expiresIn", 900,
                        "user", publicUser(userId, email, user.get("full_name"), user.get("avatar_key"), roles,
                                authProvider(user), false, isExamLocked(user))));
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
        } catch (Exception exception) {
            return unauthorizedGoogle();
        }
        if (identity == null) {
            return unauthorizedGoogle();
        }

        Map<String, Object> user = databaseWorkerClient.findUserByEmail(identity.email());
        String generatedPassword = null;
        if (user == null) {
            generatedPassword = newInitialPassword();
            Map<String, Object> newUser = new java.util.LinkedHashMap<>();
            newUser.put("id", java.util.UUID.randomUUID().toString());
            newUser.put("email", identity.email());
            newUser.put("google_id", identity.subject());
            newUser.put("password_hash", passwordEncoder.encode(generatedPassword));
            newUser.put("password_change_required", true);
            newUser.put("full_name", identity.fullName());
            newUser.put("email_verified", true);
            newUser.put("roles", List.of("STUDENT"));
            try {
                Map<String, Object> created = databaseWorkerClient.createUser(newUser);
                user = asMap(created.get("user"));
            } catch (RestClientResponseException exception) {
                // A concurrent registration may have created this email first.
                if (exception.getStatusCode().value() == 409) {
                    user = databaseWorkerClient.findUserByEmail(identity.email());
                    generatedPassword = null;
                } else {
                    throw exception;
                }
            }
        }

        if (user != null && isSoftDeleted(user)) {
            String userId = stringValue(user.get("id"));
            String existingGoogleId = stringValue(user.get("google_id"));
            if (userId == null || (existingGoogleId != null && !identity.subject().equals(existingGoogleId))) {
                return googleAccountLinkConflict();
            }
            try {
                databaseWorkerClient.reactivateGoogleAccount(userId, identity.subject());
                user = databaseWorkerClient.findUserByEmail(identity.email());
            } catch (RestClientResponseException exception) {
                if (exception.getStatusCode().value() != HttpStatus.CONFLICT.value()) throw exception;
                return googleAccountLinkConflict();
            }
        }

        if (user == null) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "success", false, "message", "Không thể tạo hoặc tìm tài khoản Google"));
        }
        String existingAvatar = stringValue(user.get("avatar_key"));
        if (identity.picture() != null && (existingAvatar == null || existingAvatar.startsWith("https://"))) {
            String storedAvatarKey = databaseWorkerClient.updateAvatar(stringValue(user.get("id")), identity.picture());
            if (storedAvatarKey != null) user.put("avatar_key", storedAvatarKey);
        }
        if (!"ACTIVE".equals(stringValue(user.get("status"))) || isSoftDeleted(user)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "success", false, "message", "Tài khoản đã bị khóa hoặc không hoạt động"));
        }
        if (!isTrue(user.get("email_verified"))) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "success", false, "message", "Email của tài khoản chưa được xác minh"));
        }
        String userId = stringValue(user.get("id"));
        String email = stringValue(user.get("email"));
        List<String> roles = stringList(user.get("roles"));
        if (userId == null || email == null || roles.isEmpty()) {
            throw new IllegalStateException("User record is missing required authentication data");
        }
        boolean passwordChangeRequired = generatedPassword != null || isPasswordChangeRequired(user);

        String googleId = stringValue(user.get("google_id"));
        if (googleId == null) {
            try {
                databaseWorkerClient.linkGoogleId(userId, identity.subject());
                googleId = identity.subject();
            } catch (RestClientResponseException exception) {
                if (exception.getStatusCode().value() != 409) throw exception;
                return googleAccountLinkConflict();
            }
        }
        if (!identity.subject().equals(googleId)) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "success", false,
                    "code", "GOOGLE_ACCOUNT_LINK_REQUIRED",
                    "message", "Tài khoản Google này đã được liên kết với một tài khoản HanMate khác."));
        }

        if (generatedPassword == null && stringValue(user.get("password_hash")) == null) {
            generatedPassword = newInitialPassword();
            databaseWorkerClient.setTemporaryPasswordHash(userId, passwordEncoder.encode(generatedPassword));
            passwordChangeRequired = true;
        }
        if (generatedPassword != null) {
            try {
                sendInitialPassword(email, generatedPassword);
            } catch (RuntimeException mailFailure) {
                try {
                    databaseWorkerClient.clearPasswordHash(userId);
                } catch (RuntimeException cleanupFailure) {
                    mailFailure.addSuppressed(cleanupFailure);
                    throw new IllegalStateException(
                            "Unable to deliver the generated password or clear its stored hash", mailFailure);
                }
                return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                        "success", false,
                        "message", "Không thể gửi mật khẩu qua email. Hãy thử đăng nhập Google lại."));
            }
        }

        DeviceIdentity device = deviceIdentity(servletRequest);
        Instant now = Instant.now();
        String refreshToken = newRefreshToken();
        Map<String, Object> session;
        try {
            session = databaseWorkerClient.createSession(
                    userId, deviceInfo(servletRequest), clientIpAddress(servletRequest), "GOOGLE",
                    device.id(),
                    sha256(refreshToken),
                    now.plus(REFRESH_TTL).toString());
        } catch (RestClientResponseException exception) {
            if (exception.getStatusCode().value() == 409) {
                return sessionConflict(exception);
            }
            throw exception;
        }

        String sessionId = stringValue(session.get("sessionId"));
        if (sessionId == null) {
            throw new IllegalStateException("Worker did not return a session ID");
        }
        String accessToken = jwtService.generateToken(userId, email, roles, sessionId);
        return withSessionCookies(ResponseEntity.ok(), refreshToken, device)
                .body(Map.of(
                        "success", true,
                        "accessToken", accessToken,
                        "tokenType", "Bearer",
                        "expiresIn", 900,
                        "user", publicUser(userId, email, user.get("full_name"), user.get("avatar_key"), roles,
                                "BOTH", passwordChangeRequired, isExamLocked(user))));
    }

    @PostMapping("/refresh")
    public ResponseEntity<?> refresh(HttpServletRequest request) {
        if (!isTrustedBrowserRequest(request)) {
            return forbiddenOrigin();
        }
        String currentToken = readRefreshCookie(request);
        if (currentToken == null) {
            DeviceIdentity device = deviceIdentity(request);
            return clearCookie(ResponseEntity.status(401).body(Map.of(
                    "success", false, "code", "INVALID_REFRESH_TOKEN", "message", "Phiên đăng nhập không hợp lệ")),
                    device);
        }
        String deviceId = DeviceCookie.read(request);
        if (deviceId == null) {
            return clearCookie(ResponseEntity.status(401).body(Map.of(
                    "success", false, "code", "INVALID_REFRESH_TOKEN", "message", "Phiên đăng nhập không hợp lệ")));
        }

        String newRefreshToken = newRefreshToken();
        String expiresAt = Instant.now().plus(REFRESH_TTL).toString();
        try {
            Map<String, Object> result = databaseWorkerClient.rotateRefreshToken(
                    sha256(currentToken), sha256(newRefreshToken), deviceId, expiresAt);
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
                            "user", publicUser(userId, email, user.get("full_name"), user.get("avatar_key"), roles,
                                    authProvider(user), isPasswordChangeRequired(user),
                                    isExamLocked(user))));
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

    @PostMapping("/sessions/revoke-others")
    public ResponseEntity<?> revokeOtherSessions(Authentication authentication, HttpServletRequest request) {
        if (!isTrustedBrowserRequest(request)) {
            return forbiddenOrigin();
        }
        Object currentSessionId = request.getAttribute("hanmate.sessionId");
        if (!(currentSessionId instanceof String sessionId) || sessionId.isBlank()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of(
                    "success", false,
                    "message", "Phiên đăng nhập không hợp lệ"));
        }
        databaseWorkerClient.revokeOtherSessions(authentication.getName(), sessionId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/heartbeat")
    public ResponseEntity<?> heartbeat(Authentication authentication, HttpServletRequest request) {
        if (!isTrustedBrowserRequest(request)) {
            return forbiddenOrigin();
        }

        Object currentSessionId = request.getAttribute("hanmate.sessionId");
        if (!(currentSessionId instanceof String sessionId) || sessionId.isBlank()
                || !databaseWorkerClient.recordSessionActivity(authentication.getName(), sessionId)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of(
                    "success", false,
                    "message", "Phiên đăng nhập không hợp lệ"));
        }
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/sessions")
    public ResponseEntity<?> sessions(Authentication authentication, HttpServletRequest request) {
        if (!isTrustedBrowserRequest(request)) {
            return forbiddenOrigin();
        }
        Object currentSessionId = request.getAttribute("hanmate.sessionId");
        return ResponseEntity.ok(databaseWorkerClient.listSessions(
                authentication.getName(), currentSessionId instanceof String id ? id : null));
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
        String origin = requestOrigin(request);
        String customHeader = request.getHeader("X-Requested-With");
        return origin != null && allowedOrigins.contains(origin)
                && "HanMate".equals(customHeader);
    }

    /**
     * Origin của request. Trình duyệt không gửi header Origin với GET cùng origin
     * (frontend gọi /api qua proxy nginx), nên với GET/HEAD lấy origin từ Referer.
     * Các method ghi (POST/DELETE...) vẫn bắt buộc có Origin.
     */
    private static String requestOrigin(HttpServletRequest request) {
        String origin = request.getHeader("Origin");
        if (origin != null && !origin.isBlank()) {
            return origin.trim();
        }
        String method = request.getMethod();
        if (!"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)) {
            return null;
        }
        String referer = request.getHeader("Referer");
        if (referer == null || referer.isBlank()) {
            return null;
        }
        try {
            URI uri = URI.create(referer.trim());
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null) {
                return null;
            }
            int port = uri.getPort();
            return scheme.toLowerCase(Locale.ROOT) + "://" + host.toLowerCase(Locale.ROOT)
                    + (port == -1 ? "" : ":" + port);
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }

    private static String normalizeSameSite(String value) {
        if (value == null) {
            return "Lax";
        }
        return switch (value.trim().toLowerCase(Locale.ROOT)) {
            case "none" -> "None";
            case "strict" -> "Strict";
            default -> "Lax";
        };
    }

    private ResponseCookie refreshCookie(String token) {
        return ResponseCookie.from(REFRESH_COOKIE, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite(cookieSameSite)
                .path("/api/v1/auth")
                .maxAge(REFRESH_TTL)
                .build();
    }

    private ResponseEntity.BodyBuilder withSessionCookies(
            ResponseEntity.BodyBuilder response,
            String refreshToken,
            DeviceIdentity device) {
        response.header(HttpHeaders.SET_COOKIE, refreshCookie(refreshToken).toString());
        if (device.setCookie()) {
            response.header(HttpHeaders.SET_COOKIE, DeviceCookie.create(device.id(), cookieSecure, cookieSameSite).toString());
        }
        return response;
    }

    private ResponseEntity<?> clearCookie(ResponseEntity<?> response) {
        return clearCookie(response, null);
    }

    private ResponseEntity<?> clearCookie(ResponseEntity<?> response, DeviceIdentity device) {
        ResponseCookie expired = ResponseCookie.from(REFRESH_COOKIE, "")
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite(cookieSameSite)
                .path("/api/v1/auth")
                .maxAge(Duration.ZERO)
                .build();
        ResponseEntity.BodyBuilder builder = ResponseEntity.status(response.getStatusCode())
                .header(HttpHeaders.SET_COOKIE, expired.toString());
        if (device != null && device.setCookie()) {
            builder.header(HttpHeaders.SET_COOKIE, DeviceCookie.create(device.id(), cookieSecure, cookieSameSite).toString());
        }
        return builder.body(response.getBody());
    }

    private static DeviceIdentity deviceIdentity(HttpServletRequest request) {
        String id = DeviceCookie.read(request);
        return id == null
                ? new DeviceIdentity(DeviceCookie.newId(), true)
                : new DeviceIdentity(id, false);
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

    private static String clientIpAddress(HttpServletRequest request) {
        String value = request.getHeader("X-Real-IP");
        if (value == null || value.isBlank()) {
            value = request.getRemoteAddr();
        }
        value = value == null ? "" : value.trim();
        return value.matches("(?i)^[0-9a-f:.]{1,45}$") ? value : null;
    }

    private static ResponseEntity<?> sessionConflict(RestClientResponseException exception) {
        String workerMessage = exception.getResponseBodyAsString();
        if (workerMessage.contains("EXAM_IN_PROGRESS")) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "success", false,
                    "code", "EXAM_IN_PROGRESS",
                    "message", "Tài khoản đang làm bài thi trên thiết bị khác. Hãy nộp bài hoặc liên hệ giảng viên để kết thúc bài thi."));
        }
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                "success", false,
                "code", "MAX_ACTIVE_SESSIONS",
                "message", "Tài khoản đã đăng nhập trên tối đa "
                        + DatabaseWorkerClient.MAX_ACTIVE_SESSIONS
                        + " thiết bị. Hãy đăng xuất một thiết bị trong mục Bảo mật,"
                        + " hoặc liên hệ quản trị viên để được hỗ trợ."));
    }

    private static Map<String, Object> publicUser(
            String id, String email, Object fullName, Object avatarKey, List<String> roles,
            String authProvider, boolean passwordChangeRequired, boolean examLocked) {
        String avatar = avatarKey == null ? "" : String.valueOf(avatarKey);
        if (avatar.startsWith("avatars/")) {
            avatar = "/api/v1/auth/avatar/" + id + "?v=" + java.net.URLEncoder.encode(avatar, java.nio.charset.StandardCharsets.UTF_8);
        }
        return Map.of("id", id, "email", email,
                "fullName", fullName == null ? "" : String.valueOf(fullName),
                "avatarUrl", avatar,
                "roles", roles,
                "authProvider", authProvider,
                "passwordChangeRequired", passwordChangeRequired,
                "examLocked", examLocked);
    }

    private static boolean isExamLocked(Map<String, Object> user) {
        Object value = user.get("examLocked");
        return Boolean.TRUE.equals(value) || value instanceof Number number && number.intValue() != 0;
    }

    private static String authProvider(Map<String, Object> user) {
        String provider = stringValue(user.get("authProvider"));
        if (provider != null) return provider;
        boolean hasGoogle = stringValue(user.get("google_id")) != null;
        boolean hasPassword = stringValue(user.get("password_hash")) != null;
        if (hasGoogle && hasPassword) return "BOTH";
        return hasGoogle ? "GOOGLE" : "LOCAL";
    }

    private static boolean isPasswordChangeRequired(Map<String, Object> user) {
        Object value = user.get("passwordChangeRequired");
        if (value == null) value = user.get("password_change_required");
        return isTrue(value);
    }

    private static boolean isSoftDeleted(Map<String, Object> user) {
        Object deletedAt = user.get("deleted_at");
        return deletedAt != null && !String.valueOf(deletedAt).isBlank();
    }

    private ResponseEntity<Map<String, Object>> googleAccountLinkConflict() {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                "success", false,
                "code", "GOOGLE_ACCOUNT_LINK_REQUIRED",
                "message", "Tài khoản Google này đã được liên kết với một tài khoản HanMate khác."));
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

    private ResponseEntity<Map<String, Object>> unauthorizedGoogle() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of(
                "success", false, "message", "Google credential không hợp lệ hoặc đã hết hạn"));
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
    public record GoogleLoginRequest(String idToken) {}
    private record DeviceIdentity(String id, boolean setCookie) {}
    public record RegisterOtpRequest(String fullName, String email, String password) {}
    public record EmailRequest(String email) {}
    public record OtpRequest(String email, String otp) {}
    public record ResetPasswordRequest(String token, String newPassword) {}
}
