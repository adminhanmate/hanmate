package com.example.backend.controller;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.database.DatabaseWorkerClient;

import jakarta.servlet.http.HttpServletRequest;

@RestController
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class AdminUserController {
    private static final Set<String> ROLES = Set.of("USER", "TEACHER", "ADMIN");
    private final DatabaseWorkerClient databaseWorkerClient;

    public AdminUserController(DatabaseWorkerClient databaseWorkerClient) {
        this.databaseWorkerClient = databaseWorkerClient;
    }

    @GetMapping
    public ResponseEntity<?> listUsers(
            @RequestParam(required = false) String role,
            @RequestParam(required = false) String keyword) {
        if (role != null && !role.isBlank() && !ROLES.contains(role)) {
            return badRequest("Invalid role filter");
        }
        if (keyword != null && keyword.length() > 100) {
            return badRequest("Search term is too long");
        }
        List<Map<String, Object>> users = databaseWorkerClient.listAdminUsers(role, keyword);
        return ResponseEntity.ok(users);
    }

    @GetMapping("/session-summary")
    public ResponseEntity<?> sessionSummary() {
        return ResponseEntity.ok(databaseWorkerClient.getAdminSessionSummary());
    }

    @PutMapping("/{userId}/role")
    public ResponseEntity<?> updateRole(
            @PathVariable String userId,
            @RequestBody RoleRequest request,
            Authentication authentication) {
        if (request == null || request.role() == null || !ROLES.contains(request.role())) {
            return badRequest("Invalid role");
        }
        databaseWorkerClient.updateAdminUserRole(userId, authentication.getName(), request.role());
        return ResponseEntity.ok(Map.of("success", true));
    }

    @PatchMapping("/{userId}/status")
    public ResponseEntity<?> updateStatus(
            @PathVariable String userId,
            @RequestBody StatusRequest request,
            Authentication authentication) {
        if (request == null || request.enabled() == null) {
            return badRequest("Invalid status");
        }
        databaseWorkerClient.setAdminUserStatus(userId, authentication.getName(), request.enabled());
        return ResponseEntity.ok(Map.of("success", true));
    }

    @PatchMapping("/{userId}/exam-lock")
    public ResponseEntity<?> updateExamLock(
            @PathVariable String userId,
            @RequestBody ExamLockRequest request,
            Authentication authentication) {
        if (request == null || request.examLocked() == null) {
            return badRequest("Invalid exam lock");
        }
        databaseWorkerClient.setAdminUserExamLock(userId, authentication.getName(), request.examLocked());
        return ResponseEntity.ok(Map.of("success", true));
    }

    /** Admin xem thiết bị của mọi tài khoản (học viên, giảng viên, quản trị viên). */
    @GetMapping("/{userId}/sessions")
    public ResponseEntity<?> listSessions(
            @PathVariable String userId,
            Authentication authentication,
            HttpServletRequest request) {
        return ResponseEntity.ok(databaseWorkerClient.listSessions(
                userId, ownCurrentSessionId(userId, authentication, request)));
    }

    /**
     * Đăng xuất một thiết bị của tài khoản bất kỳ. Nếu admin đăng xuất chính thiết bị
     * đang dùng, trả {@code current=true} để frontend kết thúc phiên ở trình duyệt.
     */
    @DeleteMapping("/{userId}/sessions/{sessionId}")
    public ResponseEntity<?> revokeSession(
            @PathVariable String userId,
            @PathVariable String sessionId,
            Authentication authentication,
            HttpServletRequest request) {
        databaseWorkerClient.revokeSession(userId, sessionId);
        boolean current = sessionId.equals(ownCurrentSessionId(userId, authentication, request));
        return ResponseEntity.ok(Map.of("success", true, "current", current));
    }

    private static String ownCurrentSessionId(
            String userId, Authentication authentication, HttpServletRequest request) {
        if (authentication == null || !userId.equals(authentication.getName())) {
            return null;
        }
        Object sessionId = request.getAttribute("hanmate.sessionId");
        return sessionId instanceof String id ? id : null;
    }

    @PostMapping("/{userId}/exam/end")
    public ResponseEntity<?> endExam(
            @PathVariable String userId,
            Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.endExamAttempt(userId, authentication.getName()));
    }

    @DeleteMapping("/{userId}")
    public ResponseEntity<Void> deleteUser(
            @PathVariable String userId,
            Authentication authentication) {
        databaseWorkerClient.deleteAdminUser(userId, authentication.getName());
        return ResponseEntity.noContent().build();
    }

    private static ResponseEntity<Map<String, Object>> badRequest(String message) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("success", false, "message", message));
    }

    public record RoleRequest(String role) {}
    public record StatusRequest(Boolean enabled) {}
    public record ExamLockRequest(Boolean examLocked) {}
}
