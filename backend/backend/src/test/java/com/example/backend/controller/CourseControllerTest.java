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
import com.example.backend.service.LocalMaterialStorageService;

@ExtendWith(MockitoExtension.class)
class CourseControllerTest {

    @Mock
    private DatabaseWorkerClient databaseWorkerClient;

    @Mock
    private LocalMaterialStorageService materialStorage;

    @InjectMocks
    private CourseController controller;

    @Test
    void listsAllMaterialsForAdminAcrossCourseOwnership() {
        List<Map<String, Object>> materials = List.of(Map.of("id", "material-1"));
        when(databaseWorkerClient.listAllMaterials(null, true)).thenReturn(materials);
        Authentication admin = new UsernamePasswordAuthenticationToken(
                "admin-1", "", List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));

        ResponseEntity<?> response = controller.getAllTeacherMaterials(admin);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(materials, response.getBody());
        verify(databaseWorkerClient).listAllMaterials(null, true);
    }

    @Test
    void listsAllMaterialsWithinTeacherOwnership() {
        List<Map<String, Object>> materials = List.of();
        when(databaseWorkerClient.listAllMaterials("teacher-1", false)).thenReturn(materials);
        Authentication teacher = new UsernamePasswordAuthenticationToken(
                "teacher-1", "", List.of(new SimpleGrantedAuthority("ROLE_TEACHER")));

        ResponseEntity<?> response = controller.getAllTeacherMaterials(teacher);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(materials, response.getBody());
        verify(databaseWorkerClient).listAllMaterials("teacher-1", false);
    }

    @Test
    void listsLessonMaterialsForAdminAcrossCourseOwnership() {
        List<Map<String, Object>> materials = List.of(Map.of("id", "material-1"));
        when(databaseWorkerClient.listLessonMaterials("course-1", "lesson-1", null, true))
                .thenReturn(materials);
        Authentication admin = new UsernamePasswordAuthenticationToken(
                "admin-1", "", List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));

        ResponseEntity<?> response = controller.getTeacherLessonMaterials("course-1", "lesson-1", admin);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(materials, response.getBody());
        verify(databaseWorkerClient).listLessonMaterials("course-1", "lesson-1", null, true);
    }

    @Test
    void listsLessonMaterialsWithinTeacherOwnership() {
        List<Map<String, Object>> materials = List.of();
        when(databaseWorkerClient.listLessonMaterials("course-1", "lesson-1", "teacher-1", false))
                .thenReturn(materials);
        Authentication teacher = new UsernamePasswordAuthenticationToken(
                "teacher-1", "", List.of(new SimpleGrantedAuthority("ROLE_TEACHER")));

        ResponseEntity<?> response = controller.getTeacherLessonMaterials("course-1", "lesson-1", teacher);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(materials, response.getBody());
        verify(databaseWorkerClient).listLessonMaterials("course-1", "lesson-1", "teacher-1", false);
    }
}
