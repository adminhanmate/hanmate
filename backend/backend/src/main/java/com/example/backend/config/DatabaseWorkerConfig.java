package com.example.backend.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.web.client.RestClient;

@Configuration
public class DatabaseWorkerConfig {

    @Bean
    public RestClient databaseWorkerRestClient(
            @Value("${database.worker.url}") String workerUrl,
            @Value("${database.worker.secret}") String workerSecret
    ) {
        return RestClient.builder()
                .baseUrl(workerUrl)
                .defaultHeader(
                        HttpHeaders.AUTHORIZATION,
                        "Bearer " + workerSecret
                )
                .build();
    }
}