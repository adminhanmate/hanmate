package com.example.backend.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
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
     * Giáo viên KHÔNG xem/thu hồi thiết bị đăng nhập của học viên (chỉ admin làm được việc đó).
     * Quản lý học viên trong lớp (xóa, chặn, khóa làm bài) nằm ở ClassController.
     *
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

    private static boolean isAdmin(Authentication authentication) {
        return authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_ADMIN".equals(authority.getAuthority()));
    }

    private static String ownerScope(Authentication authentication) {
        return isAdmin(authentication) ? null : authentication.getName();
    }
}
