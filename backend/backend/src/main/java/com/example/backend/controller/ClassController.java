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
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.HttpClientErrorException;

import com.example.backend.database.DatabaseWorkerClient;

/**
 * Lớp học riêng: giáo viên/admin tạo lớp, học viên vào lớp bằng mã lớp
 * (có thể phải chờ chủ lớp duyệt). Giáo viên chỉ quản lý lớp của mình; admin quản lý mọi lớp.
 */
@RestController
public class ClassController {

    private final DatabaseWorkerClient databaseWorkerClient;

    public ClassController(DatabaseWorkerClient databaseWorkerClient) {
        this.databaseWorkerClient = databaseWorkerClient;
    }

    // ---------- giáo viên / admin ----------

    @GetMapping("/api/teacher/classes")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> listClasses(Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.listClasses(ownerScope(authentication), isAdmin(authentication)));
    }

    @PostMapping("/api/teacher/classes")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> createClass(@RequestBody ClassRequest request, Authentication authentication) {
        if (!isValid(request)) return badRequest("Thông tin lớp học không hợp lệ");
        return ResponseEntity.status(HttpStatus.CREATED).body(databaseWorkerClient.createClass(
                authentication.getName(), request.name().trim(), cleanDescription(request.description()),
                request.requireApproval()));
    }

    @GetMapping("/api/teacher/classes/{classId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> getClassDetail(@PathVariable String classId, Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.getClassDetail(
                classId, ownerScope(authentication), isAdmin(authentication)));
    }

    @PutMapping("/api/teacher/classes/{classId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> updateClass(
            @PathVariable String classId,
            @RequestBody ClassRequest request,
            Authentication authentication) {
        if (!isValid(request)) return badRequest("Thông tin lớp học không hợp lệ");
        return ResponseEntity.ok(databaseWorkerClient.updateClass(
                classId, ownerScope(authentication), isAdmin(authentication), request.name().trim(),
                cleanDescription(request.description()), request.requireApproval()));
    }

    @PostMapping("/api/teacher/classes/{classId}/code")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> rotateCode(@PathVariable String classId, Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.rotateClassCode(
                classId, ownerScope(authentication), isAdmin(authentication)));
    }

    @DeleteMapping("/api/teacher/classes/{classId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> deleteClass(@PathVariable String classId, Authentication authentication) {
        databaseWorkerClient.deleteClass(classId, ownerScope(authentication), isAdmin(authentication));
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/teacher/classes/{classId}/members/{userId}/approve")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> approveMember(
            @PathVariable String classId,
            @PathVariable String userId,
            Authentication authentication) {
        databaseWorkerClient.approveClassMember(classId, userId, ownerScope(authentication), isAdmin(authentication));
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/api/teacher/classes/{classId}/members/{userId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> removeMember(
            @PathVariable String classId,
            @PathVariable String userId,
            Authentication authentication) {
        databaseWorkerClient.removeClassMember(classId, userId, ownerScope(authentication), isAdmin(authentication));
        return ResponseEntity.noContent().build();
    }

    /** Chặn: đưa học viên ra khỏi lớp và không cho dùng mã lớp vào lại cho tới khi mở chặn. */
    @PostMapping("/api/teacher/classes/{classId}/members/{userId}/block")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> blockMember(
            @PathVariable String classId,
            @PathVariable String userId,
            Authentication authentication) {
        databaseWorkerClient.blockClassMember(
                classId, userId, ownerScope(authentication), isAdmin(authentication), authentication.getName());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/api/teacher/classes/{classId}/blocks/{userId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> unblockMember(
            @PathVariable String classId,
            @PathVariable String userId,
            Authentication authentication) {
        databaseWorkerClient.unblockClassMember(classId, userId, ownerScope(authentication), isAdmin(authentication));
        return ResponseEntity.noContent().build();
    }

    /** Khóa / mở khóa làm bài kiểm tra của học viên với các bài kiểm tra thuộc lớp này. */
    @PostMapping("/api/teacher/classes/{classId}/members/{userId}/exam-lock")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<?> setExamLock(
            @PathVariable String classId,
            @PathVariable String userId,
            @RequestBody ExamLockRequest request,
            Authentication authentication) {
        if (request == null || request.locked() == null) return badRequest("Thiếu trạng thái khóa làm bài");
        databaseWorkerClient.setClassExamLock(classId, userId, ownerScope(authentication), isAdmin(authentication),
                authentication.getName(), request.locked());
        return ResponseEntity.ok(Map.of("success", true, "examLocked", request.locked()));
    }

    // ---------- học viên ----------

    @GetMapping("/api/user/classes")
    public ResponseEntity<?> listMyClasses(Authentication authentication) {
        return ResponseEntity.ok(databaseWorkerClient.listMyClasses(authentication.getName()));
    }

    @PostMapping("/api/user/classes/join")
    public ResponseEntity<?> joinClass(@RequestBody JoinRequest request, Authentication authentication) {
        String code = request == null || request.code() == null ? "" : request.code().replaceAll("[\\s-]", "");
        if (!code.matches("[A-Za-z0-9]{6,12}")) return badRequest("Mã lớp không hợp lệ");
        try {
            return ResponseEntity.ok(databaseWorkerClient.joinClass(authentication.getName(), code.toUpperCase()));
        } catch (HttpClientErrorException.NotFound exception) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("success", false, "message", "Không tìm thấy lớp với mã này"));
        } catch (HttpClientErrorException.Conflict exception) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("success", false, "message", "Bạn là chủ lớp này nên không cần tham gia"));
        } catch (HttpClientErrorException.Forbidden exception) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "success", false,
                    "code", "CLASS_BLOCKED",
                    "message", "Bạn đã bị giáo viên chặn khỏi lớp này"));
        }
    }

    @DeleteMapping("/api/user/classes/{classId}")
    public ResponseEntity<?> leaveClass(@PathVariable String classId, Authentication authentication) {
        databaseWorkerClient.leaveClass(authentication.getName(), classId);
        return ResponseEntity.noContent().build();
    }

    private static boolean isAdmin(Authentication authentication) {
        return authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_ADMIN".equals(authority.getAuthority()));
    }

    private static String ownerScope(Authentication authentication) {
        return isAdmin(authentication) ? null : authentication.getName();
    }

    private static boolean isValid(ClassRequest request) {
        return request != null && request.name() != null && !request.name().trim().isEmpty()
                && request.name().trim().length() <= 100
                && (request.description() == null || request.description().length() <= 1000);
    }

    private static String cleanDescription(String description) {
        return description == null || description.isBlank() ? null : description.trim();
    }

    private static ResponseEntity<Map<String, Object>> badRequest(String message) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("success", false, "message", message));
    }

    public record ClassRequest(String name, String description, boolean requireApproval) {}

    public record JoinRequest(String code) {}

    public record ExamLockRequest(Boolean locked) {}
}
