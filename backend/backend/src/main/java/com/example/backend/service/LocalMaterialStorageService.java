package com.example.backend.service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.Locale;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

@Component
public class LocalMaterialStorageService {

    private static final long IMAGE_MAX_BYTES = 10L * 1024 * 1024;
    private static final long VIDEO_MAX_BYTES = 500L * 1024 * 1024;
    private static final long AUDIO_MAX_BYTES = 30L * 1024 * 1024;
    private static final long DOCUMENT_MAX_BYTES = 700L * 1024 * 1024;
    private static final String PUBLIC_PATH = "/course-files/";

    private final Path storageDirectory;

    public LocalMaterialStorageService(
            @Value("${course.materials.storage-dir:/data/course-files}") String storageDirectory) {
        this.storageDirectory = Path.of(storageDirectory).toAbsolutePath().normalize();
    }

    public StoredMaterial store(MultipartFile upload) throws IOException {
        if (upload == null || upload.isEmpty()) {
            throw new IllegalArgumentException("A non-empty material file is required");
        }
        validateSafeContentType(upload.getContentType());

        String fileType = getFileType(upload.getContentType());
        long fileSize = upload.getSize();
        long maximumSize = maximumSizeFor(fileType);
        if (fileSize > maximumSize) {
            throw new FileTooLargeException(fileType, maximumSize);
        }

        String format = getFileFormat(upload.getOriginalFilename());
        String fileName = UUID.randomUUID() + (format == null ? "" : "." + format);
        Path target = storageDirectory.resolve(fileName).normalize();
        if (!target.getParent().equals(storageDirectory)) {
            throw new IllegalArgumentException("Invalid material file path");
        }

        Files.createDirectories(storageDirectory);
        Path temporaryFile = Files.createTempFile(storageDirectory, ".material-upload-", ".tmp");
        try {
            try (InputStream input = upload.getInputStream()) {
                Files.copy(input, temporaryFile, StandardCopyOption.REPLACE_EXISTING);
            }
            makeWorldReadable(temporaryFile);
            try {
                Files.move(temporaryFile, target, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException exception) {
                Files.move(temporaryFile, target);
            }
            return new StoredMaterial(
                    fileType,
                    PUBLIC_PATH + fileName,
                    format,
                    fileSize);
        } catch (IOException | RuntimeException exception) {
            try {
                Files.deleteIfExists(temporaryFile);
            } catch (IOException cleanupException) {
                exception.addSuppressed(cleanupException);
            }
            throw exception;
        }
    }

    public void delete(String fileUrl) throws IOException {
        if (fileUrl == null || !fileUrl.startsWith(PUBLIC_PATH)) return;

        String fileName = fileUrl.substring(PUBLIC_PATH.length());
        if (!fileName.matches("[a-f0-9-]{36}(?:\\.[a-z0-9]{1,10})?")) {
            throw new IllegalArgumentException("Invalid local material path");
        }
        Path file = storageDirectory.resolve(fileName).normalize();
        if (!file.getParent().equals(storageDirectory)) {
            throw new IllegalArgumentException("Invalid local material path");
        }
        Files.deleteIfExists(file);
    }

    private static String getFileType(String contentType) {
        if (contentType == null) return "DOCUMENT";
        String normalized = contentType.toLowerCase(Locale.ROOT);
        if (normalized.startsWith("image/")) return "IMAGE";
        if (normalized.startsWith("video/")) return "VIDEO";
        if (normalized.startsWith("audio/")) return "AUDIO";
        return "DOCUMENT";
    }

    private static void validateSafeContentType(String contentType) {
        if (contentType == null) return;
        String normalized = contentType.toLowerCase(Locale.ROOT);
        if (normalized.equals("text/html")
                || normalized.equals("application/xhtml+xml")
                || normalized.equals("image/svg+xml")) {
            throw new IllegalArgumentException("Active document formats are not allowed");
        }
    }

    private static void makeWorldReadable(Path file) throws IOException {
        if (Files.getFileAttributeView(file, PosixFileAttributeView.class) != null) {
            Files.setPosixFilePermissions(file, PosixFilePermissions.fromString("rw-r--r--"));
        } else if (!file.toFile().setReadable(true, false)) {
            throw new IOException("Unable to make the uploaded file readable by the web server");
        }
    }

    private static long maximumSizeFor(String fileType) {
        return switch (fileType) {
            case "IMAGE" -> IMAGE_MAX_BYTES;
            case "VIDEO" -> VIDEO_MAX_BYTES;
            case "AUDIO" -> AUDIO_MAX_BYTES;
            default -> DOCUMENT_MAX_BYTES;
        };
    }

    private static String getFileFormat(String originalFilename) {
        if (originalFilename == null) return null;
        String safeName = originalFilename.replace('\\', '/');
        int separator = safeName.lastIndexOf('/');
        int dot = safeName.lastIndexOf('.');
        if (dot <= separator || dot == safeName.length() - 1) return null;
        String extension = safeName.substring(dot + 1).toLowerCase(Locale.ROOT);
        if ("html".equals(extension) || "htm".equals(extension) || "xhtml".equals(extension)
                || "svg".equals(extension)) {
            throw new IllegalArgumentException("Active document formats are not allowed");
        }
        return extension.matches("[a-z0-9]{1,10}") ? extension : null;
    }

    public record StoredMaterial(String fileType, String fileUrl, String fileFormat, long fileSizeBytes) {}

    public static final class FileTooLargeException extends RuntimeException {
        private final long maximumBytes;

        public FileTooLargeException(String fileType, long maximumBytes) {
            super(fileType + " files may not exceed " + maximumBytes + " bytes");
            this.maximumBytes = maximumBytes;
        }

        public long maximumBytes() {
            return maximumBytes;
        }
    }
}
