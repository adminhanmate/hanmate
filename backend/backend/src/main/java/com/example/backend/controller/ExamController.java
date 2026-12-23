package com.example.backend.controller;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClientResponseException;

import com.example.backend.database.DatabaseWorkerClient;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Học viên làm bài kiểm tra do giáo viên/admin tạo. Chấm điểm ở Database Worker
 * (đáp án đúng không rời khỏi server trước khi nộp). Chỉ phiên đăng nhập mới nhất
 * của tài khoản được làm bài.
 */
@RestController
public class ExamController {

    private static final Pattern ID = Pattern.compile("^[A-Za-z0-9_-]{1,128}$");
    private static final Pattern CODE = Pattern.compile("\"code\"\\s*:\\s*\"([A-Z_]+)\"");
    private static final Pattern EXAM_ID = Pattern.compile("\"examId\"\\s*:\\s*\"([A-Za-z0-9_-]{1,128})\"");
    private static final int MAX_ANSWERS = 200;

    private final DatabaseWorkerClient databaseWorkerClient;

    public ExamController(DatabaseWorkerClient databaseWorkerClient) {
        this.databaseWorkerClient = databaseWorkerClient;
    }

    @GetMapping("/api/user/exams")
    public ResponseEntity<?> listExams(
            @RequestParam(required = false) String courseId,
            Authentication authentication) {
        if (courseId != null && !ID.matcher(courseId).matches()) {
            return failure(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Mã bài học lớn không hợp lệ.");
        }
        return ResponseEntity.ok(databaseWorkerClient.listStudentExams(authentication.getName(), courseId));
    }

    @PostMapping("/api/user/exams/{examId}/start")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<?> startExam(
            @PathVariable String examId,
            Authentication authentication,
            HttpServletRequest request) {
        if (!ID.matcher(examId).matches()) {
            return failure(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Mã bài kiểm tra không hợp lệ.");
        }
        String sessionId = currentSessionId(request);
        if (sessionId == null) {
            return failure(HttpStatus.UNAUTHORIZED, "SESSION_INVALID", "Phiên đăng nhập không hợp lệ.");
        }
        try {
            return ResponseEntity.ok(databaseWorkerClient.startExam(
                    examId, authentication.getName(), sessionId, UUID.randomUUID().toString()));
        } catch (RestClientResponseException exception) {
            return workerFailure(exception);
        }
    }

    @PostMapping("/api/user/exams/attempts/{attemptId}/submit")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<?> submitExam(
            @PathVariable String attemptId,
            @RequestBody SubmitRequest requestBody,
            Authentication authentication,
            HttpServletRequest request) {
        if (!ID.matcher(attemptId).matches() || requestBody == null || requestBody.answers() == null
                || requestBody.answers().size() > MAX_ANSWERS
                || !requestBody.answers().keySet().stream().allMatch(key -> key != null && ID.matcher(key).matches())) {
            return failure(HttpStatus.BAD_REQUEST, "INVALID_EXAM_SUBMISSION", "Thông tin nộp bài không hợp lệ.");
        }
        String sessionId = currentSessionId(request);
        if (sessionId == null) {
            return failure(HttpStatus.UNAUTHORIZED, "SESSION_INVALID", "Phiên đăng nhập không hợp lệ.");
        }
        try {
            return ResponseEntity.ok(databaseWorkerClient.submitExam(
                    attemptId, authentication.getName(), sessionId, requestBody.answers()));
        } catch (RestClientResponseException exception) {
            return workerFailure(exception);
        }
    }

    private static String currentSessionId(HttpServletRequest request) {
        Object value = request.getAttribute("hanmate.sessionId");
        return value instanceof String sessionId && !sessionId.isBlank() ? sessionId : null;
    }

    static ResponseEntity<Map<String, Object>> workerFailure(RestClientResponseException exception) {
        String body = exception.getResponseBodyAsString();
        Matcher codeMatcher = CODE.matcher(body == null ? "" : body);
        String code = codeMatcher.find() ? codeMatcher.group(1) : "EXAM_REQUEST_FAILED";
        String message = switch (code) {
            case "EXAM_IN_PROGRESS" -> "Bài kiểm tra đang được làm trên một thiết bị khác.";
            case "EXAM_OTHER_IN_PROGRESS" -> "Bạn đang làm dở một bài kiểm tra khác. Hãy nộp bài đó trước.";
            case "EXAM_ACCESS_LOCKED" -> "Tài khoản hiện không được phép làm bài kiểm tra.";
            case "EXAM_CLASS_LOCKED" -> "Giáo viên đã khóa quyền làm bài kiểm tra của bạn trong lớp này.";
            case "EXAM_ACCESS_DENIED" -> "Chỉ tài khoản học viên mới được làm bài kiểm tra.";
            case "EXAM_DEVICE_SUPERSEDED" ->
                    "Chỉ thiết bị đăng nhập gần nhất được làm bài. Hãy đăng xuất các thiết bị khác rồi thử lại.";
            case "EXAM_ATTEMPTS_EXCEEDED" -> "Bạn đã dùng hết số lần làm bài kiểm tra này.";
            case "EXAM_NOT_FOUND" -> "Không tìm thấy bài kiểm tra hoặc bài chưa được công bố.";
            case "EXAM_ATTEMPT_INVALID" -> "Lượt làm bài đã kết thúc hoặc không thuộc thiết bị này.";
            case "SESSION_INVALID" -> "Phiên đăng nhập không hợp lệ.";
            default -> "Không thể xử lý yêu cầu bài kiểm tra.";
        };
        int status = exception.getStatusCode().value();
        HttpStatus httpStatus = status >= 400 && status < 500 ? HttpStatus.valueOf(status) : HttpStatus.BAD_GATEWAY;
        Map<String, Object> response = new HashMap<>();
        response.put("success", false);
        response.put("code", code);
        response.put("message", message);
        Matcher examMatcher = EXAM_ID.matcher(body == null ? "" : body);
        if ("EXAM_OTHER_IN_PROGRESS".equals(code) && examMatcher.find()) {
            response.put("examId", examMatcher.group(1));
        }
        return ResponseEntity.status(httpStatus).body(response);
    }

    private static ResponseEntity<Map<String, Object>> failure(HttpStatus status, String code, String message) {
        return ResponseEntity.status(status).body(Map.of("success", false, "code", code, "message", message));
    }

    public record SubmitRequest(Map<String, Object> answers) {}
}
