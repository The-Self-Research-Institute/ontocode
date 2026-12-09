package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sparql.SPARQLRepository;
import org.springframework.stereotype.Component;
import self.research.ontology.owlEditor.model.DraftCopyStatus;
import self.research.ontology.owlEditor.repository.DraftPullRequestRepository;
import self.research.ontology.owlEditor.repository.DraftSessionRepository;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

@Component
class HealthReportGraphs {
    static final String SCOPE_UNVERIFIED = "SAVED_GRAPH_SCOPE_UNVERIFIED";
    private static final int PARTITION_CAP = 128;
    private static final String FIND_PARTITIONS = """
            SELECT ?graph WHERE {
                { SELECT DISTINCT ?graph WHERE { GRAPH ?graph { } } }
                FILTER(STRSTARTS(STR(?graph), ?partitionPrefix))
            }
            LIMIT
            """ + (PARTITION_CAP + 1);

    private final DraftSessionRepository sessions;
    private final DraftPullRequestRepository pullRequests;
    private final OntologyVersionStamps versions;
    private final StorageManager storage;
    private final SparqlDatasetService dataset;

    HealthReportGraphs(DraftSessionRepository sessions, DraftPullRequestRepository pullRequests,
                       OntologyVersionStamps versions, StorageManager storage, SparqlDatasetService dataset) {
        this.sessions = sessions;
        this.pullRequests = pullRequests;
        this.versions = versions;
        this.storage = storage;
        this.dataset = dataset;
    }

    HealthReportService.Key key(String projectId, String caller, HealthReportService.Scope scope, String prId) {
        boolean draft = scope == HealthReportService.Scope.DRAFT;
        Target target = draft ? draft(projectId, caller) : snapshot(projectId, prId);
        return new HealthReportService.Key(projectId, target.revision(), null, scope, target.user(), draft ? null : prId);
    }

    HealthReportService.Key baseline(HealthReportService.Key snapshot) {
        Target target = snapshot(snapshot.projectId(), snapshot.prId());
        if (!target.revision().equals(snapshot.revision())) {
            throw new HealthReportService.ReportError(409, "STALE_REPORT", "STALE",
                    "The pull request snapshot changed. Check it again.", null);
        }
        var file = new DesktopSavedHealthGraph.SavedFile(target.baseline(), target.revision());
        return new HealthReportService.Key(snapshot.projectId(), target.revision(), file,
                HealthReportService.Scope.PR, target.user(), snapshot.prId());
    }

    Target draft(String projectId, String caller) {
        if (caller == null || caller.isBlank() || caller.startsWith(PrSnapshotService.KEY_PREFIX)
                || sessions.findByProjectIdAndUserId(projectId, caller)
                .filter(session -> session.getCopyStatus() == DraftCopyStatus.READY).isEmpty()) {
            throw new HealthReportService.ReportError(409, "DRAFT_NOT_READY", "NOT_READY",
                    "Your draft is not ready to check.", null);
        }
        return new Target(caller, versions.draftVersion(projectId, caller), null);
    }

    Target snapshot(String projectId, String prId) {
        if (prId == null || prId.isBlank()) throw absentSnapshot();
        var pr = pullRequests.findById(prId).filter(item -> projectId.equals(item.getProjectId()))
                .orElseThrow(HealthReportGraphs::absentSnapshot);
        String snapshot = pr.getSnapshotKey();
        if (snapshot == null || !snapshot.startsWith(PrSnapshotService.KEY_PREFIX)) throw absentSnapshot();
        var session = sessions.findByProjectIdAndUserId(projectId, snapshot)
                .filter(item -> item.getCopyStatus() == DraftCopyStatus.READY)
                .orElseThrow(HealthReportGraphs::absentSnapshot);
        String relative = session.getBaselineSnapshotPath();
        if (relative == null) throw absentSnapshot();
        Path directory = storage.projectDir(projectId).toAbsolutePath().normalize();
        Path file = directory.resolve(relative).normalize();
        if (!file.startsWith(directory) || !Files.isRegularFile(file)) throw absentSnapshot();
        try {
            String revision = snapshot + ":" + versions.draftVersion(projectId, snapshot) + ":"
                    + Files.getLastModifiedTime(file) + ":" + Files.size(file);
            String stamp = java.util.UUID.nameUUIDFromBytes(revision.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
            return new Target(snapshot, stamp, file);
        } catch (java.io.IOException e) {
            throw absentSnapshot();
        }
    }

    ReadScope scope(String projectId, String graphUser, int timeoutSeconds) {
        return scope(dataset, projectId, graphUser, timeoutSeconds);
    }

    static ReadScope scope(SparqlDatasetService dataset, String projectId, String graphUser) {
        return scope(dataset, projectId, graphUser, 3);
    }

    static ReadScope scope(SparqlDatasetService dataset, String projectId, String graphUser, int timeoutSeconds) {
        var target = dataset.graphTarget(projectId);
        if (graphUser != null) {
            return new ReadScope(target.repository(), List.of(dataset.getDraftGraphUri(projectId, graphUser)));
        }
        String prefix = target.graphUri() + "/ns/";
        var graphs = new ArrayList<String>();
        graphs.add(target.graphUri());
        try (var conn = target.repository().getConnection()) {
            for (var value : partitionNames(target.repository(), conn, prefix, timeoutSeconds)) {
                if (!(value instanceof IRI iri) || !iri.stringValue().startsWith(prefix)
                        || graphs.size() > PARTITION_CAP) throw new ScopeUnavailable();
                graphs.add(iri.stringValue());
            }
        } catch (ScopeUnavailable e) {
            throw e;
        } catch (RuntimeException e) {
            throw new ScopeUnavailable(e);
        }
        return new ReadScope(target.repository(), List.copyOf(graphs));
    }

    private static List<Value> partitionNames(Repository repository, RepositoryConnection conn, String prefix,
                                              int timeoutSeconds) {
        if (!(repository instanceof SPARQLRepository)) {
            try (var contexts = conn.getContextIDs()) {
                return contexts.stream().filter(value -> value.stringValue().startsWith(prefix))
                        .limit(PARTITION_CAP + 1).map(Value.class::cast).toList();
            }
        }
        var query = conn.prepareTupleQuery(FIND_PARTITIONS);
        query.setBinding("partitionPrefix", SimpleValueFactory.getInstance().createLiteral(prefix));
        query.setIncludeInferred(false);
        query.setMaxExecutionTime(Math.max(1, timeoutSeconds));
        try (var rows = query.evaluate()) {
            return rows.stream().map(row -> row.getValue("graph")).toList();
        }
    }

    record ReadScope(Repository repository, List<String> graphs) {
        SparqlDatasetService.CappedSparqlResult select(String query, int timeout, int rows, long bytes) {
            try (var conn = repository.getConnection()) {
                return GraphStatementOps.selectCapped(conn, query, graphs, timeout, rows, bytes);
            }
        }
    }

    static final class ScopeUnavailable extends RuntimeException {
        ScopeUnavailable() {}
        ScopeUnavailable(Throwable cause) { super(cause); }
    }

    private static HealthReportService.ReportError absentSnapshot() {
        return new HealthReportService.ReportError(409, "PR_SNAPSHOT_UNAVAILABLE", "UNAVAILABLE",
                "This pull request has no available frozen health report baseline.", null);
    }

    record Target(String user, String revision, Path baseline) {}
}
