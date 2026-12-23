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
import com.example.backend.database.DatabaseWorkerClient.MaterialFields;
import com.example.backend.database.DatabaseWorkerClient.MaterialFile;
import com.example.backend.service.LocalMaterialStorageService;
import com.example.backend.service.MaterialLinks;
import com.example.backend.service.LocalMaterialStorageService.FileTooLargeException;
import com.example.backend.service.LocalMaterialStorageService.StoredMaterial;

@RestController
public class CourseController {

    private static final String UPLOAD = "UPLOAD";
    private static final String PUBLIC = "PUBLIC";
    private static final String CLASS = "CLASS";
    private static final List<String> SOURCE_TYPES = List.of(UPLOAD, MaterialLinks.YOUTUBE, MaterialLinks.DRIVE);

    private final DatabaseWorkerClient databaseWorkerClient;
    private final LocalMaterialStorageService materialStorage;

    public CourseController(
            DatabaseWorkerClient databaseWorkerClient,
            LocalMaterialStorageService materialStorage) {
        this.databaseWorkerClient = databaseWorkerClient;
        this.materialStorage = materialStorage;
    }

    // Học viên (và giáo viên khi xem trang học viên) chỉ thấy khóa học/tài liệu PUBLIC,
    // của chính mình, hoặc chia sẻ cho lớp mình đã được duyệt. Admin thấy tất cả.
    @GetMapping("/api/user/courses")
    public ResponseEntity<?> getUserCourses(Authentication authentication) {
        return ResponseEntity.ok(isAdmin(authentication)
                ? databaseWorkerClient.listCourses(null, true)
                : databaseWorkerClient.listVisibleCourses(authentication.getName()));
    }

    @GetMapping("/api/user/courses/{courseId}")
    public ResponseEntity<?> getUserCourse(@PathVariable String courseId, Authentication authentication) {
        return ResponseEntity.ok(isAdmin(authentication)
                ? databaseWorkerClient.getCourse(courseId, null, true)
                : databaseWorkerClient.getVisibleCourse(courseId, authentication.getName()));
    }

    @GetMapping("/api/user/courses/{courseId}/lessons/{lessonId}")
    public ResponseEntity<?> getUserLesson(
            @PathVariable String courseId,
            @PathVariable String lessonId,
            Authentication authentication) {
        Map<String, Object> lesson;
        if (isAdmin(authentication)) {
            lesson = new HashMap<>(databaseWorkerClient.getLesson(courseId, lessonId, null, true));
            lesson.put("materials", databaseWorkerClient.listLessonMaterials(courseId, lessonId, null, true));
        } else {
            String viewerId = authentication.getName();
            lesson = new HashMap<>(databaseWorkerClient.getVisibleLesson(courseId, lessonId, viewerId));
            lesson.put("materials", databaseWorkerClient.listVisibleLessonMaterials(courseId, lessonId, viewerId));
        }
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
            @RequestParam(value = "sourceType", required = false) String sourceType,
            @RequestParam(value = "linkUrl", required = false) String linkUrl,
            @RequestParam(value = "visibility", required = false) String visibility,
            @RequestParam(value = "classIds", required = false) List<String> classIds,
            Authentication authentication) throws IOException {
        String source = sourceType == null || sourceType.isBlank() ? UPLOAD : sourceType;
        if (!isValidMaterialForm(title, description, skillType) || !isValidVisibility(visibility, classIds)
                || !SOURCE_TYPES.contains(source)) {
            return badRequest("Thông tin tài liệu không hợp lệ");
        }
        MaterialFields fields = materialFields(skillType, title, description, visibility, classIds);

        if (!UPLOAD.equals(source)) {
            MaterialFile link;
            try {
                link = linkMaterial(source, linkUrl, skillType);
            } catch (IllegalArgumentException exception) {
                return badRequest(exception.getMessage());
            }
            return ResponseEntity.status(HttpStatus.CREATED).body(databaseWorkerClient.createLessonMaterial(
                    courseId, lessonId, ownerScope(authentication), isAdmin(authentication),
                    authentication.getName(), fields, link));
        }

        if (file == null || file.isEmpty()) {
            return badRequest("Vui lòng chọn file tài liệu");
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
                    ownerScope(authentication),
                    isAdmin(authentication),
                    authentication.getName(),
                    fields,
                    uploadedFile(stored));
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
            @RequestParam(value = "sourceType", required = false) String sourceType,
            @RequestParam(value = "linkUrl", required = false) String linkUrl,
            @RequestParam(value = "visibility", required = false) String visibility,
            @RequestParam(value = "classIds", required = false) List<String> classIds,
            Authentication authentication) throws IOException {
        String source = sourceType == null || sourceType.isBlank() ? UPLOAD : sourceType;
        if (!isValidMaterialForm(title, description, skillType) || !isValidVisibility(visibility, classIds)
                || !SOURCE_TYPES.contains(source)) {
            return badRequest("Thông tin tài liệu không hợp lệ");
        }
        MaterialFields fields = materialFields(skillType, title, description, visibility, classIds);
        MaterialFile link = null;
        if (!UPLOAD.equals(source)) {
            try {
                link = linkMaterial(source, linkUrl, skillType);
            } catch (IllegalArgumentException exception) {
                return badRequest(exception.getMessage());
            }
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

        if (link != null) {
            Map<String, Object> material = databaseWorkerClient.updateLessonMaterial(
                    courseId, lessonId, materialId, ownerId, all, fields, link);
            // Chuyển từ file tải lên sang link: xóa file cũ trên ổ đĩa (link thì delete() bỏ qua).
            if (existing.get("fileUrl") instanceof String oldFileUrl && !oldFileUrl.equals(link.fileUrl())) {
                materialStorage.delete(oldFileUrl);
            }
            return ResponseEntity.ok(material);
        }
        if ((file == null || file.isEmpty()) && !UPLOAD.equals(existing.get("sourceType") == null
                ? UPLOAD : existing.get("sourceType"))) {
            return badRequest("Vui lòng chọn file để thay cho link hiện tại");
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
                    fields,
                    replacement == null ? null : uploadedFile(replacement));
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
        return ResponseEntity.status(HttpStatus.CREATED).body(databaseWorkerClient.createCourse(
                authentication.getName(), isAdmin(authentication), cleanTitle(request.title()),
                cleanDescription(request.description()), visibilityOf(request.visibility()),
                courseClassIdsOf(request.classIds())));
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
                isAdmin(authentication), cleanTitle(request.title()), cleanDescription(request.description()),
                visibilityOf(request.visibility()), courseClassIdsOf(request.classIds())));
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
                && (request.description() == null || request.description().length() <= 5000)
                && isValidCourseClasses(request.visibility(), request.classIds());
    }

    /**
     * Bài học lớn: CLASS cần 1..50 lớp; PUBLIC có thể gắn thêm 0..50 lớp để bài
     * công khai cũng hiện trong trang của các lớp đó.
     */
    private static boolean isValidCourseClasses(String visibility, List<String> classIds) {
        if (CLASS.equals(visibility)) return isValidVisibility(visibility, classIds);
        if (visibility != null && !visibility.isBlank() && !PUBLIC.equals(visibility)) return false;
        return classIds == null || (classIds.size() <= 50
                && classIds.stream().allMatch(id -> id != null && id.matches("[A-Za-z0-9_-]{1,128}")));
    }

    private static List<String> courseClassIdsOf(List<String> classIds) {
        return classIds == null ? List.of() : List.copyOf(new java.util.LinkedHashSet<>(classIds));
    }

    /** PUBLIC (mặc định) hoặc CLASS kèm 1..50 lớp. */
    private static boolean isValidVisibility(String visibility, List<String> classIds) {
        if (visibility == null || visibility.isBlank() || PUBLIC.equals(visibility)) return true;
        return CLASS.equals(visibility) && classIds != null && !classIds.isEmpty() && classIds.size() <= 50
                && classIds.stream().allMatch(id -> id != null && id.matches("[A-Za-z0-9_-]{1,128}"));
    }

    private static String visibilityOf(String visibility) {
        return CLASS.equals(visibility) ? CLASS : PUBLIC;
    }

    private static List<String> classIdsOf(String visibility, List<String> classIds) {
        return CLASS.equals(visibility) ? List.copyOf(new java.util.LinkedHashSet<>(classIds)) : List.of();
    }

    private static MaterialFields materialFields(
            String skillType, String title, String description, String visibility, List<String> classIds) {
        return new MaterialFields(skillType, cleanTitle(title), cleanDescription(description),
                visibilityOf(visibility), classIdsOf(visibility, classIds));
    }

    private static MaterialFile uploadedFile(StoredMaterial stored) {
        return new MaterialFile(UPLOAD, stored.fileType(), stored.fileUrl(), stored.fileFormat(),
                stored.fileSizeBytes());
    }

    /**
     * Tài liệu dạng link: YouTube luôn là Video (không chọn kỹ năng);
     * Drive là Video nếu không chọn kỹ năng, ngược lại là tài liệu của kỹ năng đó.
     */
    private static MaterialFile linkMaterial(String source, String linkUrl, String skillType) {
        if (MaterialLinks.YOUTUBE.equals(source)) {
            if (skillType != null) throw new IllegalArgumentException("Video YouTube không cần chọn kỹ năng");
            return new MaterialFile(source, "VIDEO", MaterialLinks.canonicalYouTube(linkUrl), null, 0);
        }
        return new MaterialFile(source, skillType == null ? "VIDEO" : "DOCUMENT",
                MaterialLinks.canonicalDrive(linkUrl), null, 0);
    }

    private static String ownerScope(Authentication authentication) {
        return isAdmin(authentication) ? null : authentication.getName();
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

    public record CourseRequest(String title, String description, String visibility, List<String> classIds) {}
    public record LessonRequest(String title, String content) {}
}
