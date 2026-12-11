package com.example.backend.controller;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.example.backend.database.DatabaseWorkerClient;
import com.example.backend.service.LocalMaterialStorageService;
import com.example.backend.service.LocalMaterialStorageService.FileTooLargeException;
import com.example.backend.service.LocalMaterialStorageService.StoredMaterial;

@RestController
public class CourseController {

    private final DatabaseWorkerClient databaseWorkerClient;
    private final LocalMaterialStorageService materialStorage;

    public CourseController(
            DatabaseWorkerClient databaseWorkerClient,
            LocalMaterialStorageService materialStorage) {
        this.databaseWorkerClient = databaseWorkerClient;
        this.materialStorage = materialStorage;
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
        Map<String, Object> lesson = new HashMap<>(databaseWorkerClient.getLesson(courseId, lessonId, null, true));
        lesson.put("materials", databaseWorkerClient.listLessonMaterials(courseId, lessonId, null, true));
        return ResponseEntity.ok(lesson);
    }

    @GetMapping("/api/teacher/courses")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> getTeacherCourses(Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.listCourses(
                isAdmin(authentication) ? null : authentication.getName(),
                isAdmin(authentication)));
    }

    @PostMapping("/api/teacher/courses/{courseId}/lessons/{lessonId}/materials")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> createLessonMaterial(
            @PathVariable String courseId,
            @PathVariable String lessonId,
            @RequestParam("title") String title,
            @RequestParam(value = "description", required = false) String description,
            @RequestParam(value = "skillType", required = false) String skillType,
            @RequestParam(value = "file", required = false) MultipartFile file,
            Authentication authentication) throws IOException {
        if (!isValidMaterialForm(title, description, skillType) || file == null || file.isEmpty()) {
            return badRequest("Thông tin tài liệu không hợp lệ");
        }

        StoredMaterial stored;
        try {
            stored = materialStorage.store(file);
        } catch (FileTooLargeException exception) {
            return tooLarge(exception.getMessage());
        } catch (IllegalArgumentException exception) {
            return badRequest(exception.getMessage());
        }
        if (!isValidMaterialSkill(stored.fileType(), skillType)) {
            materialStorage.delete(stored.fileUrl());
            return badRequest("Kỹ năng không phù hợp với loại tài liệu");
        }

        Map<String, Object> material;
        try {
            material = databaseWorkerClient.createLessonMaterial(
                    courseId,
                    lessonId,
                    isAdmin(authentication) ? null : authentication.getName(),
                    isAdmin(authentication),
                    authentication.getName(),
                    skillType,
                    cleanTitle(title),
                    cleanDescription(description),
                    stored.fileType(),
                    stored.fileUrl(),
                    stored.fileFormat(),
                    stored.fileSizeBytes());
        } catch (RuntimeException exception) {
            cleanupStoredFile(stored, exception);
            throw exception;
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(material);
    }

    @PutMapping("/api/teacher/courses/{courseId}/lessons/{lessonId}/materials/{materialId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> updateLessonMaterial(
            @PathVariable String courseId,
            @PathVariable String lessonId,
            @PathVariable String materialId,
            @RequestParam("title") String title,
            @RequestParam(value = "description", required = false) String description,
            @RequestParam(value = "skillType", required = false) String skillType,
            @RequestParam(value = "file", required = false) MultipartFile file,
            Authentication authentication) throws IOException {
        if (!isValidMaterialForm(title, description, skillType)) {
            return badRequest("Thông tin tài liệu không hợp lệ");
        }
        String ownerId = isAdmin(authentication) ? null : authentication.getName();
        boolean all = isAdmin(authentication);
        Map<String, Object> existing = databaseWorkerClient.listLessonMaterials(
                        courseId, lessonId, ownerId, all).stream()
                .filter(material -> materialId.equals(material.get("id")))
                .findFirst()
                .orElse(null);
        if (existing == null) {
            return ResponseEntity.notFound().build();
        }

        StoredMaterial replacement = null;
        if (file != null && !file.isEmpty()) {
            try {
                replacement = materialStorage.store(file);
            } catch (FileTooLargeException exception) {
                return tooLarge(exception.getMessage());
            } catch (IllegalArgumentException exception) {
                return badRequest(exception.getMessage());
            }
            if (!isValidMaterialSkill(replacement.fileType(), skillType)) {
                materialStorage.delete(replacement.fileUrl());
                return badRequest("Kỹ năng không phù hợp với loại tài liệu");
            }
        }

        Map<String, Object> material;
        try {
            material = databaseWorkerClient.updateLessonMaterial(
                    courseId,
                    lessonId,
                    materialId,
                    ownerId,
                    all,
                    skillType,
                    cleanTitle(title),
                    cleanDescription(description),
                    replacement == null ? null : replacement.fileType(),
                    replacement == null ? null : replacement.fileUrl(),
                    replacement == null ? null : replacement.fileFormat(),
                    replacement == null ? null : replacement.fileSizeBytes());
        } catch (RuntimeException exception) {
            if (replacement != null) cleanupStoredFile(replacement, exception);
            throw exception;
        }
        if (replacement != null && existing.get("fileUrl") instanceof String oldFileUrl) {
            materialStorage.delete(oldFileUrl);
        }
        return ResponseEntity.ok(material);
    }

    @DeleteMapping("/api/teacher/courses/{courseId}/lessons/{lessonId}/materials/{materialId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> deleteLessonMaterial(
            @PathVariable String courseId,
            @PathVariable String lessonId,
            @PathVariable String materialId,
            Authentication authentication) throws IOException {
        String ownerId = isAdmin(authentication) ? null : authentication.getName();
        Map<String, Object> deleted = databaseWorkerClient.deleteLessonMaterial(
                courseId, lessonId, materialId, ownerId, isAdmin(authentication));
        if (deleted.get("fileUrl") instanceof String fileUrl) {
            materialStorage.delete(fileUrl);
        }
        return ResponseEntity.noContent().build();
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
            Authentication authentication) throws IOException {
        String ownerId = isAdmin(authentication) ? null : authentication.getName();
        boolean all = isAdmin(authentication);
        List<Map<String, Object>> materials = listCourseMaterials(courseId, ownerId, all);
        databaseWorkerClient.deleteCourse(
                courseId, ownerId, all);
        deleteLocalFiles(materials);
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
            Authentication authentication) throws IOException {
        String ownerId = isAdmin(authentication) ? null : authentication.getName();
        boolean all = isAdmin(authentication);
        List<Map<String, Object>> materials = databaseWorkerClient.listLessonMaterials(
                courseId, lessonId, ownerId, all);
        databaseWorkerClient.deleteLesson(
                courseId, lessonId, ownerId, all);
        deleteLocalFiles(materials);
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

    private static boolean isValidMaterialForm(String title, String description, String skillType) {
        return title != null && !title.trim().isEmpty() && title.trim().length() <= 150
                && (description == null || description.length() <= 5000)
                && (skillType == null
                        || List.of("LISTENING", "SPEAKING", "READING", "WRITING").contains(skillType));
    }

    private static boolean isValidMaterialSkill(String fileType, String skillType) {
        return "VIDEO".equals(fileType)
                ? skillType == null
                : skillType != null
                        && List.of("LISTENING", "SPEAKING", "READING", "WRITING").contains(skillType);
    }

    private List<Map<String, Object>> listCourseMaterials(String courseId, String ownerId, boolean all) {
        Map<String, Object> course = databaseWorkerClient.getCourse(courseId, ownerId, all);
        Object lessonsValue = course.get("lessons");
        if (!(lessonsValue instanceof List<?> lessons)) return List.of();

        List<Map<String, Object>> materials = new ArrayList<>();
        for (Object lessonValue : lessons) {
            if (lessonValue instanceof Map<?, ?> lesson && lesson.get("id") instanceof String lessonId) {
                materials.addAll(databaseWorkerClient.listLessonMaterials(courseId, lessonId, ownerId, all));
            }
        }
        return materials;
    }

    private void deleteLocalFiles(List<Map<String, Object>> materials) throws IOException {
        IOException failure = null;
        for (Map<String, Object> material : materials) {
            if (material.get("fileUrl") instanceof String fileUrl) {
                try {
                    materialStorage.delete(fileUrl);
                } catch (IOException exception) {
                    if (failure == null) failure = exception;
                    else failure.addSuppressed(exception);
                }
            }
        }
        if (failure != null) throw failure;
    }

    private void cleanupStoredFile(StoredMaterial stored, RuntimeException failure) {
        try {
            materialStorage.delete(stored.fileUrl());
        } catch (IOException cleanupException) {
            failure.addSuppressed(cleanupException);
        }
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

    private ResponseEntity<Map<String, Object>> tooLarge(String message) {
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(Map.of("success", false, "message", message));
    }

    public record CourseRequest(String title, String description) {}
    public record LessonRequest(String title, String content) {}
}
