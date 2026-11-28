package com.example.backend.security;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.time.Instant;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;

@Service
public class GoogleTokenVerifier {

    private final String clientId;
    private final GoogleIdTokenVerifier verifier;

    public GoogleTokenVerifier(@Value("${security.google.client-id:}") String clientId) {
        this.clientId = clientId == null ? "" : clientId.trim();
        this.verifier = new GoogleIdTokenVerifier.Builder(
                new NetHttpTransport(), GsonFactory.getDefaultInstance())
                .setAudience(List.of(this.clientId.isEmpty() ? "missing-client-id" : this.clientId))
                .build();
    }

    public GoogleIdentity verify(String credential) throws GeneralSecurityException, IOException {
        GoogleIdToken token = verifyToken(credential);
        return token == null ? null : identityFrom(token);
    }

    public GoogleIdentity verifyRecentCredential(String credential)
            throws GeneralSecurityException, IOException {
        GoogleIdToken token = verifyToken(credential);
        if (token == null) return null;

        Long issuedAt = token.getPayload().getIssuedAtTimeSeconds();
        long now = Instant.now().getEpochSecond();
        if (issuedAt == null || issuedAt > now || now - issuedAt > 300) return null;
        return identityFrom(token);
    }

    private GoogleIdToken verifyToken(String credential) throws GeneralSecurityException, IOException {
        if (clientId.isBlank() || credential == null || credential.isBlank() || credential.length() > 10_000) {
            return null;
        }
        return verifier.verify(credential);
    }

    private static GoogleIdentity identityFrom(GoogleIdToken token) {
        GoogleIdToken.Payload payload = token.getPayload();
        String subject = payload.getSubject();
        String email = payload.getEmail();
        Boolean emailVerified = payload.getEmailVerified();
        Object nameValue = payload.get("name");
        Object pictureValue = payload.get("picture");

        if (subject == null || subject.isBlank() || subject.length() > 255
                || email == null || email.isBlank() || email.length() > 254
                || !Boolean.TRUE.equals(emailVerified)) {
            return null;
        }

        String name = nameValue instanceof String value ? value.trim() : "";
        if (name.isBlank()) name = email.substring(0, email.indexOf('@'));
        if (name.length() > 150) name = name.substring(0, 150);

        String picture = pictureValue instanceof String value && isGooglePicture(value) ? value : null;
        return new GoogleIdentity(subject, email.trim().toLowerCase(java.util.Locale.ROOT), name, picture);
    }

    private static boolean isGooglePicture(String value) {
        try {
            java.net.URI uri = java.net.URI.create(value);
            String host = uri.getHost();
            return "https".equalsIgnoreCase(uri.getScheme()) && host != null
                    && (host.equalsIgnoreCase("googleusercontent.com")
                    || host.toLowerCase(java.util.Locale.ROOT).endsWith(".googleusercontent.com"))
                    && value.length() <= 2048;
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    public record GoogleIdentity(String subject, String email, String fullName, String picture) {
        public GoogleIdentity(String subject, String email, String fullName) {
            this(subject, email, fullName, null);
        }
    }
}
