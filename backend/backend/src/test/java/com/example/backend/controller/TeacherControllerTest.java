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

import com.example.backend.database.DatabaseWorkerClient;

@ExtendWith(MockitoExtension.class)
class TeacherControllerTest {

    @Mock
    private DatabaseWorkerClient databaseWorkerClient;

    @InjectMocks
    private TeacherController controller;

    @Test
    void searchesStudentsWithANormalizedKeyword() {
        List<Map<String, Object>> students = List.of(
                Map.of("id", "student-1", "fullName", "Student One"));
        when(databaseWorkerClient.listTeacherStudents("hai")).thenReturn(students);

        ResponseEntity<?> response = controller.getStudents("  hai  ");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(students, response.getBody());
        verify(databaseWorkerClient).listTeacherStudents("hai");
    }

    @Test
    void rejectsKeywordsLongerThanOneHundredCharacters() {
        ResponseEntity<?> response = controller.getStudents("x".repeat(101));

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
    }
}
