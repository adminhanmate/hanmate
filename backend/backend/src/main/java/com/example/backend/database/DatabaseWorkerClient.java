package com.example.backend.database;

import java.util.Map;
import java.util.List;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class DatabaseWorkerClient {

    /**
     * Số thiết bị đăng nhập đồng thời tối đa của một tài khoản. Giá trị thực thi nằm ở
     * trigger trg_user_sessions_max_active trong D1 (migration 0010) - giữ hai nơi đồng bộ.
     */
    public static final int MAX_ACTIVE_SESSIONS = 5;

    private static final ParameterizedTypeReference<Map<String, Object>> MAP_TYPE = new ParameterizedTypeReference<>() {
    };
    private final RestClient restClient;

    public DatabaseWorkerClient(RestClient databaseWorkerRestClient) {
        this.restClient = databaseWorkerRestClient;
    }

    public Map<String, Object> checkConnection() {
        return restClient.get().uri("/api/v1/health").retrieve().body(MAP_TYPE);
    }

    public Map<String, Object> findUserByEmail(String email) {
        Map<String, Object> response = restClient.post().uri("/api/v1/users/lookup-by-email")
                .body(Map.of("email", email)).retrieve().body(MAP_TYPE);
        if (response == null || !Boolean.TRUE.equals(response.get("success"))) {
            throw new IllegalStateException("Database Worker returned an invalid response");
        }
        Object user = response.get("user");
        if (user == null) {
            return null;
        }
        if (!(user instanceof Map<?, ?> map)) {
            throw new IllegalStateException("Database Worker returned an invalid user");
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> result = (Map<String, Object>) map;
        return result;
    }

    public Map<String, Object> createUser(Map<String, ?> body) {
        return post("/api/v1/users", body);
    }

    public Map<String, Object> requestOtp(Map<String, ?> body) {
        return post("/api/v1/internal/auth/otp/request", body);
    }

    public Map<String, Object> verifyOtp(Map<String, ?> body) {
        return post("/api/v1/internal/auth/otp/verify", body);
    }

    public Map<String, Object> reactivateGoogleAccount(String userId, String googleId) {
        return post("/api/v1/internal/auth/account/reactivate-google",
                Map.of("userId", userId, "googleId", googleId));
    }

    public Map<String, Object> resetPassword(Map<String, ?> body) {
        return post("/api/v1/internal/auth/password/reset", body);
    }

    public Map<String, Object> getProfile(String userId) {
        return mapValue(get("/api/v1/internal/users/{userId}/profile", userId).get("profile"));
    }

    public void updateProfile(String userId, String fullName) {
        post("/api/v1/internal/users/{userId}/profile", Map.of("fullName", fullName), userId);
    }

    public String updateAvatar(String userId, String avatarKey) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("avatarKey", avatarKey);
        Object storedKey = post("/api/v1/internal/users/{userId}/profile/avatar", body, userId).get("avatarKey");
        return storedKey instanceof String value ? value : null;
    }

    public ResponseEntity<byte[]> getAvatar(String userId) {
        return restClient.get()
                .uri("/api/v1/avatars/{userId}", userId)
                .retrieve()
                .toEntity(byte[].class);
    }

    public String getPasswordHash(String userId) {
        Object value = get("/api/v1/internal/users/{userId}/credentials", userId).get("passwordHash");
        return value instanceof String hash ? hash : null;
    }

    public String getGoogleId(String userId) {
        Object value = get("/api/v1/internal/users/{userId}/credentials", userId).get("googleId");
        return value instanceof String googleId ? googleId : null;
    }

    public void deleteAccount(String userId) {
        post("/api/v1/internal/users/{userId}/delete", Map.of(), userId);
    }

    public void updatePasswordHash(String userId, String passwordHash) {
        post("/api/v1/internal/users/{userId}/password",
                Map.of("passwordHash", passwordHash), userId);
    }

    public void setTemporaryPasswordHash(String userId, String passwordHash) {
        post("/api/v1/internal/users/{userId}/password",
                Map.of("passwordHash", passwordHash, "passwordChangeRequired", true), userId);
    }

    public void clearPasswordHash(String userId) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("passwordHash", null);
        post("/api/v1/internal/users/{userId}/password", body, userId);
    }

    public void createPasswordSetupToken(String userId, String tokenHash, String expiresAt) {
        post("/api/v1/internal/auth/password/setup-token",
                Map.of("userId", userId, "tokenHash", tokenHash, "expiresAt", expiresAt));
    }

    public void linkGoogleId(String userId, String googleId) {
        post("/api/v1/internal/users/{userId}/google-id",
                Map.of("googleId", googleId), userId);
    }

    public List<Map<String, Object>> listAdminUsers(String role, String keyword) {
        Map<String, Object> response = get(
                "/api/v1/internal/admin/users?role={role}&keyword={keyword}",
                role == null ? "" : role, keyword == null ? "" : keyword);
        return mapList(response.get("users"));
    }

    public Map<String, Object> getAdminSessionSummary() {
        return get("/api/v1/internal/admin/session-summary");
    }

    /**
     * Học viên đã được duyệt vào lớp của giáo viên (admin: mọi lớp), mỗi học viên
     * kèm danh sách lớp ("classes": id, name, joinedAt).
     */
    public List<Map<String, Object>> listClassStudents(String ownerId, boolean all, String keyword) {
        Map<String, Object> response = get(
                "/api/v1/internal/classes/students?all={all}&ownerId={ownerId}&keyword={keyword}",
                all, ownerId == null ? "" : ownerId, keyword == null ? "" : keyword);
        return mapList(response.get("students"));
    }

    public void updateAdminUserRole(String userId, String actorId, String role) {
        put("/api/v1/internal/admin/users/{userId}/role",
                Map.of("actorId", actorId, "role", role), userId);
    }

    public void setAdminUserStatus(String userId, String actorId, boolean enabled) {
        patch("/api/v1/internal/admin/users/{userId}/status",
                Map.of("actorId", actorId, "enabled", enabled), userId);
    }

    public void setAdminUserExamLock(String userId, String actorId, boolean examLocked) {
        patch("/api/v1/internal/admin/users/{userId}/exam-lock",
                Map.of("actorId", actorId, "examLocked", examLocked), userId);
    }

    public void deleteAdminUser(String userId, String actorId) {
        delete("/api/v1/internal/admin/users/{userId}?actorId={actorId}", userId, actorId);
    }

    public List<Map<String, Object>> listCourses(String ownerId, boolean all) {
        Map<String, Object> response = get(
                "/api/v1/internal/courses?all={all}&ownerId={ownerId}",
                all, ownerId == null ? "" : ownerId);
        return mapList(response.get("courses"));
    }

    /** Khóa học học viên được xem: PUBLIC, của chính họ, hoặc chia sẻ cho lớp họ đã được duyệt. */
    public List<Map<String, Object>> listVisibleCourses(String viewerId) {
        Map<String, Object> response = get(
                "/api/v1/internal/courses?all=true&ownerId=&viewerId={viewerId}", viewerId);
        return mapList(response.get("courses"));
    }

    public List<Map<String, Object>> listAllMaterials(String ownerId, boolean all) {
        Map<String, Object> response = get(
                "/api/v1/internal/materials?all={all}&ownerId={ownerId}",
                all, ownerId == null ? "" : ownerId);
        return mapList(response.get("materials"));
    }

    public Map<String, Object> getCourse(String courseId, String ownerId, boolean all) {
        Map<String, Object> response = get(
                "/api/v1/internal/courses/{courseId}?all={all}&ownerId={ownerId}",
                courseId, all, ownerId == null ? "" : ownerId);
        return mapValue(response.get("course"));
    }

    public Map<String, Object> getVisibleCourse(String courseId, String viewerId) {
        Map<String, Object> response = get(
                "/api/v1/internal/courses/{courseId}?all=true&ownerId=&viewerId={viewerId}",
                courseId, viewerId);
        return mapValue(response.get("course"));
    }

    public Map<String, Object> createCourse(
            String ownerId, boolean all, String title, String description, String visibility, List<String> classIds) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("all", all);
        body.put("title", title);
        body.put("description", description);
        body.put("visibility", visibility);
        body.put("classIds", classIds);
        return mapValue(post("/api/v1/internal/courses", body).get("course"));
    }

    public Map<String, Object> updateCourse(
            String courseId, String ownerId, boolean all, String title, String description,
            String visibility, List<String> classIds) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("all", all);
        body.put("title", title);
        body.put("description", description);
        body.put("visibility", visibility);
        body.put("classIds", classIds);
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

    public Map<String, Object> getVisibleLesson(String courseId, String lessonId, String viewerId) {
        Map<String, Object> response = get(
                "/api/v1/internal/courses/{courseId}/lessons/{lessonId}?all=true&ownerId=&viewerId={viewerId}",
                courseId, lessonId, viewerId);
        return mapValue(response.get("lesson"));
    }

    public List<Map<String, Object>> listLessonMaterials(
            String courseId, String lessonId, String ownerId, boolean all) {
        Map<String, Object> response = get(
                "/api/v1/internal/courses/{courseId}/lessons/{lessonId}/materials?all={all}&ownerId={ownerId}",
                courseId, lessonId, all, ownerId == null ? "" : ownerId);
        return mapList(response.get("materials"));
    }

    public List<Map<String, Object>> listVisibleLessonMaterials(String courseId, String lessonId, String viewerId) {
        Map<String, Object> response = get(
                "/api/v1/internal/courses/{courseId}/lessons/{lessonId}/materials"
                        + "?all=true&ownerId=&viewerId={viewerId}",
                courseId, lessonId, viewerId);
        return mapList(response.get("materials"));
    }

    /** Nội dung tài liệu (không gồm file): kỹ năng, tên, mô tả, quyền xem. */
    public record MaterialFields(
            String skillType, String title, String description, String visibility, List<String> classIds) {}

    /** File của tài liệu: file tải lên (UPLOAD) hoặc link YouTube/Drive đã chuẩn hóa. */
    public record MaterialFile(
            String sourceType, String fileType, String fileUrl, String fileFormat, long fileSizeBytes) {}

    public Map<String, Object> createLessonMaterial(
            String courseId,
            String lessonId,
            String ownerId,
            boolean all,
            String createdBy,
            MaterialFields fields,
            MaterialFile file) {
        Map<String, Object> body = materialBody(ownerId, all, fields, file);
        body.put("createdBy", createdBy);
        return mapValue(post(
                "/api/v1/internal/courses/{courseId}/lessons/{lessonId}/materials",
                body,
                courseId,
                lessonId).get("material"));
    }

    /** file = null: giữ nguyên file/link cũ, chỉ sửa thông tin. */
    public Map<String, Object> updateLessonMaterial(
            String courseId,
            String lessonId,
            String materialId,
            String ownerId,
            boolean all,
            MaterialFields fields,
            MaterialFile file) {
        return mapValue(put(
                "/api/v1/internal/courses/{courseId}/lessons/{lessonId}/materials/{materialId}",
                materialBody(ownerId, all, fields, file),
                courseId,
                lessonId,
                materialId).get("material"));
    }

    private static Map<String, Object> materialBody(
            String ownerId, boolean all, MaterialFields fields, MaterialFile file) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("all", all);
        body.put("skillType", fields.skillType());
        body.put("title", fields.title());
        body.put("description", fields.description());
        body.put("visibility", fields.visibility());
        body.put("classIds", fields.classIds());
        if (file != null) {
            body.put("sourceType", file.sourceType());
            body.put("fileType", file.fileType());
            body.put("fileUrl", file.fileUrl());
            body.put("fileFormat", file.fileFormat());
            body.put("fileSizeBytes", file.fileSizeBytes());
        }
        return body;
    }

    public Map<String, Object> deleteLessonMaterial(
            String courseId, String lessonId, String materialId, String ownerId, boolean all) {
        Map<String, Object> response = restClient.delete()
                .uri(
                        "/api/v1/internal/courses/{courseId}/lessons/{lessonId}/materials/{materialId}"
                                + "?all={all}&ownerId={ownerId}",
                        courseId,
                        lessonId,
                        materialId,
                        all,
                        ownerId == null ? "" : ownerId)
                .retrieve()
                .body(MAP_TYPE);
        return mapValue(requireSuccess(response).get("material"));
    }

    // ---------- lớp học ----------

    public List<Map<String, Object>> listClasses(String ownerId, boolean all) {
        return mapList(get("/api/v1/internal/classes?all={all}&ownerId={ownerId}",
                all, ownerId == null ? "" : ownerId).get("classes"));
    }

    public Map<String, Object> createClass(String ownerId, String name, String description, boolean requireApproval) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("name", name);
        body.put("description", description);
        body.put("requireApproval", requireApproval);
        return mapValue(post("/api/v1/internal/classes", body).get("class"));
    }

    public Map<String, Object> getClassDetail(String classId, String ownerId, boolean all) {
        return mapValue(get("/api/v1/internal/classes/{classId}?all={all}&ownerId={ownerId}",
                classId, all, ownerId == null ? "" : ownerId).get("class"));
    }

    public Map<String, Object> updateClass(
            String classId, String ownerId, boolean all, String name, String description, boolean requireApproval) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("all", all);
        body.put("name", name);
        body.put("description", description);
        body.put("requireApproval", requireApproval);
        return mapValue(put("/api/v1/internal/classes/{classId}", body, classId).get("class"));
    }

    public Map<String, Object> rotateClassCode(String classId, String ownerId, boolean all) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("all", all);
        return mapValue(post("/api/v1/internal/classes/{classId}/code", body, classId).get("class"));
    }

    public void deleteClass(String classId, String ownerId, boolean all) {
        delete("/api/v1/internal/classes/{classId}?all={all}&ownerId={ownerId}",
                classId, all, ownerId == null ? "" : ownerId);
    }

    public void approveClassMember(String classId, String userId, String ownerId, boolean all) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("all", all);
        post("/api/v1/internal/classes/{classId}/members/{userId}/approve", body, classId, userId);
    }

    public void removeClassMember(String classId, String userId, String ownerId, boolean all) {
        delete("/api/v1/internal/classes/{classId}/members/{userId}?all={all}&ownerId={ownerId}",
                classId, userId, all, ownerId == null ? "" : ownerId);
    }

    public Map<String, Object> joinClass(String userId, String code) {
        return post("/api/v1/internal/classes/join", Map.of("userId", userId, "code", code));
    }

    public List<Map<String, Object>> listMyClasses(String userId) {
        return mapList(get("/api/v1/internal/users/{userId}/classes", userId).get("classes"));
    }

    public void leaveClass(String userId, String classId) {
        delete("/api/v1/internal/users/{userId}/classes/{classId}", userId, classId);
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

    public Map<String, Object> createSession(
            String userId,
            String deviceInfo,
            String ipAddress,
            String loginProvider,
            String deviceId,
            String tokenHash,
            String expiresAt) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("userId", userId);
        body.put("deviceInfo", deviceInfo == null ? "" : deviceInfo);
        body.put("ipAddress", ipAddress);
        body.put("loginProvider", loginProvider);
        body.put("deviceId", deviceId);
        body.put("tokenHash", tokenHash);
        body.put("expiresAt", expiresAt);
        return post("/api/v1/internal/sessions", body);
    }

    public Map<String, Object> rotateRefreshToken(
            String oldTokenHash,
            String newTokenHash,
            String deviceId,
            String expiresAt) {
        return post("/api/v1/internal/sessions/refresh", Map.of(
                "tokenHash", oldTokenHash,
                "newTokenHash", newTokenHash,
                "deviceId", deviceId,
                "expiresAt", expiresAt));
    }

    public boolean isSessionValid(String userId, String sessionId, String deviceId) {
        Map<String, Object> response = post(
                "/api/v1/internal/sessions/validate",
                Map.of("userId", userId, "sessionId", sessionId, "deviceId", deviceId));
        return Boolean.TRUE.equals(response.get("valid"));
    }

    public boolean recordSessionActivity(String userId, String sessionId) {
        Map<String, Object> response = post(
                "/api/v1/internal/sessions/heartbeat",
                Map.of("userId", userId, "sessionId", sessionId));
        return Boolean.TRUE.equals(response.get("updated"));
    }

    public void revokeSession(String tokenHash) {
        post("/api/v1/internal/sessions/revoke", Map.of("tokenHash", tokenHash));
    }

    public void revokeAllSessions(String userId) {
        post("/api/v1/internal/sessions/revoke-all", Map.of("userId", userId));
    }

    public void revokeOtherSessions(String userId, String currentSessionId) {
        post("/api/v1/internal/sessions/revoke-others", Map.of(
                "userId", userId,
                "currentSessionId", currentSessionId));
    }

    public Map<String, Object> listSessions(String userId) {
        return fetchSessions(userId, false);
    }

    public Map<String, Object> listSessions(String userId, String currentSessionId) {
        return mapSessions(listSessions(userId), currentSessionId);
    }


    private Map<String, Object> fetchSessions(String userId, boolean studentOnly) {
        return restClient.get()
                .uri("/api/v1/internal/users/{userId}/sessions?studentOnly={studentOnly}", userId, studentOnly)
                .retrieve().body(MAP_TYPE);
    }

    private static Map<String, Object> mapSessions(Map<String, Object> response, String currentSessionId) {
        List<Map<String, Object>> sessions = mapList(response.get("sessions")).stream()
                .map(session -> {
                    Map<String, Object> mapped = new java.util.HashMap<>();
                    mapped.put("id", session.get("id"));
                    mapped.put("deviceInfo", session.get("device_info"));
                    mapped.put("ipAddress", session.get("ip_address"));
                    mapped.put("loginProvider", session.get("login_provider"));
                    mapped.put("loginAt", session.get("created_at"));
                    mapped.put("lastActiveAt", session.get("last_used_at"));
                    mapped.put("expiresAt", session.get("expires_at"));
                    mapped.put("revoked", session.get("revoked_at") != null);
                    mapped.put("active", numberValue(session.get("active")) != 0);
                    mapped.put("revokedAt", session.get("revoked_at"));
                    mapped.put("revokeReason", session.get("revoke_reason"));
                    mapped.put("current", currentSessionId != null && currentSessionId.equals(session.get("id")));
                    mapped.put("examInProgress", numberValue(session.get("exam_in_progress")) != 0);
                    return mapped;
                })
                .toList();
        return Map.of("success", true, "sessions", sessions, "maxActiveSessions", MAX_ACTIVE_SESSIONS);
    }

    public void revokeSession(String userId, String sessionId) {
        restClient.post().uri("/api/v1/internal/users/{userId}/sessions/{sessionId}/revoke", userId, sessionId).retrieve().toBodilessEntity();
    }


    // ---------- bài kiểm tra: giáo viên / admin ----------

    private static Map<String, Object> scopeBody(String ownerId, boolean all) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("ownerId", ownerId);
        body.put("all", all);
        return body;
    }

    public List<Map<String, Object>> listCourseExams(String courseId, String ownerId, boolean all) {
        return mapList(get("/api/v1/internal/courses/{courseId}/exams?all={all}&ownerId={ownerId}",
                courseId, all, ownerId == null ? "" : ownerId).get("exams"));
    }

    public Map<String, Object> getManagedExam(String examId, String ownerId, boolean all) {
        return mapValue(get("/api/v1/internal/exams/{examId}?all={all}&ownerId={ownerId}",
                examId, all, ownerId == null ? "" : ownerId).get("exam"));
    }

    /** Kết quả làm bài theo từng học viên: { exam, summary, students[] }. */
    public Map<String, Object> getExamResults(String examId, String ownerId, boolean all) {
        Map<String, Object> result = new java.util.LinkedHashMap<>(get(
                "/api/v1/internal/exams/{examId}/results?all={all}&ownerId={ownerId}",
                examId, all, ownerId == null ? "" : ownerId));
        result.remove("success");
        return result;
    }

    public Map<String, Object> createExam(
            String courseId, String ownerId, boolean all, String actorId, Map<String, Object> fields) {
        Map<String, Object> body = scopeBody(ownerId, all);
        body.putAll(fields);
        body.put("actorId", actorId);
        return mapValue(post("/api/v1/internal/courses/{courseId}/exams", body, courseId).get("exam"));
    }

    public Map<String, Object> updateExam(String examId, String ownerId, boolean all, Map<String, Object> fields) {
        Map<String, Object> body = scopeBody(ownerId, all);
        body.putAll(fields);
        return mapValue(put("/api/v1/internal/exams/{examId}", body, examId).get("exam"));
    }

    public void deleteExam(String examId, String ownerId, boolean all) {
        delete("/api/v1/internal/exams/{examId}?all={all}&ownerId={ownerId}",
                examId, all, ownerId == null ? "" : ownerId);
    }

    // ---------- bài kiểm tra: học viên ----------

    /** { examLocked, exams[] } - bài kiểm tra đã công bố của các bài học lớn học viên được xem. */
    public Map<String, Object> listStudentExams(String userId, String courseId) {
        return courseId == null
                ? get("/api/v1/internal/users/{userId}/exams", userId)
                : get("/api/v1/internal/users/{userId}/exams?courseId={courseId}", userId, courseId);
    }

    public Map<String, Object> startExam(String examId, String userId, String sessionId, String attemptId) {
        return post("/api/v1/internal/exams/{examId}/start",
                Map.of("userId", userId, "sessionId", sessionId, "attemptId", attemptId), examId);
    }

    public Map<String, Object> submitExam(
            String attemptId, String userId, String sessionId, Map<String, Object> answers) {
        return post("/api/v1/internal/exam-attempts/{attemptId}/submit",
                Map.of("userId", userId, "sessionId", sessionId, "answers", answers), attemptId);
    }

    // ---------- lớp học: chặn / khóa thi ----------

    public void blockClassMember(String classId, String userId, String ownerId, boolean all, String actorId) {
        Map<String, Object> body = scopeBody(ownerId, all);
        body.put("actorId", actorId);
        post("/api/v1/internal/classes/{classId}/members/{userId}/block", body, classId, userId);
    }

    public void unblockClassMember(String classId, String userId, String ownerId, boolean all) {
        delete("/api/v1/internal/classes/{classId}/blocks/{userId}?all={all}&ownerId={ownerId}",
                classId, userId, all, ownerId == null ? "" : ownerId);
    }

    public void setClassExamLock(
            String classId, String userId, String ownerId, boolean all, String actorId, boolean locked) {
        Map<String, Object> body = scopeBody(ownerId, all);
        body.put("actorId", actorId);
        body.put("locked", locked);
        post("/api/v1/internal/classes/{classId}/members/{userId}/exam-lock", body, classId, userId);
    }

    public Map<String, Object> endExamAttempt(String userId, String endedBy) {
        return post("/api/v1/internal/users/{userId}/exam/end",
                Map.of("endedBy", endedBy), userId);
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

    private Map<String, Object> patch(String path, Map<String, ?> body, Object... uriVariables) {
        return requireSuccess(restClient.patch().uri(path, uriVariables).body(body).retrieve().body(MAP_TYPE));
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

    private static int numberValue(Object value) {
        return value instanceof Number number ? number.intValue() : 0;
    }
}
