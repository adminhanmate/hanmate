package com.example.backend.security;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.List;
import java.util.Locale;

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
        if (clientId.isBlank() || credential == null || credential.isBlank() || credential.length() > 10_000) {
            return null;
        }

        GoogleIdToken token = verifier.verify(credential);
        if (token == null) return null;

        GoogleIdToken.Payload payload = token.getPayload();
        String subject = payload.getSubject();
        String email = payload.getEmail();
        Boolean emailVerified = payload.getEmailVerified();
        Object nameValue = payload.get("name");
        if (subject == null || subject.isBlank() || subject.length() > 255
                || email == null || email.isBlank() || email.length() > 254
                || !Boolean.TRUE.equals(emailVerified)) {
            return null;
        }

        String fullName = nameValue instanceof String value ? value.trim() : "";
        if (fullName.isBlank()) fullName = email.substring(0, email.indexOf('@'));
        if (fullName.length() > 150) fullName = fullName.substring(0, 150);
        return new GoogleIdentity(subject, email.trim().toLowerCase(Locale.ROOT), fullName);
    }

    public record GoogleIdentity(String subject, String email, String fullName) {}
}
