package com.example.backend.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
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
class TeacherControllerTest {

    @Mock
    private DatabaseWorkerClient databaseWorkerClient;

    @InjectMocks
    private TeacherController controller;

    private static Authentication user(String id, String role) {
        return new UsernamePasswordAuthenticationToken(id, "", List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }

    @Test
    void teacherSeesOnlyStudentsOfOwnClassesWithANormalizedKeyword() {
        List<Map<String, Object>> students = List.of(
                Map.of("id", "student-1", "fullName", "Student One",
                        "classes", List.of(Map.of("id", "class-1", "name", "Lop A"))));
        when(databaseWorkerClient.listClassStudents("teacher-1", false, "hai")).thenReturn(students);

        ResponseEntity<?> response = controller.getStudents("  hai  ", user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(students, response.getBody());
        verify(databaseWorkerClient).listClassStudents("teacher-1", false, "hai");
    }

    @Test
    void adminSeesStudentsOfAllClasses() {
        when(databaseWorkerClient.listClassStudents(null, true, "")).thenReturn(List.of());

        ResponseEntity<?> response = controller.getStudents("", user("admin-1", "ADMIN"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(databaseWorkerClient).listClassStudents(null, true, "");
    }

    @Test
    void rejectsKeywordsLongerThanOneHundredCharacters() {
        ResponseEntity<?> response = controller.getStudents("x".repeat(101), user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
    }

    @Test
    void teacherCannotSeeSessionsOfAStudentOutsideTheirClasses() {
        when(databaseWorkerClient.isClassStudent("student-9", "teacher-1", false)).thenReturn(false);

        ResponseEntity<?> response = controller.getStudentSessions("student-9", user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
        verify(databaseWorkerClient, never()).listStudentSessions(anyString());
    }

    @Test
    void teacherManagesSessionsOfAStudentInTheirClass() {
        when(databaseWorkerClient.isClassStudent("student-1", "teacher-1", false)).thenReturn(true);
        when(databaseWorkerClient.listStudentSessions("student-1")).thenReturn(Map.of("sessions", List.of()));

        ResponseEntity<?> response = controller.getStudentSessions("student-1", user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
    }

    @Test
    void teacherCannotRevokeOrEndExamForStudentsOutsideTheirClasses() {
        when(databaseWorkerClient.isClassStudent("student-9", "teacher-1", false)).thenReturn(false);

        assertEquals(HttpStatus.NOT_FOUND,
                controller.revokeStudentSession("student-9", "s-1", user("teacher-1", "TEACHER")).getStatusCode());
        assertEquals(HttpStatus.NOT_FOUND,
                controller.endStudentExam("student-9", user("teacher-1", "TEACHER")).getStatusCode());
        verify(databaseWorkerClient, never()).revokeStudentSession(anyString(), anyString());
        verify(databaseWorkerClient, never()).endExamAttempt(anyString(), anyString());
    }

    @Test
    void adminManagesAnyStudentWithoutMembershipCheck() {
        when(databaseWorkerClient.listStudentSessions("student-9")).thenReturn(Map.of("sessions", List.of()));

        ResponseEntity<?> response = controller.getStudentSessions("student-9", user("admin-1", "ADMIN"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(databaseWorkerClient, never()).isClassStudent(anyString(), anyString(), org.mockito.ArgumentMatchers.anyBoolean());
    }
}
