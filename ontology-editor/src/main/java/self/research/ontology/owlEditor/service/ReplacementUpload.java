package self.research.ontology.owlEditor.service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import lombok.extern.slf4j.Slf4j;
import self.research.ontology.owlEditor.upload.ReplacedFileCleanup;
import self.research.ontology.owlEditor.util.AtomicFiles;

@Slf4j
public final class ReplacementUpload {
    private static final String PREFIX = ".replacement-";
    private static final String ORIGINAL = "ontology.original.owl";

    private ReplacementUpload() {}

    public static Path target(Path project, boolean replacement) throws IOException {
        if (!replacement) {
            return project.resolve(ORIGINAL);
        }
        return Files.createTempDirectory(project, PREFIX).resolve(ORIGINAL);
    }

    public static boolean pending(Path file) {
        Path dir = file.getParent();
        return dir != null && dir.getFileName() != null && dir.getFileName().toString().startsWith(PREFIX)
                && ORIGINAL.equals(file.getFileName().toString());
    }

    public static void recordRoot(Path file, Path relative) throws IOException {
        Path library = file.resolveSibling("ontology-library");
        Path selected = library.resolve(relative).normalize();
        if (!pending(file) || relative.getRoot() != null || !relative.normalize().equals(relative)
                || !selected.startsWith(library)
                || !Files.isRegularFile(selected) || !selected.toRealPath().startsWith(library.toRealPath())) {
            throw new IOException("Invalid package root");
        }
        Files.writeString(file.resolveSibling("root"), library.relativize(selected).toString()
                .replace(java.io.File.separatorChar, '/'), java.nio.file.StandardOpenOption.CREATE_NEW);
    }

    public static String packageRoot(Path file) {
        if (!pending(file) || !Files.exists(file.resolveSibling("ontology-package.zip"))) return null;
        try {
            return Files.readString(file.resolveSibling("root"));
        } catch (IOException ex) {
            throw new java.io.UncheckedIOException(ex);
        }
    }

    static Path baseDirectory(Path source, Path current) throws IOException {
        if (!pending(source)) return source.getParent();
        Path marker = source.resolveSibling("root");
        return Files.exists(marker)
                ? current.resolveSibling("ontology-library").resolve(Files.readString(marker)).getParent()
                : current.getParent();
    }

    public static void bind(Path file, String blobId) throws IOException {
        if (pending(file)) {
            Files.writeString(file.resolveSibling("blob"), blobId, java.nio.file.StandardOpenOption.CREATE_NEW);
        }
    }

    static void publish(Path source, Path current, StorageManager storage, ProjectMetadataService metadata,
                        String projectId) throws IOException {
        Files.createDirectories(current.getParent());
        if (!pending(source)) {
            AtomicFiles.copy(source, current);
            return;
        }
        Path project = storage.projectDir(projectId);
        if (!project.equals(source.getParent().getParent())) {
            throw new IOException("Replacement belongs to a different project");
        }
        Path marker = source.resolveSibling("blob");
        String id = Files.readString(marker);
        Instant started = Files.getLastModifiedTime(marker).toInstant();
        var backups = new java.util.LinkedHashMap<Path, Path>();
        var installed = new java.util.ArrayList<Path>();
        try {
            var targets = new java.util.ArrayList<>(java.util.List.of(current, project.resolve(ORIGINAL)));
            if (packageRoot(source) != null) {
                targets.add(project.resolve("ontology-package.zip"));
                targets.add(project.resolve("ontology-library"));
            }
            for (Path target : targets) {
                Path backup = source.resolveSibling("previous-" + target.getFileName());
                if (Files.exists(target)) {
                    if (target.equals(current) || target.endsWith(ORIGINAL)) {
                        Files.copy(target, backup);
                    } else {
                        Files.move(target, backup);
                    }
                    backups.put(target, backup);
                }
                if (target.equals(current)) AtomicFiles.copy(source, current);
                else if (target.endsWith(ORIGINAL)) AtomicFiles.replace(source, target);
                else Files.move(source.resolveSibling(target.getFileName()), target);
                installed.add(target);
            }
            metadata.setGridfsFileId(projectId, id);
        } catch (IOException | RuntimeException failure) {
            for (Path target : installed) {
                try {
                    Files.move(target, source.resolveSibling("rejected-" + target.getFileName()));
                } catch (IOException ex) { failure.addSuppressed(ex); }
            }
            for (var entry : backups.entrySet()) {
                try {
                    Files.move(entry.getValue(), entry.getKey(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                } catch (IOException ex) { failure.addSuppressed(ex); }
            }
            throw failure;
        }
        for (Path backup : backups.values()) {
            try {
                org.springframework.util.FileSystemUtils.deleteRecursively(backup);
            } catch (IOException ex) { log.warn("Replacement backup cleanup failed", ex); }
        }
        ReplacedFileCleanup.deleteStale(project, started, current);
        storage.extractCitationMappingsFromFile(current, projectId);
    }

    public static void discard(Path file) {
        if (pending(file) && !Files.isSymbolicLink(file.getParent())) {
            try {
                try (var paths = Files.list(file.getParent())) {
                    for (Path candidate : paths.toList()) {
                        if (!candidate.getFileName().toString().startsWith("previous-")) {
                            org.springframework.util.FileSystemUtils.deleteRecursively(candidate);
                        }
                    }
                }
                Files.deleteIfExists(file.getParent());
            } catch (IOException ex) {
                log.warn("Could not clean up replacement directory", ex);
            }
        }
    }
}
