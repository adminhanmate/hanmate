package com.example.backend.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.client.ResourceAccessException;

import com.example.backend.database.DatabaseWorkerClient;

import jakarta.servlet.http.Cookie;

@ExtendWith(MockitoExtension.class)
class JwtAuthenticationFilterTest {

    private static final String DEVICE_ID = "00000000-0000-4000-8000-000000000001";

    @Mock
    private JwtService jwtService;
    @Mock
    private DatabaseWorkerClient databaseWorkerClient;

    private JwtAuthenticationFilter filter;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.clearContext();
        filter = new JwtAuthenticationFilter(jwtService, databaseWorkerClient);
        when(jwtService.isTokenValid("access-token")).thenReturn(true);
        when(jwtService.extractUserId("access-token")).thenReturn("user-id");
        when(jwtService.extractSessionId("access-token")).thenReturn("session-id");
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void authenticatesOnlyWhenTheDeviceBoundSessionIsActive() throws Exception {
        when(databaseWorkerClient.isSessionValid("user-id", "session-id", DEVICE_ID)).thenReturn(true);
        when(jwtService.extractRoles("access-token")).thenReturn(List.of("STUDENT"));
        MockHttpServletRequest request = requestWithDevice();
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, (servletRequest, servletResponse) -> {});

        assertEquals("user-id", SecurityContextHolder.getContext().getAuthentication().getName());
        assertEquals("session-id", request.getAttribute("hanmate.sessionId"));
        verify(databaseWorkerClient).isSessionValid("user-id", "session-id", DEVICE_ID);
    }

    @Test
    void rejectsAccessTokensForRevokedSessions() throws Exception {
        when(databaseWorkerClient.isSessionValid("user-id", "session-id", DEVICE_ID)).thenReturn(false);
        MockHttpServletRequest request = requestWithDevice();
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, (servletRequest, servletResponse) -> {});

        assertNull(SecurityContextHolder.getContext().getAuthentication());
    }

    @Test
    void refusesTokensWithoutADeviceCookie() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer access-token");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, (servletRequest, servletResponse) -> {});

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(databaseWorkerClient, never()).isSessionValid("user-id", "session-id", DEVICE_ID);
    }

    @Test
    void failsClosedWhenTheSessionStoreIsUnavailable() throws Exception {
        when(databaseWorkerClient.isSessionValid("user-id", "session-id", DEVICE_ID))
                .thenThrow(new ResourceAccessException("Worker is unavailable"));
        MockHttpServletRequest request = requestWithDevice();
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, (servletRequest, servletResponse) -> {});

        assertEquals(503, response.getStatus());
        assertNull(SecurityContextHolder.getContext().getAuthentication());
    }

    private static MockHttpServletRequest requestWithDevice() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer access-token");
        request.setCookies(new Cookie(DeviceCookie.NAME, DEVICE_ID));
        return request;
    }
}
