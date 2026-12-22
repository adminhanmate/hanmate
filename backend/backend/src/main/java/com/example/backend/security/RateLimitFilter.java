package com.example.backend.security;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Fixed-window rate limiter for the credential-bearing auth endpoints.
 *
 * <p>Counts are kept in memory, so this protects a single backend instance.
 * When the backend is scaled horizontally, move the same limits to the API
 * gateway / a shared store (e.g. Redis) — see doc/SECURITY-PRODUCTION.md.
 *
 * <p>Client IP is taken from {@code X-Real-IP} (overwritten by the nginx
 * proxy in docker-compose) when it is a syntactically valid IP, otherwise
 * the TCP peer address is used.
 */
@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private static final long WINDOW_MS = TimeUnit.SECONDS.toMillis(60);
    private static final int MAX_TRACKED_KEYS = 10_000;
    private static final int MAX_BODY_BYTES = 8_192;
    private static final Pattern EMAIL_PATTERN =
            Pattern.compile("\"email\"\\s*:\\s*\"([^\"]{1,254})\"");
    private static final Pattern IP_PATTERN = Pattern.compile("(?i)^[0-9a-f:.]{1,45}$");

    /**
     * path suffix -> {perIpLimit, perIpEmailLimit} per minute (0 = dimension disabled).
     *
     * <p>Per-IP limits must leave room for many users behind one public IP
     * (school/office Wi-Fi, mobile carrier NAT). Brute-force protection for
     * passwords comes from the per-IP+email bucket, which stays strict.
     * Google login needs no password guard: the ID token is verified with Google.
     * Refresh is called automatically by every open tab about every 14 minutes.
     */
    private static final Map<String, int[]> RULES = Map.of(
            "/api/v1/auth/login", new int[] {40, 5},
            "/api/v1/auth/google", new int[] {40, 0},
            "/api/v1/auth/register/request-otp", new int[] {5, 2},
            "/api/v1/auth/forgot-password/request-otp", new int[] {5, 2},
            "/api/v1/auth/register/verify-otp", new int[] {20, 5},
            "/api/v1/auth/forgot-password/verify-otp", new int[] {20, 5},
            "/api/v1/auth/forgot-password/reset", new int[] {10, 0},
            "/api/v1/auth/refresh", new int[] {120, 0});

    private static final int HTTP_TOO_MANY_REQUESTS = 429;
    private static final String RATE_LIMITED_BODY =
            "{\"success\":false,\"code\":\"RATE_LIMITED\","
                    + "\"message\":\"Quá nhiều yêu cầu. Vui lòng thử lại sau.\"}";

    private final boolean enabled;
    private final ConcurrentHashMap<String, Window> counters = new ConcurrentHashMap<>();

    public RateLimitFilter(@Value("${security.rate-limit.enabled:true}") boolean enabled) {
        this.enabled = enabled;
    }

    private static final class Window {
        private long startedAtMillis;
        private int count;

        Window(long now) {
            this.startedAtMillis = now;
        }
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !enabled
                || !"POST".equals(request.getMethod())
                || !RULES.containsKey(request.getRequestURI());
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {
        int[] rule = RULES.get(request.getRequestURI());
        String ip = clientIp(request);

        // Only buffer small, length-known bodies. Larger/chunked bodies pass
        // through untouched and fall back to the per-IP dimension alone.
        int declaredLength = request.getContentLength();
        boolean cacheable = declaredLength >= 0 && declaredLength <= MAX_BODY_BYTES;
        CachedBodyRequest cached = cacheable ? new CachedBodyRequest(request) : null;
        String emailKey = null;
        if (cached != null && rule[1] > 0) {
            String email = extractEmail(cached.bodyAsString());
            if (email != null) {
                emailKey = ip + "|" + request.getRequestURI() + "|" + sha256(email);
            }
        }

        long retryAfterSeconds = -1;
        if (!tryAcquire(ip + "|" + request.getRequestURI(), rule[0])) {
            retryAfterSeconds = retryHintSeconds(ip + "|" + request.getRequestURI());
        } else if (emailKey != null && !tryAcquire(emailKey, rule[1])) {
            retryAfterSeconds = retryHintSeconds(emailKey);
        }

        if (retryAfterSeconds >= 0) {
            response.setStatus(HTTP_TOO_MANY_REQUESTS);
            response.setHeader("Retry-After", String.valueOf(Math.max(1, retryAfterSeconds)));
            response.setCharacterEncoding(StandardCharsets.UTF_8);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.getWriter().write(RATE_LIMITED_BODY);
            return;
        }

        filterChain.doFilter(cached != null ? cached : request, response);
    }

    private boolean tryAcquire(String key, int limit) {
        if (limit <= 0) {
            return true;
        }
        if (counters.size() > MAX_TRACKED_KEYS) {
            purgeExpired();
        }
        long now = System.currentTimeMillis();
        Window window = counters.computeIfAbsent(key, ignored -> new Window(now));
        synchronized (window) {
            if (now - window.startedAtMillis >= WINDOW_MS) {
                window.startedAtMillis = now;
                window.count = 0;
            }
            if (window.count >= limit) {
                return false;
            }
            window.count++;
            return true;
        }
    }

    private long retryHintSeconds(String key) {
        Window window = counters.get(key);
        if (window == null) {
            return 1;
        }
        long remaining;
        synchronized (window) {
            remaining = WINDOW_MS - (System.currentTimeMillis() - window.startedAtMillis);
        }
        return Math.max(1, TimeUnit.MILLISECONDS.toSeconds(Math.max(0, remaining)));
    }

    private void purgeExpired() {
        long now = System.currentTimeMillis();
        counters.entrySet().removeIf(entry -> now - entry.getValue().startedAtMillis >= WINDOW_MS);
    }

    private static String clientIp(HttpServletRequest request) {
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && IP_PATTERN.matcher(realIp.trim()).matches()) {
            return realIp.trim();
        }
        String remote = request.getRemoteAddr();
        return remote == null ? "unknown" : remote;
    }

    private static String extractEmail(String body) {
        if (body == null || body.isEmpty()) {
            return null;
        }
        Matcher matcher = EMAIL_PATTERN.matcher(body);
        if (!matcher.find()) {
            return null;
        }
        return matcher.group(1).trim().toLowerCase(java.util.Locale.ROOT);
    }

    private static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    /** Reads a small JSON body once so the limiter can key by email and the controller can re-read it. */
    private static final class CachedBodyRequest extends HttpServletRequestWrapper {
        private final byte[] body;

        CachedBodyRequest(HttpServletRequest request) throws IOException {
            super(request);
            this.body = request.getInputStream().readAllBytes();
        }

        String bodyAsString() {
            return new String(body, StandardCharsets.UTF_8);
        }

        @Override
        public ServletInputStream getInputStream() {
            return new ServletInputStream() {
                private int offset;

                @Override
                public boolean isFinished() {
                    return offset >= body.length;
                }

                @Override
                public boolean isReady() {
                    return true;
                }

                @Override
                public void setReadListener(ReadListener readListener) {
                    // Bodies are fully buffered; synchronous reads are used by Spring MVC.
                }

                @Override
                public int read() {
                    return offset < body.length ? body[offset++] & 0xFF : -1;
                }
            };
        }

        @Override
        public int getContentLength() {
            return body.length;
        }

        @Override
        public long getContentLengthLong() {
            return body.length;
        }
    }
}
