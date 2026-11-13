package com.example.backend.config;

import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.RestClientResponseException;

/**
 * Maps errors returned by the Database Worker to sensible HTTP statuses
 * instead of a generic 500 (for example 404 when a course does not exist).
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(RestClientResponseException.class)
    public ResponseEntity<Map<String, Object>> handleWorkerError(RestClientResponseException exception) {
        int status = exception.getStatusCode().value();
        if (status == 400 || status == 404 || status == 409) {
            String message = status == 404 ? "Không tìm thấy dữ liệu" : "Yêu cầu không hợp lệ";
            return ResponseEntity.status(status).body(Map.of("success", false, "message", message));
        }
        log.error("Database Worker returned HTTP {}", status, exception);
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(Map.of("success", false, "message", "Dịch vụ cơ sở dữ liệu không khả dụng"));
    }
}
