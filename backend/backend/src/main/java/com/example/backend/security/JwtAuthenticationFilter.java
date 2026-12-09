package com.example.backend.security;

import java.io.IOException;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;
import org.springframework.web.filter.OncePerRequestFilter;

import com.example.backend.database.DatabaseWorkerClient;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final Logger LOGGER = LoggerFactory.getLogger(JwtAuthenticationFilter.class);
    private final JwtService jwtService;
    private final DatabaseWorkerClient databaseWorkerClient;

    public JwtAuthenticationFilter(JwtService jwtService, DatabaseWorkerClient databaseWorkerClient) {
        this.jwtService = jwtService;
        this.databaseWorkerClient = databaseWorkerClient;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String authorizationHeader = request.getHeader("Authorization");

        if (authorizationHeader == null || !authorizationHeader.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        String token = authorizationHeader.substring(7);
        if (jwtService.isTokenValid(token)
                && SecurityContextHolder.getContext().getAuthentication() == null) {
            String userId = jwtService.extractUserId(token);
            String sessionId = jwtService.extractSessionId(token);
            String deviceId = DeviceCookie.read(request);
            if (userId != null && sessionId != null && deviceId != null) {
                final boolean active;
                try {
                    active = databaseWorkerClient.isSessionValid(userId, sessionId, deviceId);
                } catch (RestClientException | IllegalStateException exception) {
                    LOGGER.error("Unable to validate the authenticated session", exception);
                    response.sendError(HttpServletResponse.SC_SERVICE_UNAVAILABLE,
                            "Authentication session validation is unavailable");
                    return;
                }

                if (active) {
                    List<SimpleGrantedAuthority> authorities = jwtService.extractRoles(token).stream()
                            .map(role -> new SimpleGrantedAuthority("ROLE_" + role))
                            .toList();

                    UsernamePasswordAuthenticationToken authentication =
                            new UsernamePasswordAuthenticationToken(userId, null, authorities);
                    request.setAttribute("hanmate.sessionId", sessionId);
                    authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(authentication);
                }
            }
        }

        filterChain.doFilter(request, response);
    }
}
