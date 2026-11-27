package com.example.backend.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.example.backend.database.DatabaseWorkerClient;
import com.example.backend.security.GoogleTokenVerifier;
import com.example.backend.security.GoogleTokenVerifier.GoogleIdentity;

@ExtendWith(MockitoExtension.class)
class ProfileControllerDeleteAccountTest {

    @Mock
    private DatabaseWorkerClient databaseWorkerClient;
    @Mock
    private PasswordEncoder passwordEncoder;
    @Mock
    private GoogleTokenVerifier googleTokenVerifier;
    @Mock
    private Authentication authentication;

    private ProfileController controller;

    @BeforeEach
    void setUp() {
        controller = new ProfileController(databaseWorkerClient, passwordEncoder, googleTokenVerifier);
        when(authentication.getName()).thenReturn("google-user");
    }

    @Test
    void deletesGoogleAccountAfterRecentCredentialMatchesLinkedIdentity() throws Exception {
        when(databaseWorkerClient.getPasswordHash("google-user")).thenReturn(null);
        when(databaseWorkerClient.getGoogleId("google-user")).thenReturn("google-subject");
        when(googleTokenVerifier.verifyRecentCredential("fresh-id-token"))
                .thenReturn(new GoogleIdentity("google-subject", "person@example.com", "Person"));

        ResponseEntity<?> response = controller.deleteAccount(
                new ProfileController.DeleteAccountRequest(null, "fresh-id-token"), authentication);

        assertEquals(HttpStatus.NO_CONTENT, response.getStatusCode());
        verify(databaseWorkerClient).deleteAccount("google-user");
    }

    @Test
    void doesNotDeleteWhenRecentCredentialBelongsToAnotherGoogleAccount() throws Exception {
        when(databaseWorkerClient.getPasswordHash("google-user")).thenReturn(null);
        when(databaseWorkerClient.getGoogleId("google-user")).thenReturn("google-subject");
        when(googleTokenVerifier.verifyRecentCredential("other-id-token"))
                .thenReturn(new GoogleIdentity("different-subject", "other@example.com", "Other"));

        ResponseEntity<?> response = controller.deleteAccount(
                new ProfileController.DeleteAccountRequest(null, "other-id-token"), authentication);

        assertEquals(HttpStatus.UNAUTHORIZED, response.getStatusCode());
        verify(databaseWorkerClient, never()).deleteAccount("google-user");
    }

    @Test
    void localAccountCanStillBeDeletedWithItsCurrentPassword() {
        when(databaseWorkerClient.getPasswordHash("google-user")).thenReturn("password-hash");
        when(passwordEncoder.matches("current-password", "password-hash")).thenReturn(true);
        when(databaseWorkerClient.getGoogleId("google-user")).thenReturn(null);

        ResponseEntity<?> response = controller.deleteAccount(
                new ProfileController.DeleteAccountRequest("current-password", null), authentication);

        assertEquals(HttpStatus.NO_CONTENT, response.getStatusCode());
        verify(databaseWorkerClient).deleteAccount("google-user");
    }
}
