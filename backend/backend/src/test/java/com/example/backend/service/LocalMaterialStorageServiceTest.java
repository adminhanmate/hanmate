package com.example.backend.service;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

class LocalMaterialStorageServiceTest {

    @TempDir
    Path storageDirectory;

    @Test
    void storesFilesUnderGeneratedNameAndDeletesThemByPublicUrl() throws Exception {
        LocalMaterialStorageService storage = new LocalMaterialStorageService(storageDirectory.toString());
        byte[] content = { 1, 2, 3 };
        MockMultipartFile upload = new MockMultipartFile(
                "file", "lesson.pdf", "application/pdf", content);

        LocalMaterialStorageService.StoredMaterial stored = storage.store(upload);

        assertTrue(stored.fileUrl().matches("/course-files/[a-f0-9-]{36}\\.pdf"));
        Path savedFile = storageDirectory.resolve(stored.fileUrl().substring("/course-files/".length()));
        assertArrayEquals(content, Files.readAllBytes(savedFile));
        storage.delete(stored.fileUrl());
        assertFalse(Files.exists(savedFile));
    }

    @Test
    void rejectsActiveDocumentTypes() {
        LocalMaterialStorageService storage = new LocalMaterialStorageService(storageDirectory.toString());
        MockMultipartFile upload = new MockMultipartFile(
                "file", "page.html", "text/html", new byte[] { 1 });

        assertThrows(IllegalArgumentException.class, () -> storage.store(upload));
    }
}
