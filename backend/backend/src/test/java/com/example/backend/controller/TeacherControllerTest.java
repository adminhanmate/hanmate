package com.example.backend.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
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

    /** Giáo viên không được xem/thu hồi thiết bị đăng nhập hay kết thúc bài thi qua TeacherController. */
    @Test
    void teacherControllerExposesNoDeviceOrSessionEndpoints() {
        List<String> paths = java.util.Arrays.stream(TeacherController.class.getDeclaredMethods())
                .flatMap(method -> java.util.stream.Stream.of(
                        method.getAnnotation(org.springframework.web.bind.annotation.GetMapping.class) == null
                                ? new String[0]
                                : method.getAnnotation(org.springframework.web.bind.annotation.GetMapping.class).value(),
                        method.getAnnotation(org.springframework.web.bind.annotation.PostMapping.class) == null
                                ? new String[0]
                                : method.getAnnotation(org.springframework.web.bind.annotation.PostMapping.class).value(),
                        method.getAnnotation(org.springframework.web.bind.annotation.DeleteMapping.class) == null
                                ? new String[0]
                                : method.getAnnotation(org.springframework.web.bind.annotation.DeleteMapping.class).value()))
                .flatMap(java.util.Arrays::stream)
                .toList();

        assertEquals(List.of("/api/teacher/students"), paths);
    }
}
