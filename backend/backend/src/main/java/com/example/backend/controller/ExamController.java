package com.example.backend.controller;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClientResponseException;

import com.example.backend.database.DatabaseWorkerClient;

import jakarta.servlet.http.HttpServletRequest;

@RestController
public class ExamController {

    private static final List<Question> QUESTIONS = List.of(
            new Question("Q1", "Trong JavaScript, từ khóa nào dùng để khai báo biến không thể gán lại?",
                    List.of("const", "let", "var", "static"), 0),
            new Question("Q2", "HTML là viết tắt của cụm từ nào?",
                    List.of("HyperText Markup Language", "HighText Machine Language",
                            "Hyperlink Text Management Language", "Home Tool Markup Language"), 0),
            new Question("Q3", "Cấu trúc dữ liệu nào thường dùng để lưu các cặp khóa - giá trị trong Java?",
                    List.of("ArrayList", "HashMap", "Stack", "Queue"), 1),
            new Question("Q4", "Kết quả của biểu thức JavaScript 2 + '3' là gì?",
                    List.of("5", "23", "NaN", "Lỗi cú pháp"), 1),
            new Question("Q5", "HTTP status code nào thường biểu thị yêu cầu thành công?",
                    List.of("200", "301", "404", "500"), 0));

    private final DatabaseWorkerClient databaseWorkerClient;

    public ExamController(DatabaseWorkerClient databaseWorkerClient) {
        this.databaseWorkerClient = databaseWorkerClient;
    }

    @GetMapping("/api/user/exam")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<?> getExam(Authentication authentication, HttpServletRequest request) {
        String sessionId = currentSessionId(request);
        if (sessionId == null) {
            return failure(HttpStatus.UNAUTHORIZED, "SESSION_INVALID", "Phiên đăng nhập không hợp lệ.");
        }
        try {
            Map<String, Object> attempt = databaseWorkerClient.startExamAttempt(
                    authentication.getName(), sessionId, UUID.randomUUID().toString());
            List<Map<String, Object>> questions = QUESTIONS.stream()
                    .map(Question::publicQuestion)
                    .toList();
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "attemptId", attempt.get("attemptId"),
                    "title", "Bài kiểm tra lập trình cơ bản",
                    "questions", questions));
        } catch (RestClientResponseException exception) {
            return workerFailure(exception);
        }
    }

    @PostMapping("/api/user/exam/submit")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<?> submitExam(
            @RequestBody SubmitRequest requestBody,
            Authentication authentication,
            HttpServletRequest request) {
        if (requestBody == null || requestBody.attemptId() == null
                || !requestBody.attemptId().matches("^[A-Za-z0-9_-]{1,128}$")
                || requestBody.answers() == null) {
            return failure(HttpStatus.BAD_REQUEST, "INVALID_EXAM_SUBMISSION", "Thông tin nộp bài không hợp lệ.");
        }
        String sessionId = currentSessionId(request);
        if (sessionId == null) {
            return failure(HttpStatus.UNAUTHORIZED, "SESSION_INVALID", "Phiên đăng nhập không hợp lệ.");
        }
        for (Map.Entry<String, Integer> answer : requestBody.answers().entrySet()) {
            Question question = findQuestion(answer.getKey());
            if (question == null || answer.getValue() == null
                    || answer.getValue() < 0 || answer.getValue() >= question.options().size()) {
                return failure(HttpStatus.BAD_REQUEST, "INVALID_EXAM_SUBMISSION", "Đáp án nộp lên không hợp lệ.");
            }
        }

        int correctCount = 0;
        List<Map<String, Object>> details = new ArrayList<>();
        for (Question question : QUESTIONS) {
            int chosenIndex = requestBody.answers().getOrDefault(question.id(), -1);
            if (chosenIndex == question.correctIndex()) {
                correctCount++;
            }
            details.add(Map.of(
                    "questionId", question.id(),
                    "chosenIndex", chosenIndex,
                    "correctIndex", question.correctIndex()));
        }
        double score = Math.round((10.0 * correctCount / QUESTIONS.size()) * 10.0) / 10.0;

        try {
            databaseWorkerClient.submitExamAttempt(
                    authentication.getName(), sessionId, requestBody.attemptId(), score);
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "score", score,
                    "correctCount", correctCount,
                    "totalQuestions", QUESTIONS.size(),
                    "details", details));
        } catch (RestClientResponseException exception) {
            return workerFailure(exception);
        }
    }

    private static Question findQuestion(String id) {
        return QUESTIONS.stream().filter(question -> question.id().equals(id)).findFirst().orElse(null);
    }

    private static String currentSessionId(HttpServletRequest request) {
        Object value = request.getAttribute("hanmate.sessionId");
        return value instanceof String sessionId && !sessionId.isBlank() ? sessionId : null;
    }

    private static ResponseEntity<Map<String, Object>> workerFailure(RestClientResponseException exception) {
        String body = exception.getResponseBodyAsString();
        String code = body.contains("EXAM_IN_PROGRESS") ? "EXAM_IN_PROGRESS"
                : body.contains("MULTIPLE_ACTIVE_SESSIONS") ? "MULTIPLE_ACTIVE_SESSIONS"
                : body.contains("EXAM_ACCESS_LOCKED") ? "EXAM_ACCESS_LOCKED"
                : body.contains("EXAM_DEVICE_SUPERSEDED") ? "EXAM_DEVICE_SUPERSEDED"
                : body.contains("EXAM_ATTEMPT_INVALID") ? "EXAM_ATTEMPT_INVALID"
                : body.contains("SESSION_INVALID") ? "SESSION_INVALID"
                : "EXAM_REQUEST_FAILED";
        String message = switch (code) {
            case "EXAM_IN_PROGRESS" -> "Bài thi đang được thực hiện trên một thiết bị khác.";
            case "MULTIPLE_ACTIVE_SESSIONS" -> "Hãy đăng xuất các thiết bị khác trước khi bắt đầu bài thi.";
            case "EXAM_ACCESS_LOCKED" -> "Tài khoản hiện không được phép làm bài thi.";
            case "EXAM_DEVICE_SUPERSEDED" -> "Chỉ thiết bị đăng nhập gần nhất được phép truy cập bài thi.";
            case "EXAM_ATTEMPT_INVALID" -> "Bài thi đã kết thúc hoặc không thuộc thiết bị này.";
            case "SESSION_INVALID" -> "Phiên đăng nhập không hợp lệ.";
            default -> "Không thể xử lý yêu cầu bài thi.";
        };
        return failure(HttpStatus.valueOf(exception.getStatusCode().value()), code, message);
    }

    private static ResponseEntity<Map<String, Object>> failure(HttpStatus status, String code, String message) {
        return ResponseEntity.status(status).body(Map.of(
                "success", false,
                "code", code,
                "message", message));
    }

    private record Question(String id, String question, List<String> options, int correctIndex) {
        private Map<String, Object> publicQuestion() {
            return Map.of("id", id, "question", question, "options", options);
        }
    }

    public record SubmitRequest(String attemptId, Map<String, Integer> answers) {}
}
