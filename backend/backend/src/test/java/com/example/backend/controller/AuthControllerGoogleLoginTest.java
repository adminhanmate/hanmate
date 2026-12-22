package com.example.backend.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.client.HttpClientErrorException;

import com.example.backend.database.DatabaseWorkerClient;
import com.example.backend.security.GoogleTokenVerifier;
import com.example.backend.security.JwtService;

@ExtendWith(MockitoExtension.class)
class AuthControllerGoogleLoginTest {

    private static final GoogleTokenVerifier.GoogleIdentity IDENTITY =
            new GoogleTokenVerifier.GoogleIdentity("google-subject", "person@example.com", "Person");

    @Mock
    private JwtService jwtService;
    @Mock
    private GoogleTokenVerifier googleTokenVerifier;
    @Mock
    private DatabaseWorkerClient databaseWorkerClient;
    @Mock
    private ObjectProvider<JavaMailSender> mailSenderProvider;
    @Mock
    private JavaMailSender mailSender;

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder();
    private AuthController controller;

    @BeforeEach
    void setUp() throws Exception {
        controller = new AuthController(
                jwtService,
                googleTokenVerifier,
                databaseWorkerClient,
                passwordEncoder,
                "http://localhost:5174",
                false,
                "Lax",
                mailSenderProvider,
                "noreply@example.com",
                "test-pepper-with-at-least-thirty-two-characters");
    }

    @Test
    void newGoogleAccountReceivesPasswordAndCanUseBothProviders() throws Exception {
        stubGoogleIdentity();
        stubMailSender();
        stubSuccessfulSession();
        AtomicReference<String> savedPasswordHash = new AtomicReference<>();
        when(databaseWorkerClient.findUserByEmail(IDENTITY.email())).thenReturn(null);
        doAnswer(invocation -> {
            Map<String, ?> submitted = invocation.getArgument(0);
            savedPasswordHash.set((String) submitted.get("password_hash"));

            Map<String, Object> created = new HashMap<>();
            created.put("id", submitted.get("id"));
            created.put("email", submitted.get("email"));
            created.put("google_id", submitted.get("google_id"));
            created.put("full_name", submitted.get("full_name"));
            created.put("email_verified", true);
            created.put("status", "ACTIVE");
            created.put("roles", List.of("STUDENT"));
            return Map.of("user", created);
        }).when(databaseWorkerClient).createUser(anyMap());

        ResponseEntity<?> response = controller.googleLogin(
                new AuthController.GoogleLoginRequest("id-token"), trustedRequest());

        assertEquals(HttpStatus.OK, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        Map<?, ?> user = (Map<?, ?>) body.get("user");
        assertEquals("BOTH", user.get("authProvider"));
        assertTrue(Boolean.TRUE.equals(user.get("passwordChangeRequired")));
        assertTrue(response.getHeaders().get(HttpHeaders.SET_COOKIE).stream()
                .anyMatch(cookie -> cookie.startsWith("hanmate_device_id=")));

        ArgumentCaptor<SimpleMailMessage> messageCaptor = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mailSender).send(messageCaptor.capture());
        String mailText = messageCaptor.getValue().getText();
        String password = mailText.lines()
                .filter(line -> line.startsWith("Mật khẩu tạm thời: "))
                .map(line -> line.substring("Mật khẩu tạm thời: ".length()))
                .findFirst()
                .orElseThrow();
        assertTrue(password.matches("[A-Za-z0-9]{24}"));
        assertNotNull(savedPasswordHash.get());
        assertTrue(passwordEncoder.matches(password, savedPasswordHash.get()));
        assertFalse(mailText.isBlank());
    }

    @Test
    void googleLoginReactivatesDeletedAccountWithoutCreatingADuplicate() throws Exception {
        stubGoogleIdentity();
        stubSuccessfulSession();
        Map<String, Object> deletedUser = new HashMap<>();
        deletedUser.put("id", "existing-user");
        deletedUser.put("email", IDENTITY.email());
        deletedUser.put("full_name", IDENTITY.fullName());
        deletedUser.put("password_hash", passwordEncoder.encode("ExistingPassword123"));
        deletedUser.put("google_id", IDENTITY.subject());
        deletedUser.put("email_verified", true);
        deletedUser.put("status", "LOCKED");
        deletedUser.put("deleted_at", "2026-01-01 00:00:00");
        deletedUser.put("roles", List.of("STUDENT"));
        Map<String, Object> restoredUser = new HashMap<>(deletedUser);
        restoredUser.put("status", "ACTIVE");
        restoredUser.put("deleted_at", null);
        when(databaseWorkerClient.findUserByEmail(IDENTITY.email()))
                .thenReturn(deletedUser, restoredUser);

        ResponseEntity<?> response = controller.googleLogin(
                new AuthController.GoogleLoginRequest("id-token"), trustedRequest());

        assertEquals(HttpStatus.OK, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        Map<?, ?> user = (Map<?, ?>) body.get("user");
        assertEquals("existing-user", user.get("id"));
        verify(databaseWorkerClient).reactivateGoogleAccount("existing-user", IDENTITY.subject());
        verify(databaseWorkerClient, never()).createUser(anyMap());
    }

    @Test
    void registrationOtpCanBeRequestedForDeletedAccountToRestoreIt() {
        stubMailSender();
        Map<String, Object> deletedUser = new HashMap<>();
        deletedUser.put("id", "deleted-student");
        deletedUser.put("status", "LOCKED");
        deletedUser.put("deleted_at", "2026-01-01 00:00:00");
        when(databaseWorkerClient.findUserByEmail("returning-student@example.org"))
                .thenReturn(deletedUser);

        ResponseEntity<?> response = controller.requestRegistrationOtp(
                new AuthController.RegisterOtpRequest(
                        "Returning Student", "returning-student@example.org", "Password123"),
                trustedRequest());

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(databaseWorkerClient).requestOtp(anyMap());
        verify(mailSender).send(any(SimpleMailMessage.class));
    }

    @Test
    void registrationOtpConflictIsReturnedAsConflict() {
        doThrow(new HttpClientErrorException(HttpStatus.CONFLICT))
                .when(databaseWorkerClient).verifyOtp(anyMap());

        ResponseEntity<?> response = controller.verifyRegistrationOtp(
                new AuthController.OtpRequest("returning-student@example.org", "123456"),
                trustedRequest());

        assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
    }

    @Test
    void duplicateEmailDuringOtpRequestReturnsConflictInsteadOfServerError() {
        when(databaseWorkerClient.findUserByEmail("new-student@example.org")).thenReturn(null);
        doThrow(new HttpClientErrorException(HttpStatus.CONFLICT))
                .when(databaseWorkerClient).requestOtp(anyMap());

        ResponseEntity<?> response = controller.requestRegistrationOtp(
                new AuthController.RegisterOtpRequest("New Student", "new-student@example.org", "Password123"),
                trustedRequest());

        assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        assertEquals("Email đã được đăng ký", body.get("message"));
        verify(databaseWorkerClient).requestOtp(anyMap());
        verify(mailSender, never()).send(any(SimpleMailMessage.class));
    }

    @Test
    void verifiedGoogleLoginLinksAnExistingPasswordAccountWithoutReplacingItsPassword() throws Exception {
        stubGoogleIdentity();
        stubSuccessfulSession();
        Map<String, Object> existingUser = new HashMap<>();
        existingUser.put("id", "existing-user");
        existingUser.put("email", IDENTITY.email());
        existingUser.put("full_name", IDENTITY.fullName());
        existingUser.put("password_hash", passwordEncoder.encode("ExistingPassword123"));
        existingUser.put("google_id", null);
        existingUser.put("email_verified", true);
        existingUser.put("status", "ACTIVE");
        existingUser.put("roles", List.of("STUDENT"));
        when(databaseWorkerClient.findUserByEmail(IDENTITY.email())).thenReturn(existingUser);

        ResponseEntity<?> response = controller.googleLogin(
                new AuthController.GoogleLoginRequest("id-token"), trustedRequest());

        assertEquals(HttpStatus.OK, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        Map<?, ?> user = (Map<?, ?>) body.get("user");
        assertEquals("BOTH", user.get("authProvider"));
        verify(databaseWorkerClient).linkGoogleId("existing-user", IDENTITY.subject());
        verify(databaseWorkerClient, never()).updatePasswordHash(anyString(), anyString());
        verify(databaseWorkerClient, never()).clearPasswordHash(anyString());
        verify(mailSender, never()).send(any(SimpleMailMessage.class));
    }

    @Test
    void legacyGoogleAccountReceivesATemporaryPasswordOnGoogleLogin() throws Exception {
        stubGoogleIdentity();
        stubMailSender();
        stubSuccessfulSession();
        Map<String, Object> existingUser = new HashMap<>();
        existingUser.put("id", "existing-google-user");
        existingUser.put("email", IDENTITY.email());
        existingUser.put("full_name", IDENTITY.fullName());
        existingUser.put("password_hash", null);
        existingUser.put("google_id", IDENTITY.subject());
        existingUser.put("email_verified", true);
        existingUser.put("status", "ACTIVE");
        existingUser.put("roles", List.of("STUDENT"));
        when(databaseWorkerClient.findUserByEmail(IDENTITY.email())).thenReturn(existingUser);

        ResponseEntity<?> response = controller.googleLogin(
                new AuthController.GoogleLoginRequest("id-token"), trustedRequest());

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(databaseWorkerClient).setTemporaryPasswordHash(eq("existing-google-user"), anyString());
        verify(mailSender).send(any(SimpleMailMessage.class));
    }

    @Test
    void firstPasswordLoginWithTemporaryPasswordRequiresPasswordSetup() {
        String temporaryPassword = "TemporaryPassword123";
        Map<String, Object> user = new HashMap<>();
        user.put("id", "temporary-user");
        user.put("email", IDENTITY.email());
        user.put("full_name", IDENTITY.fullName());
        user.put("password_hash", passwordEncoder.encode(temporaryPassword));
        user.put("google_id", IDENTITY.subject());
        user.put("password_change_required", 1);
        user.put("email_verified", true);
        user.put("status", "ACTIVE");
        user.put("roles", List.of("STUDENT"));
        when(databaseWorkerClient.findUserByEmail(IDENTITY.email())).thenReturn(user);

        Instant beforeLogin = Instant.now();
        ResponseEntity<?> response = controller.login(
                new AuthController.LoginRequest(IDENTITY.email(), temporaryPassword), trustedRequest());
        Instant afterLogin = Instant.now();

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        assertEquals("PASSWORD_CHANGE_REQUIRED", body.get("code"));
        assertNotNull(body.get("resetToken"));
        ArgumentCaptor<String> expiresAtCaptor = ArgumentCaptor.forClass(String.class);
        verify(databaseWorkerClient).createPasswordSetupToken(
                eq("temporary-user"), anyString(), expiresAtCaptor.capture());
        Instant expiresAt = Instant.parse(expiresAtCaptor.getValue());
        assertFalse(expiresAt.isBefore(beforeLogin.plus(Duration.ofMinutes(30))));
        assertFalse(expiresAt.isAfter(afterLogin.plus(Duration.ofMinutes(30))));
        verify(databaseWorkerClient, never()).createSession(
                anyString(), anyString(), anyString(), anyString(),
                anyString(), anyString(), anyString());
    }

    @Test
    void failedPasswordEmailClearsTheHashSoGoogleLoginCanRetryDelivery() throws Exception {
        stubGoogleIdentity();
        stubMailSender();
        when(databaseWorkerClient.findUserByEmail(IDENTITY.email())).thenReturn(null);
        when(databaseWorkerClient.createUser(anyMap())).thenAnswer(invocation -> {
            Map<String, ?> submitted = invocation.getArgument(0);
            Map<String, Object> created = new HashMap<>();
            created.put("id", submitted.get("id"));
            created.put("email", submitted.get("email"));
            created.put("google_id", submitted.get("google_id"));
            created.put("full_name", submitted.get("full_name"));
            created.put("email_verified", true);
            created.put("status", "ACTIVE");
            created.put("roles", List.of("STUDENT"));
            return Map.of("user", created);
        });
        doThrow(new MailSendException("SMTP unavailable"))
                .when(mailSender).send(any(SimpleMailMessage.class));

        ResponseEntity<?> response = controller.googleLogin(
                new AuthController.GoogleLoginRequest("id-token"), trustedRequest());

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, response.getStatusCode());
        verify(databaseWorkerClient).clearPasswordHash(anyString());
    }

    private void stubGoogleIdentity() throws Exception {
        when(googleTokenVerifier.verify("id-token")).thenReturn(IDENTITY);
    }

    private void stubMailSender() {
        when(mailSenderProvider.getIfAvailable()).thenReturn(mailSender);
    }

    private void stubSuccessfulSession() throws Exception {
        when(databaseWorkerClient.createSession(
                anyString(), anyString(), anyString(), anyString(),
                anyString(), anyString(), anyString()))
                .thenReturn(Map.of("sessionId", "session-id"));
        when(jwtService.generateToken(anyString(), anyString(), anyList(), anyString()))
                .thenReturn("access-token");
    }

    private static MockHttpServletRequest trustedRequest() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Origin", "http://localhost:5174");
        request.addHeader("X-Requested-With", "HanMate");
        request.addHeader("User-Agent", "test");
        return request;
    }
}
