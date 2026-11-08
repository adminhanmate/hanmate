package com.example.backend.database;

import java.util.Map;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class DatabaseWorkerClient {

    private static final ParameterizedTypeReference<Map<String, Object>> MAP_TYPE =
            new ParameterizedTypeReference<>() {};

    private final RestClient restClient;

    public DatabaseWorkerClient(RestClient databaseWorkerRestClient) {
        this.restClient = databaseWorkerRestClient;
    }

    public Map<String, Object> checkConnection() {
        return restClient.get().uri("/api/v1/health").retrieve().body(MAP_TYPE);
    }

    public Map<String, Object> findUserByEmail(String email) {
        Map<String, Object> response = restClient.post()
                .uri("/api/v1/users/lookup-by-email")
                .body(Map.of("email", email))
                .retrieve().body(MAP_TYPE);
        if (response == null || !Boolean.TRUE.equals(response.get("success"))) {
            throw new IllegalStateException("Database Worker returned an invalid response");
        }
        Object user = response.get("user");
        if (user == null) return null;
        if (!(user instanceof Map<?, ?> map)) {
            throw new IllegalStateException("Database Worker returned an invalid user");
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> result = (Map<String, Object>) map;
        return result;
    }

    public Map<String, Object> createSession(
            String userId, String deviceInfo, String tokenHash, String expiresAt) {
        return post("/api/v1/internal/sessions", Map.of(
                "userId", userId,
                "deviceInfo", deviceInfo == null ? "" : deviceInfo,
                "tokenHash", tokenHash,
                "expiresAt", expiresAt));
    }

    public Map<String, Object> rotateRefreshToken(
            String oldTokenHash, String newTokenHash, String expiresAt) {
        return post("/api/v1/internal/sessions/refresh", Map.of(
                "tokenHash", oldTokenHash,
                "newTokenHash", newTokenHash,
                "expiresAt", expiresAt));
    }

    public void revokeSession(String tokenHash) {
        post("/api/v1/internal/sessions/revoke", Map.of("tokenHash", tokenHash));
    }

    public void revokeAllSessions(String userId) {
        post("/api/v1/internal/sessions/revoke-all", Map.of("userId", userId));
    }

    public Map<String, Object> listSessions(String userId) {
        return restClient.get()
                .uri("/api/v1/internal/users/{userId}/sessions", userId)
                .retrieve().body(MAP_TYPE);
    }

    public void revokeSession(String userId, String sessionId) {
        restClient.post()
                .uri("/api/v1/internal/users/{userId}/sessions/{sessionId}/revoke", userId, sessionId)
                .retrieve().toBodilessEntity();
    }

    private Map<String, Object> post(String path, Map<String, ?> body) {
        Map<String, Object> response = restClient.post().uri(path).body(body)
                .retrieve().body(MAP_TYPE);
        if (response == null || !Boolean.TRUE.equals(response.get("success"))) {
            throw new IllegalStateException("Database Worker operation failed");
        }
        return response;
    }
}
