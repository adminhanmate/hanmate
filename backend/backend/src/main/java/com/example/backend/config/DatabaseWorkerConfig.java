package com.example.backend.config;

import java.net.http.HttpClient;
import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@Configuration
public class DatabaseWorkerConfig {

    @Bean
    public RestClient databaseWorkerRestClient(
            @Value("${database.worker.url}") String workerUrl,
            @Value("${database.worker.secret}") String workerSecret
    ) {
        // Explicit timeouts: without them a stalled worker would occupy
        // request threads indefinitely (easy thread-exhaustion DoS).
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(3))
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofSeconds(15));

        return RestClient.builder()
                .baseUrl(workerUrl)
                .requestFactory(requestFactory)
                .defaultHeader(
                        HttpHeaders.AUTHORIZATION,
                        "Bearer " + workerSecret
                )
                .build();
    }
}
