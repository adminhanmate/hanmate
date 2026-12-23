package com.example.backend.service;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Chuẩn hóa link tài liệu YouTube / Google Drive mà giáo viên dán vào.
 * Chỉ lưu dạng chuẩn (canonical) để worker kiểm tra lại được và frontend
 * tự dựng link nhúng (embed) an toàn từ ID, không nhúng nguyên chuỗi người dùng nhập.
 */
public final class MaterialLinks {

    public static final String YOUTUBE = "YOUTUBE";
    public static final String DRIVE = "DRIVE";

    private static final int MAX_URL_LENGTH = 2048;
    private static final Pattern YOUTUBE_ID = Pattern.compile("[A-Za-z0-9_-]{11}");
    private static final Pattern DRIVE_ID = Pattern.compile("[A-Za-z0-9_-]{10,200}");
    private static final Set<String> YOUTUBE_HOSTS = Set.of(
            "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com",
            "youtube-nocookie.com", "www.youtube-nocookie.com");
    private static final Pattern YOUTUBE_PATH = Pattern.compile("^/(?:shorts|embed|live|v)/([^/?#]+)");
    private static final Pattern DRIVE_FILE_PATH = Pattern.compile("^/(?:a/[^/]+/)?file/d/([^/?#]+)");
    private static final Pattern DOCS_PATH = Pattern.compile(
            "^/(?:a/[^/]+/)?(document|presentation|spreadsheets|file)/(?:u/\\d+/)?d/([^/?#]+)");

    private MaterialLinks() {
    }

    /** Trả về https://www.youtube.com/watch?v=ID hoặc ném IllegalArgumentException. */
    public static String canonicalYouTube(String raw) {
        URI uri = parse(raw);
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        String path = uri.getPath() == null ? "" : uri.getPath();
        String id = null;
        if ("youtu.be".equals(host) || "www.youtu.be".equals(host)) {
            id = firstSegment(path);
        } else if (YOUTUBE_HOSTS.contains(host)) {
            if ("/watch".equals(path)) {
                id = queryParameter(uri.getRawQuery(), "v");
            } else {
                Matcher matcher = YOUTUBE_PATH.matcher(path);
                if (matcher.find()) id = matcher.group(1);
            }
        }
        if (id == null || !YOUTUBE_ID.matcher(id).matches()) {
            throw new IllegalArgumentException("Link YouTube không hợp lệ (cần link của một video)");
        }
        return "https://www.youtube.com/watch?v=" + id;
    }

    /**
     * Trả về link Drive chuẩn: file thường -> https://drive.google.com/file/d/ID/view;
     * Google Docs/Slides/Sheets -> https://docs.google.com/{loại}/d/ID/edit.
     */
    public static String canonicalDrive(String raw) {
        URI uri = parse(raw);
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        String path = uri.getPath() == null ? "" : uri.getPath();
        if ("drive.google.com".equals(host)) {
            Matcher matcher = DRIVE_FILE_PATH.matcher(path);
            String id = matcher.find() ? matcher.group(1)
                    : ("/open".equals(path) || "/uc".equals(path)) ? queryParameter(uri.getRawQuery(), "id") : null;
            if (id != null && DRIVE_ID.matcher(id).matches()) {
                return "https://drive.google.com/file/d/" + id + "/view";
            }
            if (path.contains("/folders/")) {
                throw new IllegalArgumentException("Hãy dùng link của từng file, không dùng link thư mục Drive");
            }
        } else if ("docs.google.com".equals(host)) {
            Matcher matcher = DOCS_PATH.matcher(path);
            if (matcher.find() && DRIVE_ID.matcher(matcher.group(2)).matches()) {
                String kind = matcher.group(1);
                String id = matcher.group(2);
                return "file".equals(kind)
                        ? "https://drive.google.com/file/d/" + id + "/view"
                        : "https://docs.google.com/" + kind + "/d/" + id + "/edit";
            }
        }
        throw new IllegalArgumentException("Link Google Drive không hợp lệ (cần link chia sẻ của một file)");
    }

    private static URI parse(String raw) {
        if (raw == null || raw.isBlank() || raw.trim().length() > MAX_URL_LENGTH) {
            throw new IllegalArgumentException("Link tài liệu không hợp lệ");
        }
        String value = raw.trim();
        if (!value.matches("(?i)^https?://.*")) value = "https://" + value;
        try {
            URI uri = new URI(value);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            if (!("https".equals(scheme) || "http".equals(scheme)) || uri.getHost() == null) {
                throw new IllegalArgumentException("Link tài liệu không hợp lệ");
            }
            return uri;
        } catch (URISyntaxException exception) {
            throw new IllegalArgumentException("Link tài liệu không hợp lệ", exception);
        }
    }

    private static String firstSegment(String path) {
        String trimmed = path.startsWith("/") ? path.substring(1) : path;
        int slash = trimmed.indexOf('/');
        return slash >= 0 ? trimmed.substring(0, slash) : trimmed;
    }

    private static String queryParameter(String rawQuery, String name) {
        if (rawQuery == null) return null;
        for (String part : rawQuery.split("&")) {
            int equals = part.indexOf('=');
            if (equals > 0 && name.equals(part.substring(0, equals))) {
                return part.substring(equals + 1);
            }
        }
        return null;
    }
}
