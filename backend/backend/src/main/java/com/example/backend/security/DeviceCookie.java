package com.example.backend.security;

import java.time.Duration;
import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.http.ResponseCookie;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;

public final class DeviceCookie {

    public static final String NAME = "hanmate_device_id";
    private static final Pattern UUID_PATTERN = Pattern.compile(
            "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

    private DeviceCookie() {}

    public static String read(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) return null;
        for (Cookie cookie : cookies) {
            if (NAME.equals(cookie.getName()) && isValid(cookie.getValue())) {
                return cookie.getValue();
            }
        }
        return null;
    }

    public static String newId() {
        return UUID.randomUUID().toString();
    }

    public static boolean isValid(String value) {
        return value != null && UUID_PATTERN.matcher(value).matches();
    }

    public static ResponseCookie create(String id, boolean secure) {
        return create(id, secure, "Lax");
    }

    public static ResponseCookie create(String id, boolean secure, String sameSite) {
        return ResponseCookie.from(NAME, id)
                .httpOnly(true)
                .secure(secure)
                .sameSite(sameSite)
                .path("/")
                .maxAge(Duration.ofDays(365))
                .build();
    }
}
