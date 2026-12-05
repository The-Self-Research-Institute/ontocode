package self.research.ontology.owlEditor.service;

import org.springframework.stereotype.Component;
import self.research.ontology.owlEditor.service.HealthSavedSummaries.Summary;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

@Component
public class HealthSummaryCache {

    static final int MAX_ENTRIES = 10_000;

    private final Map<String, Summary> entries = new LinkedHashMap<>(64, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Summary> eldest) {
            return size() > MAX_ENTRIES;
        }
    };

    void finished(HealthReportService.Run run) {
        var key = run.key;
        var result = run.result;
        if (key.scope() != HealthReportService.Scope.SAVED || result.stale() || result.finishedAt() == null) return;
        int errors = 0;
        int warnings = 0;
        int info = 0;
        for (var issue : result.issues()) {
            switch (issue.severity()) {
                case ERROR -> errors++;
                case WARNING -> warnings++;
                case INFO -> info++;
            }
        }
        put(new Summary(key.projectId(), run.id, result.status(), key.revision(), warnings, info, errors,
                result.status() == HealthReportService.Status.COMPLETE, result.checkedAt()));
    }

    synchronized void put(Summary summary) {
        entries.put(summary.projectId(), summary);
    }

    synchronized boolean has(String projectId) {
        return entries.containsKey(projectId);
    }

    synchronized Optional<Summary> current(String projectId, String revision) {
        Summary summary = entries.get(projectId);
        if (summary == null) return Optional.empty();
        if (!summary.revision().equals(revision)) {
            entries.remove(projectId);
            return Optional.empty();
        }
        return Optional.of(summary);
    }

    synchronized int size() {
        return entries.size();
    }
}
