package com.example.backend.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Base64;
import java.util.List;

import org.junit.jupiter.api.Test;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;

class JwtServiceTest {

    private static final String SECRET = Base64.getEncoder()
            .encodeToString(new byte[32]);

    private final JwtService jwtService = new JwtService(SECRET, 900_000, "hanmate", "hanmate-api");

    @Test
    void issuedTokenCarriesIssuerAudienceAndSessionClaims() {
        String token = jwtService.generateToken("user-1", "a@example.com", List.of("STUDENT"), "session-1");

        assertTrue(jwtService.isTokenValid(token));
        assertEquals("user-1", jwtService.extractUserId(token));
        assertEquals("session-1", jwtService.extractSessionId(token));
        assertEquals(List.of("STUDENT"), jwtService.extractRoles(token));

        Claims claims = Jwts.parser()
                .verifyWith(Keys.hmacShaKeyFor(Base64.getDecoder().decode(SECRET)))
                .build()
                .parseSignedClaims(token)
                .getPayload();
        assertEquals("hanmate", claims.getIssuer());
        assertTrue(claims.getAudience().contains("hanmate-api"));
        assertTrue(claims.getId() != null && !claims.getId().isBlank());
    }

    @Test
    void tokenWithForeignIssuerIsRejected() {
        String foreign = Jwts.builder()
                .issuer("someone-else")
                .audience().add("hanmate-api").and()
                .subject("user-1")
                .claim("sid", "session-1")
                .signWith(Keys.hmacShaKeyFor(Base64.getDecoder().decode(SECRET)), Jwts.SIG.HS256)
                .compact();

        assertFalse(jwtService.isTokenValid(foreign));
    }

    @Test
    void shortSecretIsRejectedAtStartup() {
        String weak = Base64.getEncoder().encodeToString(new byte[8]);
        assertThrows(IllegalStateException.class,
                () -> new JwtService(weak, 900_000, "hanmate", "hanmate-api"));
    }
}
