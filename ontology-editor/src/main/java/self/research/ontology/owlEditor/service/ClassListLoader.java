package self.research.ontology.owlEditor.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import self.research.ontology.common.admission.WorkKind;
import self.research.ontology.owlEditor.dto.ClassListPage;
import self.research.ontology.owlEditor.dto.OntologyDto;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executor;
import java.util.function.Consumer;
import java.util.function.Supplier;

final class ClassListLoader {

    private static final Logger log = LoggerFactory.getLogger(ClassListLoader.class);
    private static final int ROWS_PER_CLASS = 8;
    private static final long MOST_TREE_ROWS = 400_000;
    private static final int ROWS_PER_TREE_LINE = 4;
    private static final int SMALL_FILL = 200;

    private final ClassListReader reader;
    private final ClassSetExpressionReader expressions;
    private final Map<String, CompletableFuture<ClassListPage>> published = new ConcurrentHashMap<>();
    private volatile HeavyWorkAdmission heavyWork = HeavyWorkAdmission.disabled();
    private volatile MainGraphRevisionService revisions;

    ClassListLoader(SparqlDatasetService datasetService) {
        this(datasetService, new ClassListReader(datasetService));
    }

    ClassListLoader(SparqlDatasetService datasetService, ClassListReader reader) {
        this.reader = reader;
        this.expressions = new ClassSetExpressionReader(datasetService);
    }

    void useGuards(HeavyWorkAdmission heavyWork, MainGraphRevisionService revisions) {
        this.heavyWork = heavyWork;
        this.revisions = revisions;
    }

    ClassListPage load(String projectId, int limit, Executor executor, Consumer<List<OntologyDto.TreeNode>> relations) {
        if (SparqlQueryContext.wantsDraft()) {
            return loadNow(projectId, limit, executor, relations);
        }
        String key = limit + " " + projectId;
        CompletableFuture<ClassListPage> mine = new CompletableFuture<>();
        CompletableFuture<ClassListPage> running = published.putIfAbsent(key, mine);
        if (running != null) {
            return joined(running, () -> loadNow(projectId, limit, executor, relations));
        }
        try {
            ClassListPage page = loadNow(projectId, limit, executor, relations);
            mine.complete(page);
            return page;
        } catch (RuntimeException | Error e) {
            mine.completeExceptionally(e);
            throw e;
        } finally {
            published.remove(key, mine);
        }
    }

    ClassTree loadTree(String projectId, Executor executor) {
        long start = System.currentTimeMillis();
        long rows = reader.countTreeLines(projectId, MOST_TREE_ROWS / ROWS_PER_TREE_LINE) * ROWS_PER_TREE_LINE;
        if (rows < MOST_TREE_ROWS) {
            rows += reader.countLabels(projectId, MOST_TREE_ROWS - rows);
        }
        try (HeavyWorkAdmission.Hold ignored = heavyWork.admit(SparqlQueryContext.getUserId(), WorkKind.SPARQL_QUERY,
                heavyWork.estimates().sparqlRows(rows))) {
            ClassTree tree = reader.readTree(projectId, executor);
            log.info("[PERF] Read the class tree with {} of {} classes in {}ms for project {}", tree.size(), tree.total(),
                    System.currentTimeMillis() - start, projectId);
            return tree;
        }
    }

    void fill(String projectId, List<OntologyDto.TreeNode> nodes, Executor executor, Consumer<List<OntologyDto.TreeNode>> relations) {
        try (HeavyWorkAdmission.Hold ignored = nodes.size() <= SMALL_FILL ? HeavyWorkAdmission.Hold.NONE
                : heavyWork.admit(SparqlQueryContext.getUserId(), WorkKind.SPARQL_QUERY,
                heavyWork.estimates().sparqlRows((long) nodes.size() * ROWS_PER_CLASS))) {
            reader.fill(projectId, nodes, executor, relations);
            Map<String, OntologyDto.TreeNode> byId = new LinkedHashMap<>();
            nodes.forEach(node -> byId.put(node.getId(), node));
            expressions.addTo(projectId, byId);
        }
    }

    private static ClassListPage joined(CompletableFuture<ClassListPage> running, Supplier<ClassListPage> ownLoad) {
        try {
            return running.join();
        } catch (CompletionException e) {
            if (e.getCause() instanceof BusyException) {
                return ownLoad.get();
            }
            throw e.getCause() instanceof RuntimeException cause ? cause : e;
        }
    }

    private ClassListPage loadNow(String projectId, int limit, Executor executor,
                                  Consumer<List<OntologyDto.TreeNode>> relations) {
        long start = System.currentTimeMillis();
        long rows = (long) Math.max(1, Math.min(ClassListReader.MAX_CLASSES, limit)) * ROWS_PER_CLASS;
        try (HeavyWorkAdmission.Hold ignored = heavyWork.admit(SparqlQueryContext.getUserId(), WorkKind.SPARQL_QUERY,
                heavyWork.estimates().sparqlRows(rows))) {
            for (int attempt = 0; attempt < 2; attempt++) {
                long before = revision(projectId);
                ClassListPage page = reader.read(projectId, limit, executor, relations);
                Map<String, OntologyDto.TreeNode> byId = new LinkedHashMap<>();
                page.classes().forEach(node -> byId.put(node.getId(), node));
                expressions.addTo(projectId, byId);
                if (revision(projectId) == before) {
                    log.info("[PERF] Loaded {} of {} classes in {}ms for project {}", page.classes().size(), page.total(),
                            System.currentTimeMillis() - start, projectId);
                    return page;
                }
            }
        }
        throw new IllegalStateException("The ontology kept changing while its classes were loading");
    }

    private long revision(String projectId) {
        return revisions == null ? 0 : revisions.getRevision(projectId);
    }
}
