package self.research.ontology.owlEditor.service;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import self.research.ontology.owlEditor.service.DesktopSavedHealthGraph.SavedFile;
import self.research.ontology.owlEditor.service.HealthReportService.Key;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;
import self.research.ontology.owlEditor.service.HealthReportService.Scope;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.time.Duration;
import java.util.UUID;
import java.util.stream.Stream;

@Component
@ConditionalOnProperty(name = "ontocode.desktop.owlapi-first", havingValue = "true")
class DesktopEditsSnapshot {
    private static final Logger log = LoggerFactory.getLogger(DesktopEditsSnapshot.class);
    static final String PREFIX = "ontocode-health-edits-";
    private static final Duration LEFTOVER_AFTER = Duration.ofHours(6);
    private static final long DISK_MARGIN_BYTES = 64L * 1024 * 1024;
    private static final int RETRY_SECONDS = 3;

    private final StorageManager storage;
    private final DesktopEditJournal journal;
    private final DesktopDraftSaver saver;
    private final java.util.Map<String, CachedRules> rulesCache = new java.util.concurrent.ConcurrentHashMap<>();

    private record CachedRules(String revision, DesktopSavedShapes.Rules rules) {
    }

    DesktopEditsSnapshot(StorageManager storage, DesktopEditJournal journal, DesktopDraftSaver saver) {
        this.storage = storage;
        this.journal = journal;
        this.saver = saver;
    }

    @PostConstruct
    void removeLeftovers() {
        Path tmp = Path.of(System.getProperty("java.io.tmpdir"));
        try (Stream<Path> files = Files.list(tmp)) {
            files.filter(file -> file.getFileName().toString().startsWith(PREFIX)).forEach(file -> {
                try {
                    if (Files.getLastModifiedTime(file).toInstant().isBefore(java.time.Instant.now().minus(LEFTOVER_AFTER))) {
                        Files.deleteIfExists(file);
                    }
                } catch (IOException e) {
                    log.debug("[HealthEdits] Could not remove an old snapshot {}", file);
                }
            });
        } catch (IOException e) {
            log.debug("[HealthEdits] Could not look for old snapshots in {}", tmp);
        }
    }

    boolean unsavedEdits(String projectId) {
        return storage.hasDraft(projectId) || journal.hasPending(projectId);
    }

    Key key(String projectId, boolean flushPending) {
        if (!unsavedEdits(projectId)) {
            throw new ReportError(409, "NO_UNSAVED_EDITS", "NOT_READY", "There are no unsaved edits to check.", null);
        }
        if (flushPending && journal.hasPending(projectId)) {
            saver.save(projectId);
        }
        SavedFile file = draft(projectId);
        return new Key(projectId, file.revision(), file, Scope.EDITS, null, null);
    }

    DesktopSavedShapes.Rules rules(String projectId) {
        SavedFile file = draft(projectId);
        var cached = rulesCache.get(projectId);
        if (cached != null && cached.revision().equals(file.revision())) {
            return cached.rules();
        }
        var rules = DesktopSavedShapes.read(file.path());
        rulesCache.put(projectId, new CachedRules(file.revision(), rules));
        return rules;
    }

    private SavedFile draft(String projectId) {
        var failure = saver.failure(projectId);
        if (failure.isPresent() || journal.hasPending(projectId) || !storage.hasDraft(projectId)) {
            throw notReady();
        }
        Path path = storage.draftOntologyPath(projectId);
        try {
            BasicFileAttributes info = Files.readAttributes(path, BasicFileAttributes.class);
            if (!info.isRegularFile()) throw notReady();
            String stamp = journal.lastSeq(projectId) + "|" + info.lastModifiedTime() + "|" + info.size()
                    + "|" + info.creationTime() + "|" + info.fileKey();
            return new SavedFile(path, UUID.nameUUIDFromBytes(stamp.getBytes(StandardCharsets.UTF_8)).toString());
        } catch (IOException e) {
            throw notReady();
        }
    }

    private static ReportError notReady() {
        return new ReportError(409, "EDITS_NOT_READY", "NOT_READY",
                "Your latest edit is still being saved. Try again in a moment.", RETRY_SECONDS);
    }

    Copy copy(String projectId, SavedFile expected) {
        Path temp = null;
        try {
            requireUnchanged(projectId, expected);
            long size = Files.size(expected.path());
            Path tmpDir = Path.of(System.getProperty("java.io.tmpdir"));
            if (Files.getFileStore(tmpDir).getUsableSpace() < size + DISK_MARGIN_BYTES) {
                throw new Unavailable("NOT_ENOUGH_DISK");
            }
            temp = Files.createTempFile(PREFIX, ".owl");
            Files.copy(expected.path(), temp, StandardCopyOption.REPLACE_EXISTING);
            requireUnchanged(projectId, expected);
            return new Copy(new SavedFile(temp, expected.revision()));
        } catch (Unavailable e) {
            deleteQuietly(temp);
            throw e;
        } catch (ReportError e) {
            deleteQuietly(temp);
            throw new Unavailable("EDITS_CHANGED");
        } catch (IOException e) {
            deleteQuietly(temp);
            throw new Unavailable("EDITS_UNAVAILABLE");
        }
    }

    private void requireUnchanged(String projectId, SavedFile expected) {
        if (!draft(projectId).revision().equals(expected.revision())) {
            throw new Unavailable("EDITS_CHANGED");
        }
    }

    private static void deleteQuietly(Path file) {
        if (file == null) return;
        try {
            Files.deleteIfExists(file);
        } catch (IOException e) {
            log.debug("[HealthEdits] Could not remove snapshot {}", file);
        }
    }

    static final class Copy implements AutoCloseable {
        private final SavedFile file;

        private Copy(SavedFile file) {
            this.file = file;
        }

        SavedFile file() {
            return file;
        }

        @Override
        public void close() {
            deleteQuietly(file.path());
        }
    }

    static final class Unavailable extends RuntimeException {
        private final String reason;

        Unavailable(String reason) {
            super(reason);
            this.reason = reason;
        }

        String reason() {
            return reason;
        }
    }
}
