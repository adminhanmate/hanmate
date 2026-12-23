package com.example.backend.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import com.example.backend.database.DatabaseWorkerClient;
import com.example.backend.security.GoogleTokenVerifier;
import com.example.backend.security.JwtService;

@ExtendWith(MockitoExtension.class)
class AuthControllerSessionHeartbeatTest {

    @Mock
    private JwtService jwtService;
    @Mock
    private GoogleTokenVerifier googleTokenVerifier;
    @Mock
    private DatabaseWorkerClient databaseWorkerClient;
    @Mock
    private ObjectProvider<JavaMailSender> mailSenderProvider;
    @Mock
    private Authentication authentication;

    private AuthController controller;

    @BeforeEach
    void setUp() {
        controller = new AuthController(
                jwtService,
                googleTokenVerifier,
                databaseWorkerClient,
                new BCryptPasswordEncoder(),
                "http://localhost:5174",
                false,
                "Lax",
                mailSenderProvider,
                "noreply@example.com",
                "test-pepper-with-at-least-thirty-two-characters");
    }

    @Test
    void recordsActivityForTheAuthenticatedSession() {
        MockHttpServletRequest request = trustedRequest();
        request.setAttribute("hanmate.sessionId", "current-session");
        when(authentication.getName()).thenReturn("user-id");
        when(databaseWorkerClient.recordSessionActivity("user-id", "current-session")).thenReturn(true);

        ResponseEntity<?> response = controller.heartbeat(authentication, request);

        assertEquals(HttpStatus.NO_CONTENT, response.getStatusCode());
        verify(databaseWorkerClient).recordSessionActivity("user-id", "current-session");
    }

    @Test
    void rejectsHeartbeatForAnInactiveSession() {
        MockHttpServletRequest request = trustedRequest();
        request.setAttribute("hanmate.sessionId", "inactive-session");
        when(authentication.getName()).thenReturn("user-id");
        when(databaseWorkerClient.recordSessionActivity("user-id", "inactive-session")).thenReturn(false);

        ResponseEntity<?> response = controller.heartbeat(authentication, request);

        assertEquals(HttpStatus.UNAUTHORIZED, response.getStatusCode());
    }

    @Test
    void revokesOtherSessionsButKeepsTheCurrentSession() {
        MockHttpServletRequest request = trustedRequest();
        request.setAttribute("hanmate.sessionId", "current-session");
        when(authentication.getName()).thenReturn("user-id");

        ResponseEntity<?> response = controller.revokeOtherSessions(authentication, request);

        assertEquals(HttpStatus.NO_CONTENT, response.getStatusCode());
        verify(databaseWorkerClient).revokeOtherSessions("user-id", "current-session");
    }

    @Test
    void rejectsRevokingOtherSessionsWithoutACurrentSession() {
        ResponseEntity<?> response = controller.revokeOtherSessions(authentication, trustedRequest());

        assertEquals(HttpStatus.UNAUTHORIZED, response.getStatusCode());
    }

    @Test
    void initializesTheDeviceCookieBeforeAUserLogsIn() {
        ResponseEntity<?> response = controller.refresh(trustedRequest());

        assertEquals(HttpStatus.UNAUTHORIZED, response.getStatusCode());
        assertTrue(response.getHeaders().get(HttpHeaders.SET_COOKIE).stream()
                .anyMatch(cookie -> cookie.startsWith("hanmate_device_id=")));
    }

    @Test
    void listsSessionsForSameOriginGetWithoutOriginHeader() {
        // Trình duyệt không gửi Origin với GET cùng origin: dùng Referer thay thế.
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/auth/sessions");
        request.addHeader("Referer", "http://localhost:5174/security?section=devices");
        request.addHeader("X-Requested-With", "HanMate");
        request.setAttribute("hanmate.sessionId", "current-session");
        when(authentication.getName()).thenReturn("user-id");

        ResponseEntity<?> response = controller.sessions(authentication, request);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(databaseWorkerClient).listSessions("user-id", "current-session");
    }

    @Test
    void rejectsSessionListFromAnUnlistedReferer() {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/auth/sessions");
        request.addHeader("Referer", "https://evil.example/security");
        request.addHeader("X-Requested-With", "HanMate");

        ResponseEntity<?> response = controller.sessions(authentication, request);

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
    }

    @Test
    void writeRequestsStillRequireTheOriginHeader() {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v1/auth/sessions/revoke-others");
        request.addHeader("Referer", "http://localhost:5174/security");
        request.addHeader("X-Requested-With", "HanMate");
        request.setAttribute("hanmate.sessionId", "current-session");

        ResponseEntity<?> response = controller.revokeOtherSessions(authentication, request);

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
    }

    private MockHttpServletRequest trustedRequest() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Origin", "http://localhost:5174");
        request.addHeader("X-Requested-With", "HanMate");
        return request;
    }
}
