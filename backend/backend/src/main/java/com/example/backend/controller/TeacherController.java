package com.example.backend.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.database.DatabaseWorkerClient;

@RestController
public class TeacherController {

    private static final int MAX_KEYWORD_LENGTH = 100;

    private final DatabaseWorkerClient databaseWorkerClient;

    public TeacherController(DatabaseWorkerClient databaseWorkerClient) {
        this.databaseWorkerClient = databaseWorkerClient;
    }

    /**
     * Học viên của giáo viên = học viên đã được duyệt vào ít nhất một lớp do giáo
     * viên tạo (admin thấy học viên của mọi lớp). Mỗi học viên kèm danh sách lớp.
     */
    @GetMapping("/api/teacher/students")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> getStudents(
            @RequestParam(required = false, defaultValue = "") String keyword,
            Authentication authentication) {
        String normalizedKeyword = keyword.trim();
        if (normalizedKeyword.length() > MAX_KEYWORD_LENGTH) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of(
                    "success", false,
                    "message", "Từ khóa tìm kiếm không được vượt quá 100 ký tự"));
        }
        return ResponseEntity.ok(databaseWorkerClient.listClassStudents(
                ownerScope(authentication), isAdmin(authentication), normalizedKeyword));
    }

    @GetMapping("/api/teacher/students/{userId}/sessions")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> getStudentSessions(@PathVariable String userId, Authentication authentication) {
        if (!canManage(userId, authentication)) return notInYourClasses();
        return ResponseEntity.ok(databaseWorkerClient.listStudentSessions(userId));
    }

    @DeleteMapping("/api/teacher/students/{userId}/sessions/{sessionId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> revokeStudentSession(
            @PathVariable String userId,
            @PathVariable String sessionId,
            Authentication authentication) {
        if (!canManage(userId, authentication)) return notInYourClasses();
        databaseWorkerClient.revokeStudentSession(userId, sessionId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/teacher/students/{userId}/exam/end")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> endStudentExam(
            @PathVariable String userId,
            Authentication authentication) {
        if (!canManage(userId, authentication)) return notInYourClasses();
        return ResponseEntity.ok(databaseWorkerClient.endExamAttempt(userId, authentication.getName()));
    }

    /** Admin quản lý mọi học viên; giáo viên chỉ quản lý học viên trong lớp của mình. */
    private boolean canManage(String userId, Authentication authentication) {
        return isAdmin(authentication)
                || databaseWorkerClient.isClassStudent(userId, authentication.getName(), false);
    }

    private static ResponseEntity<Map<String, Object>> notInYourClasses() {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of(
                "success", false,
                "message", "Học viên không thuộc lớp nào của bạn"));
    }

    private static boolean isAdmin(Authentication authentication) {
        return authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_ADMIN".equals(authority.getAuthority()));
    }

    private static String ownerScope(Authentication authentication) {
        return isAdmin(authentication) ? null : authentication.getName();
    }
}
