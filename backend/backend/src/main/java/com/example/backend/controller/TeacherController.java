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

    @GetMapping("/api/teacher/students")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> getStudents(
            @RequestParam(required = false, defaultValue = "") String keyword) {
        String normalizedKeyword = keyword.trim();
        if (normalizedKeyword.length() > MAX_KEYWORD_LENGTH) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of(
                    "success", false,
                    "message", "Từ khóa tìm kiếm không được vượt quá 100 ký tự"));
        }
        return ResponseEntity.ok(databaseWorkerClient.listTeacherStudents(normalizedKeyword));
    }

    @GetMapping("/api/teacher/students/{userId}/sessions")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> getStudentSessions(@PathVariable String userId) {
        return ResponseEntity.ok(databaseWorkerClient.listStudentSessions(userId));
    }

    @DeleteMapping("/api/teacher/students/{userId}/sessions/{sessionId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<Void> revokeStudentSession(
            @PathVariable String userId,
            @PathVariable String sessionId) {
        databaseWorkerClient.revokeStudentSession(userId, sessionId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/teacher/students/{userId}/exam/end")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> endStudentExam(
            @PathVariable String userId,
            Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.endExamAttempt(userId, authentication.getName()));
    }
}
