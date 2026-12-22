package com.example.backend.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.InsufficientAuthenticationException;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;

class SecurityConfigCorsTest {

    @Test
    void corsAllowsConfiguredOriginsWithCredentials() {
        SecurityConfig config = new SecurityConfig();
        CorsConfigurationSource source = config.corsConfigurationSource(
                "https://hanmate-frontend.example, http://localhost:5174");

        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v1/auth/login");
        request.addHeader("Origin", "https://hanmate-frontend.example");

        CorsConfiguration cors = source.getCorsConfiguration(request);
        assertNotNull(cors);
        assertEquals(List.of("https://hanmate-frontend.example", "http://localhost:5174"),
                cors.getAllowedOrigins());
        assertTrue(Boolean.TRUE.equals(cors.getAllowCredentials()));
        assertTrue(cors.getAllowedHeaders().contains("X-Requested-With"));
    }

    @Test
    void corsRejectsUnlistedOrigins() {
        SecurityConfig config = new SecurityConfig();
        CorsConfigurationSource source = config.corsConfigurationSource("https://good.example");

        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v1/auth/login");
        request.addHeader("Origin", "https://evil.example");

        CorsConfiguration cors = source.getCorsConfiguration(request);
        // checkOrigin returns null for unlisted origins.
        assertTrue(cors.checkOrigin("https://evil.example") == null);
    }

    @Test
    void unauthenticatedRequestsGet401JsonSoTheFrontendRefreshesTheToken() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        SecurityConfig.unauthenticatedEntryPoint().commence(
                new MockHttpServletRequest("GET", "/api/user/courses"),
                response,
                new InsufficientAuthenticationException("expired"));

        assertEquals(401, response.getStatus());
        assertTrue(response.getContentType().startsWith("application/json"));
        assertTrue(response.getContentAsString().contains("\"code\":\"UNAUTHENTICATED\""));
    }
}
