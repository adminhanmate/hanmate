package com.example.backend.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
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
        when(databaseWorkerClient.startExam(eq("exam-1"), eq("student-1"), eq("session-1"), anyString()))
                .thenReturn(Map.of("success", true, "attemptId", "attempt-1"));

        ResponseEntity<?> response = controller.startExam(
                "exam-1", authentication("student-1"), requestWithSession("session-1"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("attempt-1", ((Map<?, ?>) response.getBody()).get("attemptId"));
    }

    @Test
    void submitsAnswersForServerSideGrading() {
        Map<String, Object> answers = Map.of("q1", 0, "q2", java.util.List.of(0, 2), "q3", "ni hao");
        when(databaseWorkerClient.submitExam("attempt-1", "student-1", "session-1", answers))
                .thenReturn(Map.of("success", true, "score", 8.0));

        ResponseEntity<?> response = controller.submitExam("attempt-1",
                new ExamController.SubmitRequest(answers), authentication("student-1"), requestWithSession("session-1"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(8.0, ((Map<?, ?>) response.getBody()).get("score"));
    }

    @Test
    void rejectsSubmissionWithoutASessionOrWithInvalidKeys() {
        ResponseEntity<?> noSession = controller.submitExam("attempt-1",
                new ExamController.SubmitRequest(Map.of()), authentication("student-1"), new MockHttpServletRequest());
        ResponseEntity<?> badKey = controller.submitExam("attempt-1",
                new ExamController.SubmitRequest(Map.of("../x", 1)), authentication("student-1"),
                requestWithSession("session-1"));

        assertEquals(HttpStatus.UNAUTHORIZED, noSession.getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, badKey.getStatusCode());
        verifyNoInteractions(databaseWorkerClient);
    }

    @Test
    void reportsWhenThisSessionIsNoLongerTheLatestDevice() {
        when(databaseWorkerClient.startExam(eq("exam-1"), eq("student-1"), eq("session-1"), anyString()))
                .thenThrow(workerError(HttpStatus.CONFLICT, "{\"code\":\"EXAM_DEVICE_SUPERSEDED\"}"));

        ResponseEntity<?> response = controller.startExam(
                "exam-1", authentication("student-1"), requestWithSession("session-1"));

        assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
        assertEquals("EXAM_DEVICE_SUPERSEDED", ((Map<?, ?>) response.getBody()).get("code"));
    }

    @Test
    void reportsClassLockAndOtherExamInProgress() {
        when(databaseWorkerClient.startExam(eq("exam-1"), eq("student-1"), eq("session-1"), anyString()))
                .thenThrow(workerError(HttpStatus.FORBIDDEN, "{\"success\":false,\"code\":\"EXAM_CLASS_LOCKED\"}"));
        when(databaseWorkerClient.startExam(eq("exam-2"), eq("student-1"), eq("session-1"), anyString()))
                .thenThrow(workerError(HttpStatus.CONFLICT,
                        "{\"code\":\"EXAM_OTHER_IN_PROGRESS\",\"examId\":\"exam-1\"}"));

        ResponseEntity<?> locked = controller.startExam(
                "exam-1", authentication("student-1"), requestWithSession("session-1"));
        ResponseEntity<?> other = controller.startExam(
                "exam-2", authentication("student-1"), requestWithSession("session-1"));

        assertEquals(HttpStatus.FORBIDDEN, locked.getStatusCode());
        assertEquals("EXAM_CLASS_LOCKED", ((Map<?, ?>) locked.getBody()).get("code"));
        assertEquals("exam-1", ((Map<?, ?>) other.getBody()).get("examId"));
    }

    @Test
    void listsExamsOfTheCurrentUser() {
        when(databaseWorkerClient.listStudentExams("student-1", "course-1"))
                .thenReturn(Map.of("success", true, "exams", java.util.List.of()));

        ResponseEntity<?> response = controller.listExams("course-1", authentication("student-1"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(databaseWorkerClient).listStudentExams("student-1", "course-1");
    }

    private static RestClientResponseException workerError(HttpStatus status, String body) {
        return new RestClientResponseException(status.getReasonPhrase(), status, status.getReasonPhrase(), null,
                body.getBytes(StandardCharsets.UTF_8), StandardCharsets.UTF_8);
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
