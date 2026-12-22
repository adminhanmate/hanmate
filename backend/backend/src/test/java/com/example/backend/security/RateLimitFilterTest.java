package com.example.backend.security;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import jakarta.servlet.FilterChain;

class RateLimitFilterTest {

    private static MockHttpServletRequest loginRequest(String email) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v1/auth/login");
        request.setRemoteAddr("203.0.113.10");
        request.setContentType(MediaType.APPLICATION_JSON_VALUE);
        byte[] body = ("{\"email\":\"" + email + "\",\"password\":\"secret123\"}")
                .getBytes(StandardCharsets.UTF_8);
        request.setContent(body);
        return request;
    }

    @Test
    void blocksSixthLoginForSameIpAndEmailWithinWindow() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(true);
        AtomicInteger downstream = new AtomicInteger();
        FilterChain chain = (req, res) -> downstream.incrementAndGet();

        for (int attempt = 1; attempt <= 5; attempt++) {
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(loginRequest("a@example.com"), response, chain);
            assertEquals(200, response.getStatus(), "attempt " + attempt + " should pass");
        }

        MockHttpServletResponse blocked = new MockHttpServletResponse();
        filter.doFilter(loginRequest("a@example.com"), blocked, chain);
        assertEquals(429, blocked.getStatus());
        assertEquals("RATE_LIMITED", extractCode(blocked));
        assertEquals("UTF-8", blocked.getCharacterEncoding());
        org.junit.jupiter.api.Assertions.assertTrue(
                blocked.getContentAsString().contains("Quá nhiều yêu cầu"));
        assertEquals(5, downstream.get());
    }

    @Test
    void differentEmailFromSameIpIsNotBlockedByEmailBucket() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(true);
        FilterChain chain = (req, res) -> {};

        for (int attempt = 0; attempt < 5; attempt++) {
            filter.doFilter(loginRequest("a@example.com"), new MockHttpServletResponse(), chain);
        }
        MockHttpServletResponse other = new MockHttpServletResponse();
        filter.doFilter(loginRequest("b@example.com"), other, chain);
        assertEquals(200, other.getStatus());
    }

    @Test
    void sharedNetworkCanSignInManyUsersWithGoogleBeforeBeingLimited() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(true);
        FilterChain chain = (req, res) -> {};

        for (int attempt = 1; attempt <= 40; attempt++) {
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(postFromSharedIp("/api/v1/auth/google"), response, chain);
            assertEquals(200, response.getStatus(), "google login " + attempt + " should pass");
        }
        MockHttpServletResponse blocked = new MockHttpServletResponse();
        filter.doFilter(postFromSharedIp("/api/v1/auth/google"), blocked, chain);
        assertEquals(429, blocked.getStatus());
        org.junit.jupiter.api.Assertions.assertNotNull(blocked.getHeader("Retry-After"));
    }

    @Test
    void refreshAllowsManyOpenTabsOnOneNetwork() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(true);
        FilterChain chain = (req, res) -> {};

        for (int attempt = 1; attempt <= 120; attempt++) {
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(postFromSharedIp("/api/v1/auth/refresh"), response, chain);
            assertEquals(200, response.getStatus(), "refresh " + attempt + " should pass");
        }
        MockHttpServletResponse blocked = new MockHttpServletResponse();
        filter.doFilter(postFromSharedIp("/api/v1/auth/refresh"), blocked, chain);
        assertEquals(429, blocked.getStatus());
    }

    private static MockHttpServletRequest postFromSharedIp(String path) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", path);
        request.setRemoteAddr("198.51.100.7");
        return request;
    }

    @Test
    void nonAuthPathsAreNotFiltered() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(true);
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/auth/me");
        request.setRemoteAddr("203.0.113.10");
        MockHttpServletResponse response = new MockHttpServletResponse();
        AtomicInteger downstream = new AtomicInteger();
        filter.doFilter(request, response, (req, res) -> downstream.incrementAndGet());
        assertEquals(1, downstream.get());
        assertEquals(200, response.getStatus());
    }

    private static String extractCode(MockHttpServletResponse response)
            throws java.io.UnsupportedEncodingException {
        String body = response.getContentAsString();
        int start = body.indexOf("\"code\":\"") + "\"code\":\"".length();
        int end = body.indexOf('"', start);
        return body.substring(start, end);
    }
}
