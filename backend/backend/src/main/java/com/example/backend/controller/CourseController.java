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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.database.DatabaseWorkerClient;

@RestController
public class CourseController {

    private final DatabaseWorkerClient databaseWorkerClient;

    public CourseController(DatabaseWorkerClient databaseWorkerClient) {
        this.databaseWorkerClient = databaseWorkerClient;
    }

    @GetMapping("/api/user/courses")
    public ResponseEntity<?> getUserCourses() {
        return ResponseEntity.ok(databaseWorkerClient.listCourses(null, true));
    }

    @GetMapping("/api/user/courses/{courseId}")
    public ResponseEntity<?> getUserCourse(@PathVariable String courseId) {
        return ResponseEntity.ok(databaseWorkerClient.getCourse(courseId, null, true));
    }

    @GetMapping("/api/user/courses/{courseId}/lessons/{lessonId}")
    public ResponseEntity<?> getUserLesson(
            @PathVariable String courseId,
            @PathVariable String lessonId) {
        return ResponseEntity.ok(databaseWorkerClient.getLesson(courseId, lessonId, null, true));
    }

    @GetMapping("/api/teacher/courses")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> getTeacherCourses(Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.listCourses(
                isAdmin(authentication) ? null : authentication.getName(),
                isAdmin(authentication)));
    }

    @GetMapping("/api/teacher/courses/materials/all")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> getAllTeacherMaterials(Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.listAllMaterials(
                isAdmin(authentication) ? null : authentication.getName(),
                isAdmin(authentication)));
    }

    @GetMapping("/api/teacher/courses/{courseId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> getTeacherCourse(
            @PathVariable String courseId,
            Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.getCourse(
                courseId, isAdmin(authentication) ? null : authentication.getName(), isAdmin(authentication)));
    }

    @PostMapping("/api/teacher/courses")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> createCourse(
            @RequestBody CourseRequest request,
            Authentication authentication) {
        if (!isValidCourse(request)) {
            return badRequest("Thông tin khóa học không hợp lệ");
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(
                databaseWorkerClient.createCourse(authentication.getName(), cleanTitle(request.title()),
                        cleanDescription(request.description())));
    }

    @PutMapping("/api/teacher/courses/{courseId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> updateCourse(
            @PathVariable String courseId,
            @RequestBody CourseRequest request,
            Authentication authentication) {
        if (!isValidCourse(request)) {
            return badRequest("Thông tin khóa học không hợp lệ");
        }
        return ResponseEntity.ok(databaseWorkerClient.updateCourse(
                courseId, isAdmin(authentication) ? null : authentication.getName(),
                isAdmin(authentication), cleanTitle(request.title()), cleanDescription(request.description())));
    }

    @DeleteMapping("/api/teacher/courses/{courseId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> deleteCourse(
            @PathVariable String courseId,
            Authentication authentication) {
        databaseWorkerClient.deleteCourse(
                courseId, isAdmin(authentication) ? null : authentication.getName(), isAdmin(authentication));
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/teacher/courses/{courseId}/lessons/{lessonId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> getTeacherLesson(
            @PathVariable String courseId,
            @PathVariable String lessonId,
            Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.getLesson(
                courseId, lessonId, isAdmin(authentication) ? null : authentication.getName(),
                isAdmin(authentication)));
    }

    @GetMapping("/api/teacher/courses/{courseId}/lessons/{lessonId}/materials")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> getTeacherLessonMaterials(
            @PathVariable String courseId,
            @PathVariable String lessonId,
            Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.listLessonMaterials(
                courseId, lessonId, isAdmin(authentication) ? null : authentication.getName(),
                isAdmin(authentication)));
    }

    @PostMapping("/api/teacher/courses/{courseId}/lessons")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> createLesson(
            @PathVariable String courseId,
            @RequestBody LessonRequest request,
            Authentication authentication) {
        if (!isValidLesson(request)) {
            return badRequest("Thông tin bài học không hợp lệ");
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(databaseWorkerClient.createLesson(
                courseId, isAdmin(authentication) ? null : authentication.getName(), isAdmin(authentication),
                cleanTitle(request.title()), request.content()));
    }

    @PutMapping("/api/teacher/courses/{courseId}/lessons/{lessonId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> updateLesson(
            @PathVariable String courseId,
            @PathVariable String lessonId,
            @RequestBody LessonRequest request,
            Authentication authentication) {
        if (!isValidLesson(request)) {
            return badRequest("Thông tin bài học không hợp lệ");
        }
        return ResponseEntity.ok(databaseWorkerClient.updateLesson(
                courseId, lessonId, isAdmin(authentication) ? null : authentication.getName(),
                isAdmin(authentication), cleanTitle(request.title()), request.content()));
    }

    @DeleteMapping("/api/teacher/courses/{courseId}/lessons/{lessonId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> deleteLesson(
            @PathVariable String courseId,
            @PathVariable String lessonId,
            Authentication authentication) {
        databaseWorkerClient.deleteLesson(
                courseId, lessonId, isAdmin(authentication) ? null : authentication.getName(),
                isAdmin(authentication));
        return ResponseEntity.noContent().build();
    }

    private static boolean isAdmin(Authentication authentication) {
        return authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_ADMIN".equals(authority.getAuthority()));
    }

    private static boolean isValidCourse(CourseRequest request) {
        return request != null && request.title() != null
                && !request.title().trim().isEmpty() && request.title().trim().length() <= 150
                && (request.description() == null || request.description().length() <= 5000);
    }

    private static boolean isValidLesson(LessonRequest request) {
        return request != null && request.title() != null
                && !request.title().trim().isEmpty() && request.title().trim().length() <= 150
                && request.content() != null && request.content().length() <= 100_000;
    }

    private static String cleanTitle(String title) {
        return title.trim();
    }

    private static String cleanDescription(String description) {
        return description == null || description.isBlank() ? null : description.trim();
    }

    private ResponseEntity<Map<String, Object>> badRequest(String message) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("success", false, "message", message));
    }

    public record CourseRequest(String title, String description) {}
    public record LessonRequest(String title, String content) {}
}
