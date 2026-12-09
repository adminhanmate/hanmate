package com.example.backend.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.client.RestClientResponseException;

import com.example.backend.database.DatabaseWorkerClient;

@ExtendWith(MockitoExtension.class)
class ExamControllerTest {

    @Mock
    private DatabaseWorkerClient databaseWorkerClient;

    @InjectMocks
    private ExamController controller;

    @Test
    void startsAnAttemptBoundToTheCurrentLoginSession() {
        when(databaseWorkerClient.startExamAttempt(eq("student-1"), eq("session-1"), anyString()))
                .thenReturn(Map.of("attemptId", "attempt-1"));

        ResponseEntity<?> response = controller.getExam(authentication("student-1"), requestWithSession("session-1"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        assertEquals("attempt-1", body.get("attemptId"));
        assertEquals(5, ((java.util.List<?>) body.get("questions")).size());
        verify(databaseWorkerClient).startExamAttempt(eq("student-1"), eq("session-1"), anyString());
    }

    @Test
    void gradesAnswersOnTheServerAndEndsTheBoundAttempt() {
        ExamController.SubmitRequest submission = new ExamController.SubmitRequest(
                "attempt-1",
                Map.of("Q1", 0, "Q2", 1, "Q3", 1, "Q4", 1, "Q5", 0));

        ResponseEntity<?> response = controller.submitExam(
                submission, authentication("student-1"), requestWithSession("session-1"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        assertEquals(4, body.get("correctCount"));
        assertEquals(8.0, body.get("score"));
        verify(databaseWorkerClient).submitExamAttempt("student-1", "session-1", "attempt-1", 8.0);
    }

    @Test
    void rejectsSubmissionFromARequestWithoutASession() {
        ExamController.SubmitRequest submission = new ExamController.SubmitRequest("attempt-1", Map.of());

        ResponseEntity<?> response = controller.submitExam(
                submission, authentication("student-1"), new MockHttpServletRequest());

        assertEquals(HttpStatus.UNAUTHORIZED, response.getStatusCode());
    }

    @Test
    void reportsWhenAnotherDeviceAlreadyOwnsTheAttempt() {
        RestClientResponseException conflict = new RestClientResponseException(
                "Conflict",
                HttpStatus.CONFLICT,
                "Conflict",
                null,
                "{\"code\":\"EXAM_IN_PROGRESS\"}".getBytes(StandardCharsets.UTF_8),
                StandardCharsets.UTF_8);
        when(databaseWorkerClient.startExamAttempt(eq("student-1"), eq("session-1"), anyString()))
                .thenThrow(conflict);

        ResponseEntity<?> response = controller.getExam(authentication("student-1"), requestWithSession("session-1"));

        assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
        assertEquals("EXAM_IN_PROGRESS", ((Map<?, ?>) response.getBody()).get("code"));
    }

    @Test
    void reportsWhenThisSessionIsNoLongerTheLatestDevice() {
        RestClientResponseException conflict = new RestClientResponseException(
                "Conflict",
                HttpStatus.CONFLICT,
                "Conflict",
                null,
                "{\"code\":\"EXAM_DEVICE_SUPERSEDED\"}".getBytes(StandardCharsets.UTF_8),
                StandardCharsets.UTF_8);
        when(databaseWorkerClient.startExamAttempt(eq("student-1"), eq("session-1"), anyString()))
                .thenThrow(conflict);

        ResponseEntity<?> response = controller.getExam(authentication("student-1"), requestWithSession("session-1"));

        assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
        assertEquals("EXAM_DEVICE_SUPERSEDED", ((Map<?, ?>) response.getBody()).get("code"));
    }

    private static Authentication authentication(String userId) {
        return new UsernamePasswordAuthenticationToken(userId, null);
    }

    private static MockHttpServletRequest requestWithSession(String sessionId) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setAttribute("hanmate.sessionId", sessionId);
        return request;
    }
}
