package com.example.backend.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class MaterialLinksTest {

    private static final String VIDEO = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

    @ParameterizedTest
    @ValueSource(strings = {
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=42",
            "youtube.com/watch?v=dQw4w9WgXcQ",
            "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://youtu.be/dQw4w9WgXcQ?si=abc",
            "https://www.youtube.com/shorts/dQw4w9WgXcQ",
            "https://www.youtube.com/embed/dQw4w9WgXcQ",
            "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
            "https://www.youtube.com/live/dQw4w9WgXcQ?feature=shared",
    })
    void canonicalisesYouTubeVideoLinks(String raw) {
        assertEquals(VIDEO, MaterialLinks.canonicalYouTube(raw));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "",
            "https://www.youtube.com/",
            "https://www.youtube.com/watch?v=short",
            "https://www.youtube.com/playlist?list=PL123",
            "https://evil.example/watch?v=dQw4w9WgXcQ",
            "https://www.youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
            "javascript:alert(1)",
            "ftp://youtube.com/watch?v=dQw4w9WgXcQ",
    })
    void rejectsInvalidYouTubeLinks(String raw) {
        assertThrows(IllegalArgumentException.class, () -> MaterialLinks.canonicalYouTube(raw));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing",
            "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/preview",
            "https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp",
            "https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMnOp",
            "drive.google.com/file/d/1AbCdEfGhIjKlMnOp",
    })
    void canonicalisesDriveFileLinks(String raw) {
        assertEquals("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view", MaterialLinks.canonicalDrive(raw));
    }

    @ParameterizedTest
    @ValueSource(strings = {"document", "presentation", "spreadsheets"})
    void canonicalisesGoogleDocsLinks(String kind) {
        assertEquals(
                "https://docs.google.com/" + kind + "/d/1AbCdEfGhIjKlMnOp/edit",
                MaterialLinks.canonicalDrive("https://docs.google.com/" + kind + "/d/1AbCdEfGhIjKlMnOp/edit?usp=sharing"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp",
            "https://drive.google.com/file/d/short/view",
            "https://drive.google.com.evil.example/file/d/1AbCdEfGhIjKlMnOp/view",
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    })
    void rejectsInvalidDriveLinks(String raw) {
        assertThrows(IllegalArgumentException.class, () -> MaterialLinks.canonicalDrive(raw));
    }
}
