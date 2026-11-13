package com.example.backend.controller;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.database.DatabaseWorkerClient;

@RestController
@RequestMapping("/api/v1/health")
public class DatabaseHealthController {

    private final DatabaseWorkerClient databaseWorkerClient;

    public DatabaseHealthController(DatabaseWorkerClient databaseWorkerClient) {
        this.databaseWorkerClient = databaseWorkerClient;
    }

    @GetMapping
    public Map<String, Object> checkDatabaseConnection() {
        return databaseWorkerClient.checkConnection();
    }
}
