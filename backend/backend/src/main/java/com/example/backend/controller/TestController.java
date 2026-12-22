package com.example.backend.controller;

import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

// Smoke-test endpoints only. Absent entirely under the "prod" profile.
@Profile("!prod")
@RestController
@RequestMapping("/api/v1/test")
public class TestController {

    @GetMapping("/public")
    public String publicTest() {
        return "Public API is working!";
    }

    @GetMapping("/private")
    public String privateTest() {
        return "Private API is working!";
    }

    // STUDENT, TEACHER và ADMIN đều có quyền truy cập khu vực học tập.
    @PreAuthorize("hasAnyRole('STUDENT', 'TEACHER', 'ADMIN')")
    @GetMapping("/role/student")
    public String studentAccessTest() {
        return "Role access granted: STUDENT area";
    }

    // Chỉ TEACHER và ADMIN được truy cập khu vực quản lý lớp.
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    @GetMapping("/role/teacher")
    public String teacherAccessTest() {
        return "Role access granted: TEACHER area";
    }

    // Chỉ ADMIN được truy cập khu vực quản trị hệ thống.
    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping("/role/admin")
    public String adminAccessTest() {
        return "Role access granted: ADMIN area";
    }
}
