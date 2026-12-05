package self.research.ontology.owlEditor.service;

import org.springframework.stereotype.Service;
import self.research.ontology.owlEditor.service.HealthReportService.Page;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;
import self.research.ontology.owlEditor.service.HealthReportService.Severity;
import self.research.ontology.owlEditor.service.HealthReportService.Status;

import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Service
public class HealthSavedSummaries {

    private final HealthReportService reports;
    private final HealthSummaryCache cache;

    public HealthSavedSummaries(HealthReportService reports, HealthSummaryCache cache) {
        this.reports = reports;
        this.cache = cache;
    }

    public record Summary(String projectId, String reportId, Status status, String revision,
                          Integer warnings, Integer info, Integer errors, boolean exact, Instant checkedAt) {}

    public List<String> candidates(Set<String> requested) {
        var ids = new LinkedHashSet<>(reports.retainedSavedProjects(requested));
        requested.stream().filter(cache::has).forEach(ids::add);
        return List.copyOf(ids);
    }

    public Optional<Summary> latest(String projectId) {
        try {
            return Optional.of(fromPage(projectId, reports.latest(projectId)));
        } catch (ReportError e) {
            if (e.httpStatus() != 404) throw e;
        }
        String revision;
        try {
            revision = reports.savedKey(projectId).revision();
        } catch (ReportError e) {
            return Optional.empty();
        }
        return cache.current(projectId, revision);
    }

    public boolean upToDate(String projectId) {
        try {
            return latest(projectId).filter(summary -> summary.status() == Status.COMPLETE).isPresent();
        } catch (ReportError e) {
            return false;
        }
    }

    private static Summary fromPage(String projectId, Page page) {
        return new Summary(projectId, page.reportId(), page.status(), page.revision(),
                count(page, Severity.WARNING), count(page, Severity.INFO), count(page, Severity.ERROR),
                page.status() == Status.COMPLETE, page.checkedAt());
    }

    private static Integer count(Page page, Severity severity) {
        var total = page.totalsBySeverity().get(severity);
        return total == null ? null : total.count();
    }
}
