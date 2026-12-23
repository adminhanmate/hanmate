package com.example.backend.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.client.HttpClientErrorException;

import com.example.backend.database.DatabaseWorkerClient;

@ExtendWith(MockitoExtension.class)
class ClassControllerTest {

    @Mock
    private DatabaseWorkerClient databaseWorkerClient;

    @InjectMocks
    private ClassController controller;

    private static Authentication user(String id, String role) {
        return new UsernamePasswordAuthenticationToken(id, "", List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }

    @Test
    void teacherOnlyListsOwnClassesAndAdminListsAll() {
        controller.listClasses(user("teacher-1", "TEACHER"));
        controller.listClasses(user("admin-1", "ADMIN"));

        verify(databaseWorkerClient).listClasses("teacher-1", false);
        verify(databaseWorkerClient).listClasses(null, true);
    }

    @Test
    void createsClassOwnedByCaller() {
        when(databaseWorkerClient.createClass("teacher-1", "HSK 1 - Tối T3", null, true))
                .thenReturn(Map.of("id", "class-1"));

        ResponseEntity<?> response = controller.createClass(
                new ClassController.ClassRequest("  HSK 1 - Tối T3 ", "  ", true), user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
    }

    @Test
    void joinNormalisesCodeAndRejectsGarbage() {
        when(databaseWorkerClient.joinClass("student-1", "ABCD2345")).thenReturn(Map.of("status", "PENDING"));

        ResponseEntity<?> ok = controller.joinClass(new ClassController.JoinRequest("abcd-2345"), user("student-1", "USER"));
        ResponseEntity<?> bad = controller.joinClass(new ClassController.JoinRequest("<script>"), user("student-1", "USER"));

        assertEquals(HttpStatus.OK, ok.getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, bad.getStatusCode());
    }

    @Test
    void unknownCodeGivesFriendlyNotFound() {
        when(databaseWorkerClient.joinClass("student-1", "ZZZZ9999")).thenThrow(HttpClientErrorException.create(
                HttpStatus.NOT_FOUND, "Not Found", HttpHeaders.EMPTY, new byte[0], StandardCharsets.UTF_8));

        ResponseEntity<?> response = controller.joinClass(
                new ClassController.JoinRequest("ZZZZ9999"), user("student-1", "USER"));

        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
        assertEquals("Không tìm thấy lớp với mã này", ((Map<?, ?>) response.getBody()).get("message"));
    }

    @Test
    void rejectsInvalidClassData() {
        ResponseEntity<?> response = controller.createClass(
                new ClassController.ClassRequest(" ", null, false), user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        verifyNoInteractions(databaseWorkerClient);
    }

    @Test
    void blockedStudentCannotRejoinWithTheCode() {
        when(databaseWorkerClient.joinClass("student-1", "ABCD2345")).thenThrow(HttpClientErrorException.create(
                HttpStatus.FORBIDDEN, "Forbidden", HttpHeaders.EMPTY, new byte[0], StandardCharsets.UTF_8));

        ResponseEntity<?> response = controller.joinClass(
                new ClassController.JoinRequest("ABCD2345"), user("student-1", "USER"));

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        assertEquals("CLASS_BLOCKED", ((Map<?, ?>) response.getBody()).get("code"));
    }

    @Test
    void teacherBlocksAndUnblocksWithinOwnScope() {
        controller.blockMember("class-1", "student-1", user("teacher-1", "TEACHER"));
        controller.unblockMember("class-1", "student-1", user("teacher-1", "TEACHER"));
        controller.blockMember("class-1", "student-1", user("admin-1", "ADMIN"));

        verify(databaseWorkerClient).blockClassMember("class-1", "student-1", "teacher-1", false, "teacher-1");
        verify(databaseWorkerClient).unblockClassMember("class-1", "student-1", "teacher-1", false);
        verify(databaseWorkerClient).blockClassMember("class-1", "student-1", null, true, "admin-1");
    }

    @Test
    void examLockNeedsAnExplicitStateAndIsScopedToTheClass() {
        ResponseEntity<?> missing = controller.setExamLock(
                "class-1", "student-1", new ClassController.ExamLockRequest(null), user("teacher-1", "TEACHER"));
        assertEquals(HttpStatus.BAD_REQUEST, missing.getStatusCode());
        verifyNoInteractions(databaseWorkerClient);

        ResponseEntity<?> locked = controller.setExamLock(
                "class-1", "student-1", new ClassController.ExamLockRequest(true), user("teacher-1", "TEACHER"));

        assertEquals(HttpStatus.OK, locked.getStatusCode());
        verify(databaseWorkerClient).setClassExamLock("class-1", "student-1", "teacher-1", false, "teacher-1", true);
    }
}
