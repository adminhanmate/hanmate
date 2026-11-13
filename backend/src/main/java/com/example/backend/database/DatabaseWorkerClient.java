package com.example.backend.database;

import java.util.Map;
import java.util.List;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class DatabaseWorkerClient {
    private static final ParameterizedTypeReference<Map<String, Object>> MAP_TYPE = new ParameterizedTypeReference<>() {};
    private final RestClient restClient;

    public DatabaseWorkerClient(RestClient databaseWorkerRestClient) { this.restClient = databaseWorkerRestClient; }

    public Map<String, Object> checkConnection() {
        return restClient.get().uri("/api/v1/health").retrieve().body(MAP_TYPE);
    }

    public Map<String, Object> findUserByEmail(String email) {
        Map<String, Object> response = restClient.post().uri("/api/v1/users/lookup-by-email")
                .body(Map.of("email", email)).retrieve().body(MAP_TYPE);
        if (response == null || !Boolean.TRUE.equals(response.get("success")))
            throw new IllegalStateException("Database Worker returned an invalid response");
        Object user = response.get("user");
        if (user == null) return null;
        if (!(user instanceof Map<?, ?> map)) throw new IllegalStateException("Database Worker returned an invalid user");
        @SuppressWarnings("unchecked") Map<String, Object> result = (Map<String, Object>) map;
        return result;
    }

    public Map<String, Object> createUser(Map<String, ?> body) {
        return post("/api/v1/users", body);
    }

    public Map<String, Object> getProfile(String userId) {
        return mapValue(get("/api/v1/internal/users/{userId}/profile", userId).get("profile"));
    }

    public void updateProfile(String userId, String fullName) {
        post("/api/v1/internal/users/{userId}/profile", Map.of("fullName", fullName), userId);
    }

    public String getPasswordHash(String userId) {
        Object value = get("/api/v1/internal/users/{userId}/credentials", userId).get("passwordHash");
        return value instanceof String hash ? hash : null;
    }

    public void updatePasswordHash(String userId, String passwordHash) {
        post("/api/v1/internal/users/{userId}/password",
                Map.of("passwordHash", passwordHash), userId);
    }

    public List<Map<String, Object>> listCourses(String ownerId, boolean all) {
        Map<String, Object> response = get(
                "/api/v1/internal/courses?all={all}&ownerId={ownerId}",
                all, ownerId == null ? "" : ownerId);
        return mapList(response.get("courses"));
    }

    public Map<String, Object> getCourse(String courseId, String ownerId, boolean all) {
        Map<String, Object> response = get(
                "/api/v1/internal/courses/{courseId}?all={all}&ownerId={ownerId}",
                courseId, all, ownerId == null ? "" : ownerId);
        return mapValue(response.get("course"));
    }

    public Map<String, Object> createCourse(String ownerId, String title, String description) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("title", title);
        body.put("description", description);
        return mapValue(post("/api/v1/internal/courses", body).get("course"));
    }

    public Map<String, Object> updateCourse(
            String courseId, String ownerId, boolean all, String title, String description) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("all", all);
        body.put("title", title);
        body.put("description", description);
        return mapValue(put("/api/v1/internal/courses/{courseId}", body, courseId).get("course"));
    }

    public void deleteCourse(String courseId, String ownerId, boolean all) {
        delete("/api/v1/internal/courses/{courseId}?all={all}&ownerId={ownerId}",
                courseId, all, ownerId == null ? "" : ownerId);
    }

    public Map<String, Object> getLesson(
            String courseId, String lessonId, String ownerId, boolean all) {
        Map<String, Object> response = get(
                "/api/v1/internal/courses/{courseId}/lessons/{lessonId}?all={all}&ownerId={ownerId}",
                courseId, lessonId, all, ownerId == null ? "" : ownerId);
        return mapValue(response.get("lesson"));
    }

    public Map<String, Object> createLesson(
            String courseId, String ownerId, boolean all, String title, String content) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("all", all);
        body.put("title", title);
        body.put("content", content);
        return mapValue(post("/api/v1/internal/courses/{courseId}/lessons", body, courseId).get("lesson"));
    }

    public Map<String, Object> updateLesson(
            String courseId, String lessonId, String ownerId, boolean all, String title, String content) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("all", all);
        body.put("title", title);
        body.put("content", content);
        return mapValue(put(
                "/api/v1/internal/courses/{courseId}/lessons/{lessonId}", body, courseId, lessonId)
                .get("lesson"));
    }

    public void deleteLesson(String courseId, String lessonId, String ownerId, boolean all) {
        delete("/api/v1/internal/courses/{courseId}/lessons/{lessonId}?all={all}&ownerId={ownerId}",
                courseId, lessonId, all, ownerId == null ? "" : ownerId);
    }

    public Map<String, Object> requestOtp(Map<String, ?> body) { return post("/api/v1/internal/auth/otp/request", body); }
    public Map<String, Object> verifyOtp(Map<String, ?> body) { return post("/api/v1/internal/auth/otp/verify", body); }
    public Map<String, Object> resetPassword(Map<String, ?> body) { return post("/api/v1/internal/auth/password/reset", body); }

    public Map<String, Object> createSession(String userId, String deviceInfo, String tokenHash, String expiresAt) {
        return post("/api/v1/internal/sessions", Map.of("userId", userId, "deviceInfo", deviceInfo == null ? "" : deviceInfo,
                "tokenHash", tokenHash, "expiresAt", expiresAt));
    }
    public Map<String, Object> rotateRefreshToken(String oldTokenHash, String newTokenHash, String expiresAt) {
        return post("/api/v1/internal/sessions/refresh", Map.of("tokenHash", oldTokenHash, "newTokenHash", newTokenHash, "expiresAt", expiresAt));
    }
    public void revokeSession(String tokenHash) { post("/api/v1/internal/sessions/revoke", Map.of("tokenHash", tokenHash)); }
    public void revokeAllSessions(String userId) { post("/api/v1/internal/sessions/revoke-all", Map.of("userId", userId)); }
    public Map<String, Object> listSessions(String userId) {
        return restClient.get().uri("/api/v1/internal/users/{userId}/sessions", userId).retrieve().body(MAP_TYPE);
    }
    public void revokeSession(String userId, String sessionId) {
        restClient.post().uri("/api/v1/internal/users/{userId}/sessions/{sessionId}/revoke", userId, sessionId).retrieve().toBodilessEntity();
    }
    private Map<String, Object> get(String path, Object... uriVariables) {
        return requireSuccess(restClient.get().uri(path, uriVariables).retrieve().body(MAP_TYPE));
    }

    private Map<String, Object> post(String path, Map<String, ?> body, Object... uriVariables) {
        return requireSuccess(restClient.post().uri(path, uriVariables).body(body).retrieve().body(MAP_TYPE));
    }

    private Map<String, Object> put(String path, Map<String, ?> body, Object... uriVariables) {
        return requireSuccess(restClient.put().uri(path, uriVariables).body(body).retrieve().body(MAP_TYPE));
    }

    private void delete(String path, Object... uriVariables) {
        restClient.delete().uri(path, uriVariables).retrieve().toBodilessEntity();
    }

    private static Map<String, Object> requireSuccess(Map<String, Object> response) {
        if (response == null || !Boolean.TRUE.equals(response.get("success"))) {
            throw new IllegalStateException("Database Worker operation failed");
        }
        return response;
    }

    private static Map<String, Object> mapValue(Object value) {
        if (!(value instanceof Map<?, ?> map)) {
            throw new IllegalStateException("Database Worker returned an invalid object");
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> result = (Map<String, Object>) map;
        return result;
    }

    private static List<Map<String, Object>> mapList(Object value) {
        if (!(value instanceof List<?> list)) {
            throw new IllegalStateException("Database Worker returned an invalid list");
        }
        return list.stream().map(DatabaseWorkerClient::mapValue).toList();
    }
}
