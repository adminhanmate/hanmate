package com.example.backend.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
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
}
