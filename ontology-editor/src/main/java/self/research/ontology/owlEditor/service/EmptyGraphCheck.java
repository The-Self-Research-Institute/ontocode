package self.research.ontology.owlEditor.service;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import lombok.extern.slf4j.Slf4j;
import org.eclipse.rdf4j.repository.RepositoryConnection;

import java.time.Duration;
import java.util.List;
import java.util.function.Supplier;

@Slf4j
final class EmptyGraphCheck {

    static final Duration ASK_AGAIN_AFTER = Duration.ofMinutes(1);

    private final Cache<String, Boolean> askedLately = Caffeine.newBuilder()
            .maximumSize(1_000)
            .expireAfterWrite(ASK_AGAIN_AFTER)
            .build();

    void afterEmptyAnswer(RepositoryConnection conn, String projectId, Supplier<List<String>> graphUris) {
        if (askedLately.asMap().putIfAbsent(projectId, Boolean.TRUE) != null) {
            return;
        }
        try {
            if (!GraphPresence.any(conn, graphUris.get())) {
                log.error("[GRAPHDB] All graphs for project {} are EMPTY!", projectId);
            }
        } catch (Exception e) {
            log.warn("[GRAPHDB] Could not check graph size: {}", e.getMessage());
        }
    }
}
