package self.research.ontology.owlEditor.upload;

import lombok.extern.slf4j.Slf4j;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;

@Slf4j
public final class ReplacedFileCleanup {

    private static final String[] STALE_FILES = {
            "ontology.current.owl", "ontology.current.rdf", "ontology.current.ttl", "ontology.current.nt"
    };

    private ReplacedFileCleanup() {
    }

    public static void deleteStale(Path projectDir, Instant replacementStartedAt) {
        deleteStale(projectDir, replacementStartedAt, null);
    }

    public static void deleteStale(Path projectDir, Instant replacementStartedAt, Path retained) {
        for (String name : STALE_FILES) {
            Path stale = projectDir.resolve(name);
            if (stale.equals(retained)) {
                continue;
            }
            try {
                if (Files.exists(stale) && Files.getLastModifiedTime(stale).toInstant().isBefore(replacementStartedAt)
                        && Files.deleteIfExists(stale)) {
                    log.info("Cleaned up stale file after the replacement was accepted: {}", stale);
                }
            } catch (IOException | RuntimeException e) {
                log.warn("Failed to clean up stale file {}: {}", stale, e.getMessage());
            }
        }
    }
}
