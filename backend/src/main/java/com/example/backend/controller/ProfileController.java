package com.example.backend.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.database.DatabaseWorkerClient;

@RestController
@RequestMapping("/api/v1/auth")
public class ProfileController {

    private final DatabaseWorkerClient databaseWorkerClient;
    private final PasswordEncoder passwordEncoder;

    public ProfileController(DatabaseWorkerClient databaseWorkerClient, PasswordEncoder passwordEncoder) {
        this.databaseWorkerClient = databaseWorkerClient;
        this.passwordEncoder = passwordEncoder;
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

    private ResponseEntity<Map<String, Object>> badRequest(String message) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("success", false, "message", message));
    }

    public record ChangeFullNameRequest(String fullName) {}
    public record ChangePasswordRequest(String currentPassword, String newPassword) {}
}
