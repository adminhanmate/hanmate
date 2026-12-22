package com.example.backend.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;

import com.example.backend.database.DatabaseWorkerClient;

@ExtendWith(MockitoExtension.class)
class AdminUserControllerTest {
    @Mock
    private DatabaseWorkerClient databaseWorkerClient;
    @Mock
    private Authentication authentication;

    private AdminUserController controller;

    @BeforeEach
    void setUp() {
        controller = new AdminUserController(databaseWorkerClient);
    }

    @Test
    void listUsersReturnsFilteredWorkerResults() {
        List<Map<String, Object>> users = List.of(Map.of("id", "user-id"));
        when(databaseWorkerClient.listAdminUsers("TEACHER", "sample"))
                .thenReturn(users);

        ResponseEntity<?> response = controller.listUsers("TEACHER", "sample");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(users, response.getBody());
        verify(databaseWorkerClient).listAdminUsers("TEACHER", "sample");
    }

    @Test
    void rejectsUnsupportedRoleFiltersWithoutCallingWorker() {
        ResponseEntity<?> response = controller.listUsers("UNKNOWN", null);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        verifyNoInteractions(databaseWorkerClient);
    }

    @Test
    void statusChangesIncludeTheAuthenticatedActor() {
        when(authentication.getName()).thenReturn("admin-id");
        ResponseEntity<?> response = controller.updateStatus(
                "user-id", new AdminUserController.StatusRequest(false), authentication);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(databaseWorkerClient).setAdminUserStatus("user-id", "admin-id", false);
    }

    @Test
    void adminListsDevicesOfAnyAccountNotOnlyStudents() {
        when(authentication.getName()).thenReturn("admin-id");
        Map<String, Object> sessions = Map.of("success", true, "sessions", List.of());
        when(databaseWorkerClient.listSessions("teacher-id", null)).thenReturn(sessions);

        ResponseEntity<?> response = controller.listSessions(
                "teacher-id", authentication, new org.springframework.mock.web.MockHttpServletRequest());

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(sessions, response.getBody());
        verify(databaseWorkerClient).listSessions("teacher-id", null);
    }

    @Test
    void adminRevokesOneDeviceOfAnotherAccount() {
        when(authentication.getName()).thenReturn("admin-id");
        org.springframework.mock.web.MockHttpServletRequest request =
                new org.springframework.mock.web.MockHttpServletRequest();
        request.setAttribute("hanmate.sessionId", "admin-session");

        ResponseEntity<?> response = controller.revokeSession(
                "user-id", "user-session", authentication, request);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(Map.of("success", true, "current", false), response.getBody());
        verify(databaseWorkerClient).revokeSession("user-id", "user-session");
    }

    @Test
    void revokingOwnCurrentDeviceIsReportedAsCurrent() {
        when(authentication.getName()).thenReturn("admin-id");
        org.springframework.mock.web.MockHttpServletRequest request =
                new org.springframework.mock.web.MockHttpServletRequest();
        request.setAttribute("hanmate.sessionId", "admin-session");

        ResponseEntity<?> response = controller.revokeSession(
                "admin-id", "admin-session", authentication, request);

        assertEquals(Map.of("success", true, "current", true), response.getBody());
    }
}
