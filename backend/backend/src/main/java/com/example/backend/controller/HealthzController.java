package com.example.backend.controller;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Shallow liveness probe for PaaS health checks (Render/Cloudflare).
 * Unlike {@code /api/v1/health} it does not call the Database Worker, so a
 * database outage does not make the platform kill/restart the process;
 * dependency health stays on {@code /api/v1/health}.
 */
@RestController
public class HealthzController {

    @GetMapping("/healthz")
    public Map<String, Object> healthz() {
        return Map.of("status", "UP");
    }
}
