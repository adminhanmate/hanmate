package com.example.backend.controller;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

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
import com.example.backend.service.MaterialLinks;

/**
 * Giáo viên/admin tạo bài kiểm tra cho từng bài học nhỏ hoặc bài tổng kết của bài học lớn.
 * Giáo viên chỉ quản lý bài kiểm tra trong bài học lớn của mình; admin quản lý tất cả.
 */
@RestController
@PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
public class ExamManagementController {

    private static final Pattern ID = Pattern.compile("^[A-Za-z0-9_-]{1,128}$");
    private static final int MAX_QUESTIONS = 200;

    private final DatabaseWorkerClient databaseWorkerClient;

    public ExamManagementController(DatabaseWorkerClient databaseWorkerClient) {
        this.databaseWorkerClient = databaseWorkerClient;
    }

    @GetMapping("/api/teacher/courses/{courseId}/exams")
    public ResponseEntity<?> listExams(@PathVariable String courseId, Authentication authentication) {
        if (!ID.matcher(courseId).matches()) return badRequest("Mã bài học lớn không hợp lệ");
        return ResponseEntity.ok(databaseWorkerClient.listCourseExams(
                courseId, ownerScope(authentication), isAdmin(authentication)));
    }

    @PostMapping("/api/teacher/courses/{courseId}/exams")
    public ResponseEntity<?> createExam(
            @PathVariable String courseId,
            @RequestBody ExamRequest request,
            Authentication authentication) {
        if (!ID.matcher(courseId).matches()) return badRequest("Mã bài học lớn không hợp lệ");
        Map<String, Object> fields;
        try {
            fields = toWorkerFields(request);
        } catch (IllegalArgumentException exception) {
            return badRequest(exception.getMessage());
        }
        try {
            return ResponseEntity.status(HttpStatus.CREATED).body(databaseWorkerClient.createExam(
                    courseId, ownerScope(authentication), isAdmin(authentication), authentication.getName(), fields));
        } catch (HttpClientErrorException.BadRequest exception) {
            return badRequest("Bài kiểm tra không hợp lệ. Hãy kiểm tra lại câu hỏi và đáp án.");
        }
    }

    @GetMapping("/api/teacher/exams/{examId}")
    public ResponseEntity<?> getExam(@PathVariable String examId, Authentication authentication) {
        if (!ID.matcher(examId).matches()) return badRequest("Mã bài kiểm tra không hợp lệ");
        return ResponseEntity.ok(databaseWorkerClient.getManagedExam(
                examId, ownerScope(authentication), isAdmin(authentication)));
    }

    @GetMapping("/api/teacher/exams/{examId}/results")
    public ResponseEntity<?> getExamResults(@PathVariable String examId, Authentication authentication) {
        if (!ID.matcher(examId).matches()) return badRequest("Mã bài kiểm tra không hợp lệ");
        return ResponseEntity.ok(databaseWorkerClient.getExamResults(
                examId, ownerScope(authentication), isAdmin(authentication)));
    }

    @PutMapping("/api/teacher/exams/{examId}")
    public ResponseEntity<?> updateExam(
            @PathVariable String examId,
            @RequestBody ExamRequest request,
            Authentication authentication) {
        if (!ID.matcher(examId).matches()) return badRequest("Mã bài kiểm tra không hợp lệ");
        Map<String, Object> fields;
        try {
            fields = toWorkerFields(request);
        } catch (IllegalArgumentException exception) {
            return badRequest(exception.getMessage());
        }
        try {
            return ResponseEntity.ok(databaseWorkerClient.updateExam(
                    examId, ownerScope(authentication), isAdmin(authentication), fields));
        } catch (HttpClientErrorException.BadRequest exception) {
            return badRequest("Bài kiểm tra không hợp lệ. Hãy kiểm tra lại câu hỏi và đáp án.");
        } catch (HttpClientErrorException.Conflict exception) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "success", false,
                    "code", "EXAM_HAS_ACTIVE_ATTEMPTS",
                    "message", "Đang có học viên làm bài này. Hãy sửa lại sau khi họ nộp bài."));
        }
    }

    @DeleteMapping("/api/teacher/exams/{examId}")
    public ResponseEntity<?> deleteExam(@PathVariable String examId, Authentication authentication) {
        if (!ID.matcher(examId).matches()) return badRequest("Mã bài kiểm tra không hợp lệ");
        databaseWorkerClient.deleteExam(examId, ownerScope(authentication), isAdmin(authentication));
        return ResponseEntity.noContent().build();
    }

    /**
     * Chuẩn hóa dữ liệu gửi xuống Worker: link nghe YouTube/Drive được đưa về dạng chuẩn
     * (cùng quy tắc với tài liệu dạng link); Worker kiểm tra chi tiết câu hỏi/đáp án.
     */
    static Map<String, Object> toWorkerFields(ExamRequest request) {
        if (request == null || request.title() == null || request.title().isBlank()
                || request.questions() == null || request.questions().size() > MAX_QUESTIONS) {
            throw new IllegalArgumentException("Thông tin bài kiểm tra không hợp lệ");
        }
        if (request.lessonId() != null && !ID.matcher(request.lessonId()).matches()) {
            throw new IllegalArgumentException("Bài học nhỏ không hợp lệ");
        }
        List<Map<String, Object>> questions = new ArrayList<>();
        for (QuestionRequest question : request.questions()) {
            if (question == null) throw new IllegalArgumentException("Câu hỏi không hợp lệ");
            Map<String, Object> item = new HashMap<>();
            item.put("id", question.id());
            item.put("type", question.type());
            item.put("prompt", question.prompt());
            item.put("options", question.options());
            item.put("answer", question.answer());
            item.put("points", question.points());
            item.put("explanation", question.explanation());
            String audioUrl = question.audioUrl() == null ? "" : question.audioUrl().trim();
            if (!audioUrl.isEmpty()) {
                String source = question.audioSource();
                if (MaterialLinks.YOUTUBE.equals(source)) {
                    audioUrl = MaterialLinks.canonicalYouTube(audioUrl);
                } else if (MaterialLinks.DRIVE.equals(source)) {
                    audioUrl = MaterialLinks.canonicalDrive(audioUrl);
                } else if (!"UPLOAD".equals(source)) {
                    throw new IllegalArgumentException("Nguồn audio không hợp lệ");
                }
                item.put("audioUrl", audioUrl);
                item.put("audioSource", source);
            }
            questions.add(item);
        }
        Map<String, Object> fields = new HashMap<>();
        fields.put("lessonId", request.lessonId());
        fields.put("title", request.title().trim());
        fields.put("description", request.description());
        fields.put("timeLimitMinutes", request.timeLimitMinutes());
        fields.put("maxAttempts", request.maxAttempts());
        fields.put("showAnswers", request.showAnswers() == null || request.showAnswers());
        fields.put("published", Boolean.TRUE.equals(request.published()));
        fields.put("questions", questions);
        return fields;
    }

    private static boolean isAdmin(Authentication authentication) {
        return authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_ADMIN".equals(authority.getAuthority()));
    }

    private static String ownerScope(Authentication authentication) {
        return isAdmin(authentication) ? null : authentication.getName();
    }

    private static ResponseEntity<Map<String, Object>> badRequest(String message) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("success", false, "message", message));
    }

    public record QuestionRequest(
            String id,
            String type,
            String prompt,
            String audioUrl,
            String audioSource,
            List<String> options,
            Map<String, Object> answer,
            Double points,
            String explanation) {}

    public record ExamRequest(
            String lessonId,
            String title,
            String description,
            Integer timeLimitMinutes,
            Integer maxAttempts,
            Boolean showAnswers,
            Boolean published,
            List<QuestionRequest> questions) {}
}
