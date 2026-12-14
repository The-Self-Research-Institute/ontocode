package self.research.ontology.owlEditor.service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.Optional;
import java.util.stream.Stream;

final class SavedOntologyFiles {

    private static final String DIRTY_MARKER = "ontology.dirty";
    private static final String SYNC_PENDING_MARKER = "fuseki-sync-pending";

    private SavedOntologyFiles() {
    }

    static Optional<Path> newestWhileTripleStoreIsBehind(Path projectDir) {
        if (!Files.exists(projectDir.resolve(DIRTY_MARKER)) || !Files.exists(projectDir.resolve(SYNC_PENDING_MARKER))) {
            return Optional.empty();
        }
        return Stream.of("ontology.current.ttl", "ontology.current.owl", "ontology.original.ofn",
                        "ontology.original.ttl", "ontology.original.nt", "ontology.original.owl")
                .map(projectDir::resolve)
                .filter(path -> path.toFile().isFile() && path.toFile().length() > 0)
                .max(Comparator.comparingLong(path -> path.toFile().lastModified()));
    }
}
