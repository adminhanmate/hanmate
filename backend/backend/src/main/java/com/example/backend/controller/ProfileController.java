package com.example.backend.controller;

import java.io.IOException;
import java.util.Map;
import java.security.GeneralSecurityException;

import org.springframework.http.HttpStatus;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.database.DatabaseWorkerClient;
import com.example.backend.security.GoogleTokenVerifier;
import com.example.backend.security.GoogleTokenVerifier.GoogleIdentity;

@RestController
@RequestMapping("/api/v1/auth")
public class ProfileController {

    private final DatabaseWorkerClient databaseWorkerClient;
    private final PasswordEncoder passwordEncoder;
    private final GoogleTokenVerifier googleTokenVerifier;

    public ProfileController(
            DatabaseWorkerClient databaseWorkerClient,
            PasswordEncoder passwordEncoder,
            GoogleTokenVerifier googleTokenVerifier) {
        this.databaseWorkerClient = databaseWorkerClient;
        this.passwordEncoder = passwordEncoder;
        this.googleTokenVerifier = googleTokenVerifier;
    }

    @GetMapping("/me")
    public ResponseEntity<Map<String, Object>> getProfile(Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.getProfile(authentication.getName()));
    }

    @PostMapping("/change-full-name")
    public ResponseEntity<?> changeFullName(
            @RequestBody ChangeFullNameRequest request,
            Authentication authentication) {
        if (request == null || request.fullName() == null) {
            return badRequest("Họ tên không hợp lệ");
        }

        String fullName = request.fullName().trim().replaceAll("\\s+", " ");
        if (fullName.length() < 2 || fullName.length() > 100) {
            return badRequest("Họ tên phải có từ 2 đến 100 ký tự");
        }

        databaseWorkerClient.updateProfile(authentication.getName(), fullName);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/avatar")
    public ResponseEntity<?> changeAvatar(
            @RequestBody ChangeAvatarRequest request,
            Authentication authentication) {
        if (request == null || request.avatarKey() == null
                || request.avatarKey().length() > 350_000
                || !request.avatarKey().matches("^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$")) {
            return badRequest("Ảnh đại diện không hợp lệ");
        }
        if (databaseWorkerClient.updateAvatar(authentication.getName(), request.avatarKey()) == null) {
            return ResponseEntity.internalServerError().body(Map.of("success", false, "message", "Không lưu được ảnh đại diện"));
        }
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/avatar/{userId}")
    public ResponseEntity<byte[]> getAvatar(@PathVariable String userId) {
        if (userId == null || !userId.matches("[A-Za-z0-9_-]{1,128}")) {
            return ResponseEntity.notFound().build();
        }
        ResponseEntity<byte[]> avatar = databaseWorkerClient.getAvatar(userId);
        if (!avatar.getStatusCode().is2xxSuccessful() || avatar.getBody() == null) {
            return ResponseEntity.notFound().build();
        }
        MediaType contentType = avatar.getHeaders().getContentType();
        return ResponseEntity.ok()
                .contentType(contentType == null ? MediaType.parseMediaType("image/webp") : contentType)
                .cacheControl(CacheControl.maxAge(java.time.Duration.ofDays(365)).cachePublic().immutable())
                .body(avatar.getBody());
    }

    @PostMapping("/change-password")
    public ResponseEntity<?> changePassword(
            @RequestBody ChangePasswordRequest request,
            Authentication authentication) {
        if (request == null || request.currentPassword() == null
                || request.newPassword() == null
                || request.newPassword().length() < 8
                || request.newPassword().length() > 72) {
            return badRequest("Mật khẩu mới không hợp lệ (tối thiểu 8 ký tự)");
        }

        String userId = authentication.getName();
        String passwordHash = databaseWorkerClient.getPasswordHash(userId);
        if (passwordHash == null) {
            return badRequest("Tài khoản này không hỗ trợ đổi mật khẩu");
        }
        if (!passwordEncoder.matches(request.currentPassword(), passwordHash)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("success", false, "message", "Mật khẩu hiện tại không chính xác"));
        }

        databaseWorkerClient.updatePasswordHash(userId, passwordEncoder.encode(request.newPassword()));
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/delete-account")
    public ResponseEntity<?> deleteAccount(
            @RequestBody DeleteAccountRequest request,
            Authentication authentication) {
        if (request == null
                || (request.currentPassword() != null && request.currentPassword().length() > 72)
                || (request.googleIdToken() != null && request.googleIdToken().length() > 10_000)) {
            return badRequest("Thông tin xác thực không hợp lệ");
        }

        String userId = authentication.getName();
        boolean authenticated = false;
        String passwordHash = databaseWorkerClient.getPasswordHash(userId);
        if (request.currentPassword() != null && !request.currentPassword().isBlank()
                && passwordHash != null
                && passwordEncoder.matches(request.currentPassword(), passwordHash)) {
            authenticated = true;
        }

        String googleId = databaseWorkerClient.getGoogleId(userId);
        if (!authenticated && googleId != null
                && request.googleIdToken() != null && !request.googleIdToken().isBlank()) {
            try {
                GoogleIdentity identity = googleTokenVerifier.verifyRecentCredential(request.googleIdToken());
                authenticated = identity != null && googleId.equals(identity.subject());
            } catch (GeneralSecurityException | IOException exception) {
                authenticated = false;
            }
        }

        if (!authenticated) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("success", false, "message", "Xác thực tài khoản không thành công"));
        }

        databaseWorkerClient.deleteAccount(userId);
        return ResponseEntity.noContent().build();
    }

    private ResponseEntity<Map<String, Object>> badRequest(String message) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("success", false, "message", message));
    }

    public record ChangeFullNameRequest(String fullName) {}
    public record ChangeAvatarRequest(String avatarKey) {}
    public record ChangePasswordRequest(String currentPassword, String newPassword) {}
    public record DeleteAccountRequest(String currentPassword, String googleIdToken) {}
}
