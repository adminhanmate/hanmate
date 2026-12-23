package com.example.backend.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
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
import com.example.backend.database.DatabaseWorkerClient.MaterialFields;
import com.example.backend.database.DatabaseWorkerClient.MaterialFile;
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

    private static Authentication user(String id, String role) {
        return new UsernamePasswordAuthenticationToken(id, "", List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }

    @Test
    void studentCourseListIsFilteredByVisibility() {
        List<Map<String, Object>> courses = List.of(Map.of("id", "course-1"));
        when(databaseWorkerClient.listVisibleCourses("student-1")).thenReturn(courses);

        ResponseEntity<?> response = controller.getUserCourses(user("student-1", "USER"));

        assertEquals(courses, response.getBody());
        verify(databaseWorkerClient, never()).listCourses(any(), anyBoolean());
    }

    @Test
    void adminSeesEveryCourseOnStudentPages() {
        when(databaseWorkerClient.listCourses(null, true)).thenReturn(List.of());

        controller.getUserCourses(user("admin-1", "ADMIN"));

        verify(databaseWorkerClient).listCourses(null, true);
        verify(databaseWorkerClient, never()).listVisibleCourses(anyString());
    }

    @Test
    void studentLessonOnlyContainsVisibleMaterials() {
        when(databaseWorkerClient.getVisibleLesson("course-1", "lesson-1", "student-1"))
                .thenReturn(Map.of("id", "lesson-1"));
        when(databaseWorkerClient.listVisibleLessonMaterials("course-1", "lesson-1", "student-1"))
                .thenReturn(List.of(Map.of("id", "material-1")));

        ResponseEntity<?> response = controller.getUserLesson("course-1", "lesson-1", user("student-1", "USER"));

        assertEquals(List.of(Map.of("id", "material-1")), ((Map<?, ?>) response.getBody()).get("materials"));
        verify(databaseWorkerClient, never()).listLessonMaterials(any(), any(), any(), anyBoolean());
    }

    @Test
    void createsYouTubeMaterialWithoutUploadingAFile() throws Exception {
        when(databaseWorkerClient.createLessonMaterial(
                eq("course-1"), eq("lesson-1"), eq("teacher-1"), eq(false), eq("teacher-1"), any(), any()))
                .thenReturn(Map.of("id", "material-1"));

        ResponseEntity<?> response = controller.createLessonMaterial(
                "course-1", "lesson-1", "Video bài 1", null, null, null,
                "YOUTUBE", "https://youtu.be/dQw4w9WgXcQ", "CLASS", List.of("class-1", "class-1"),
                user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        verify(databaseWorkerClient).createLessonMaterial(
                "course-1", "lesson-1", "teacher-1", false, "teacher-1",
                new MaterialFields(null, "Video bài 1", null, "CLASS", List.of("class-1")),
                new MaterialFile("YOUTUBE", "VIDEO", "https://www.youtube.com/watch?v=dQw4w9WgXcQ", null, 0));
        verifyNoInteractions(materialStorage);
    }

    @Test
    void driveDocumentKeepsItsSkill() throws Exception {
        when(databaseWorkerClient.createLessonMaterial(any(), any(), any(), anyBoolean(), any(), any(), any()))
                .thenReturn(Map.of("id", "material-1"));

        controller.createLessonMaterial(
                "course-1", "lesson-1", "Bài đọc", null, "READING", null,
                "DRIVE", "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit", null, null,
                user("teacher-1", "TEACHER"));

        verify(databaseWorkerClient).createLessonMaterial(
                "course-1", "lesson-1", "teacher-1", false, "teacher-1",
                new MaterialFields("READING", "Bài đọc", null, "PUBLIC", List.of()),
                new MaterialFile("DRIVE", "DOCUMENT", "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit", null, 0));
    }

    @Test
    void rejectsInvalidLinksAndPrivateMaterialsWithoutClasses() throws Exception {
        ResponseEntity<?> badLink = controller.createLessonMaterial(
                "course-1", "lesson-1", "Video", null, null, null,
                "YOUTUBE", "https://example.com/video", null, null, user("teacher-1", "TEACHER"));
        ResponseEntity<?> noClasses = controller.createLessonMaterial(
                "course-1", "lesson-1", "Video", null, null, null,
                "YOUTUBE", "https://youtu.be/dQw4w9WgXcQ", "CLASS", List.of(), user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.BAD_REQUEST, badLink.getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, noClasses.getStatusCode());
        verifyNoInteractions(materialStorage);
    }

    @Test
    void publicCourseCanOptionallyBeLinkedToClasses() {
        when(databaseWorkerClient.createCourse(any(), anyBoolean(), any(), any(), any(), any()))
                .thenReturn(Map.of("success", true));
        when(databaseWorkerClient.updateCourse(any(), any(), anyBoolean(), any(), any(), any(), any()))
                .thenReturn(Map.of("success", true));

        ResponseEntity<?> created = controller.createCourse(
                new CourseController.CourseRequest("HSK 1", null, "PUBLIC", List.of("class-1", "class-1", "class-2")),
                user("teacher-1", "TEACHER"));
        ResponseEntity<?> withoutClasses = controller.createCourse(
                new CourseController.CourseRequest("HSK 2", null, "PUBLIC", null),
                user("teacher-1", "TEACHER"));
        ResponseEntity<?> updated = controller.updateCourse("course-1",
                new CourseController.CourseRequest("HSK 1", null, "PUBLIC", List.of("class-3")),
                user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.CREATED, created.getStatusCode());
        assertEquals(HttpStatus.CREATED, withoutClasses.getStatusCode());
        assertEquals(HttpStatus.OK, updated.getStatusCode());
        verify(databaseWorkerClient).createCourse("teacher-1", false, "HSK 1", null, "PUBLIC", List.of("class-1", "class-2"));
        verify(databaseWorkerClient).createCourse("teacher-1", false, "HSK 2", null, "PUBLIC", List.of());
        verify(databaseWorkerClient).updateCourse("course-1", "teacher-1", false, "HSK 1", null, "PUBLIC", List.of("class-3"));
    }

    @Test
    void rejectsPrivateCourseWithoutClassesAndInvalidClassIds() {
        ResponseEntity<?> privateWithoutClasses = controller.createCourse(
                new CourseController.CourseRequest("HSK 1", null, "CLASS", List.of()),
                user("teacher-1", "TEACHER"));
        ResponseEntity<?> publicWithBadId = controller.createCourse(
                new CourseController.CourseRequest("HSK 1", null, "PUBLIC", java.util.Arrays.asList("class-1", " ")),
                user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.BAD_REQUEST, privateWithoutClasses.getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, publicWithBadId.getStatusCode());
        verify(databaseWorkerClient, never()).createCourse(any(), anyBoolean(), any(), any(), any(), any());
    }
}
