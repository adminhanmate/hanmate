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
}
