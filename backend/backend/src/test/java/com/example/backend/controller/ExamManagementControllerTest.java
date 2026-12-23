package com.example.backend.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import com.example.backend.database.DatabaseWorkerClient;

@ExtendWith(MockitoExtension.class)
class ExamManagementControllerTest {

    @Mock
    private DatabaseWorkerClient databaseWorkerClient;

    @InjectMocks
    private ExamManagementController controller;

    private static Authentication user(String id, String role) {
        return new UsernamePasswordAuthenticationToken(id, "", List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }

    private static ExamManagementController.ExamRequest exam(ExamManagementController.QuestionRequest question) {
        return new ExamManagementController.ExamRequest(
                null, " Tổng kết HSK 1 ", null, 30, 2, null, true, List.of(question));
    }

    @Test
    @SuppressWarnings("unchecked")
    void canonicalisesListeningLinksAndScopesTeacherToOwnCourses() {
        ExamManagementController.QuestionRequest listening = new ExamManagementController.QuestionRequest(
                null, "SINGLE", "Nghe và chọn", "https://youtu.be/dQw4w9WgXcQ?t=3", "YOUTUBE",
                List.of("A", "B"), Map.of("index", 1), null, null);
        when(databaseWorkerClient.createExam(eq("course-1"), eq("teacher-1"), eq(false), eq("teacher-1"), any()))
                .thenReturn(Map.of("id", "exam-1"));

        ResponseEntity<?> response = controller.createExam("course-1", exam(listening), user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        ArgumentCaptor<Map<String, Object>> fields = ArgumentCaptor.forClass(Map.class);
        verify(databaseWorkerClient).createExam(eq("course-1"), eq("teacher-1"), eq(false), eq("teacher-1"),
                fields.capture());
        assertEquals("Tổng kết HSK 1", fields.getValue().get("title"));
        assertEquals(true, fields.getValue().get("showAnswers"));
        Map<String, Object> question = ((List<Map<String, Object>>) fields.getValue().get("questions")).get(0);
        assertEquals("https://www.youtube.com/watch?v=dQw4w9WgXcQ", question.get("audioUrl"));
    }

    @Test
    void rejectsUnknownAudioSourcesBeforeCallingTheWorker() {
        ExamManagementController.QuestionRequest bad = new ExamManagementController.QuestionRequest(
                null, "SINGLE", "Nghe", "https://evil.example/a.mp3", "WEB",
                List.of("A", "B"), Map.of("index", 0), null, null);

        ResponseEntity<?> response = controller.createExam("course-1", exam(bad), user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        verifyNoInteractions(databaseWorkerClient);
    }

    @Test
    void adminManagesExamsOfAnyCourse() {
        controller.listExams("course-1", user("admin-1", "ADMIN"));
        controller.deleteExam("exam-1", user("admin-1", "ADMIN"));

        verify(databaseWorkerClient).listCourseExams("course-1", null, true);
        verify(databaseWorkerClient).deleteExam("exam-1", null, true);
    }

    @Test
    void examResultsAreScopedToTheTeacherAndValidated() {
        when(databaseWorkerClient.getExamResults("exam-1", "teacher-1", false))
                .thenReturn(Map.of("students", List.of()));

        ResponseEntity<?> ok = controller.getExamResults("exam-1", user("teacher-1", "TEACHER"));
        ResponseEntity<?> bad = controller.getExamResults("../x", user("teacher-1", "TEACHER"));
        controller.getExamResults("exam-2", user("admin-1", "ADMIN"));

        assertEquals(HttpStatus.OK, ok.getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, bad.getStatusCode());
        verify(databaseWorkerClient).getExamResults("exam-1", "teacher-1", false);
        verify(databaseWorkerClient).getExamResults("exam-2", null, true);
    }
}
