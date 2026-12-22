package com.example.backend.config;

import jakarta.servlet.http.HttpServletResponse;
import java.util.Arrays;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;

import com.example.backend.security.JwtAuthenticationFilter;
import com.example.backend.security.RateLimitFilter;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        // Cost 12 for new hashes. Existing cost-10 hashes still verify because
        // the cost factor is stored in each BCrypt hash.
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    public SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            JwtAuthenticationFilter jwtAuthenticationFilter,
            RateLimitFilter rateLimitFilter,
            CorsConfigurationSource corsConfigurationSource
    ) throws Exception {
        http
                // Refresh-cookie endpoints enforce exact Origin + X-Requested-With in AuthController.
                // The API relies on Bearer tokens (not ambient cookie auth) for
                // everything else, so CSRF tokens are not used.
                .csrf(csrf -> csrf.disable())
                // Frontend may live on another registrable domain in
                // production (Cloudflare vs onrender.com). CORS origins are
                // the same exact list the cookie endpoints trust.
                .cors(cors -> cors.configurationSource(corsConfigurationSource))
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(
                                "/api/v1/auth/login",
                                "/api/v1/auth/google",
                                "/api/v1/auth/register/request-otp",
                                "/api/v1/auth/register/verify-otp",
                                "/api/v1/auth/forgot-password/request-otp",
                                "/api/v1/auth/forgot-password/verify-otp",
                                "/api/v1/auth/forgot-password/reset",
                                "/api/v1/auth/refresh",
                                "/api/v1/auth/logout",
                                "/api/v1/auth/avatar/**",
                                "/api/v1/health",
                                "/healthz",
                                "/error"
                        ).permitAll()
                        .anyRequest().authenticated())
                // Keep Spring's secure defaults (nosniff, frame DENY,
                // no-referrer, no-store cache control, HSTS over HTTPS) and
                // add the headers Spring does not set by default.
                .headers(headers -> headers
                        .addHeaderWriter(new StaticHeadersWriter(
                                "Permissions-Policy",
                                "camera=(), microphone=(), geolocation=(), payment=()"))
                        .addHeaderWriter(new StaticHeadersWriter(
                                "Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")))
                // Chưa xác thực (không token, token hết hạn, phiên đã bị thu hồi) → 401 để
                // frontend tự làm mới access token rồi gửi lại; sai quyền vẫn là 403.
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(unauthenticatedEntryPoint()))
                .httpBasic(httpBasic -> httpBasic.disable())
                .addFilterBefore(rateLimitFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    /**
     * 401 JSON cho request chưa xác thực. Mặc định Spring trả 403 (Http403ForbiddenEntryPoint),
     * khiến frontend không phân biệt được "token hết hạn" với "không đủ quyền" và không tự
     * làm mới token.
     */
    static AuthenticationEntryPoint unauthenticatedEntryPoint() {
        return (request, response, exception) -> {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write(
                    "{\"success\":false,\"code\":\"UNAUTHENTICATED\","
                            + "\"message\":\"Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.\"}");
        };
    }

    /**
     * Exact-origin CORS for the deployed frontend. {@code allowCredentials}
     * is required because the frontend sends the HttpOnly refresh/device
     * cookies with {@code credentials: 'include'}; wildcard origins are
     * therefore not usable. The origin list is the same
     * {@code security.auth.allowed-origins} property the controllers check.
     */
    @Bean
    public CorsConfigurationSource corsConfigurationSource(
            @Value("${security.auth.allowed-origins:http://localhost:5174}") String allowedOrigins) {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(origin -> !origin.isEmpty())
                .distinct()
                .toList());
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("Authorization", "Content-Type", "X-Requested-With"));
        // Cho phép frontend (khác origin) đọc số giây phải chờ khi bị rate limit (429).
        configuration.setExposedHeaders(List.of("Retry-After"));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public FilterRegistrationBean<JwtAuthenticationFilter> jwtFilterRegistration(
            JwtAuthenticationFilter filter) {
        FilterRegistrationBean<JwtAuthenticationFilter> registration
                = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    @Bean
    public FilterRegistrationBean<RateLimitFilter> rateLimitFilterRegistration(
            RateLimitFilter filter) {
        FilterRegistrationBean<RateLimitFilter> registration
                = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }
}
