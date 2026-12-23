package self.research.ontology.owlEditor.service;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import self.research.ontology.common.admission.ReservationLedger;
import self.research.ontology.owlEditor.dto.OntologyDto;
import self.research.ontology.owlEditor.service.infer.InferenceSource;
import self.research.ontology.owlEditor.util.SparqlSafety;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;

@Service
public class GraphTreeService {

    private static final Logger log = LoggerFactory.getLogger(GraphTreeService.class);
    private static final String PUBLIC = "public";

    public static final int FIRST_CLASSES = 35;
    public static final int PER_CLICK = 20;
    public static final int MAX_PER_CLICK = 200;
    public static final int MAX_NAMED = 500;

    public record Start(long total, String revision, List<OntologyDto.TreeNode> classes, List<ClassTree.Branch> branches) {
    }

    public record Page(String parent, int offset, int total, String revision, List<OntologyDto.TreeNode> classes) {
    }

    public record Named(String revision, List<OntologyDto.TreeNode> classes, List<ClassTree.Branch> branches, List<String> missing) {
    }

    private record View(ClassTree tree, String revision, Function<List<OntologyDto.TreeNode>, List<OntologyDto.TreeNode>> fill) {
    }

    private final OntologyQueryService queries;
    private final SparqlDatasetService datasets;
    private final InferenceSource revisions;
    private final DesktopClassTree desktop;
    private final Set<String> waiting = ConcurrentHashMap.newKeySet();
    private final ExecutorService refresher = new ThreadPoolExecutor(0, 1, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<>(50),
            task -> {
                Thread thread = new Thread(task, "graph-tree-refresh");
                thread.setDaemon(true);
                return thread;
            });
    private final ClassTreeCache trees = new ClassTreeCache(ClassTreeCache.MAX_BYTES);

    @Autowired
    public GraphTreeService(OntologyQueryService queries, SparqlDatasetService datasets, InferenceSource revisions,
                            Optional<DesktopClassTree> desktop) {
        this.queries = queries;
        this.datasets = datasets;
        this.revisions = revisions;
        this.desktop = desktop.orElse(null);
    }

    @Autowired(required = false)
    void setCapacityLedger(ReservationLedger ledger) {
        trees.bindAccount(ledger.cacheAccount("graphClassTrees"));
    }

    public Start start(String projectId, boolean inMemory) {
        View view = view(projectId, inMemory);
        ClassTree.Start first = view.tree().start(FIRST_CLASSES, PER_CLICK);
        return new Start(view.tree().total(), view.revision(), details(view, first.classes()), first.branches());
    }

    public Page branch(String projectId, boolean inMemory, String parent, int offset, int limit) {
        requireSafe(parent);
        View view = view(projectId, inMemory);
        int from = Math.max(0, offset);
        List<String> shown = view.tree().children(parent, from, Math.min(MAX_PER_CLICK, Math.max(1, limit)));
        return new Page(parent, from, view.tree().childCount(parent), view.revision(), details(view, shown));
    }

    public Named named(String projectId, boolean inMemory, List<String> iris, boolean withPaths) {
        iris.forEach(GraphTreeService::requireSafe);
        View view = view(projectId, inMemory);
        ClassTree tree = view.tree();
        LinkedHashSet<String> found = new LinkedHashSet<>();
        List<String> missing = new ArrayList<>();
        for (String iri : new LinkedHashSet<>(iris)) {
            if (!tree.contains(iri)) {
                missing.add(iri);
            } else if (withPaths) {
                found.addAll(tree.pathFromTop(iri));
            } else {
                found.add(iri);
            }
        }
        List<ClassTree.Branch> branches = found.stream().filter(iri -> tree.childCount(iri) > 0)
                .map(iri -> new ClassTree.Branch(iri, 0, tree.childCount(iri))).toList();
        return new Named(view.revision(), details(view, found), branches, missing);
    }

    private static void requireSafe(String iri) {
        if (iri == null || iri.isBlank() || !SparqlSafety.isSafeIri(iri)) {
            throw new IllegalArgumentException("That is not a valid class address");
        }
    }

    private View view(String projectId, boolean inMemory) {
        if (inMemory) {
            DesktopClassTree.Version version = desktop.version(projectId);
            ClassTreeCache.Scope scope = new ClassTreeCache.Scope(projectId, "memory");
            ClassTree tree = trees.get(scope, version.revision(), () -> {
                ClassTree read = version.read();
                if (version.revision().equals(desktop.version(projectId).revision())) {
                    trees.put(scope, version.revision(), read);
                }
                return read;
            });
            return new View(tree, version.revision(), version::fill);
        }
        Source source = source(projectId);
        ClassTree tree = trees.get(source.scope(), source.revision(), () -> load(projectId, source));
        return new View(tree, source.revision(), nodes -> {
            queries.fillClasses(projectId, nodes);
            return nodes;
        });
    }

    @EventListener
    public void onMainGraphChanged(MainGraphRevisionService.MainGraphChanged event) {
        String projectId = event.projectId();
        if (trees.holds(new ClassTreeCache.Scope(projectId, PUBLIC)) && waiting.add(projectId)) {
            try {
                refresher.execute(() -> refresh(projectId));
            } catch (RejectedExecutionException e) {
                waiting.remove(projectId);
            }
        }
    }

    private void refresh(String projectId) {
        waiting.remove(projectId);
        try {
            Source source = source(projectId);
            trees.get(source.scope(), source.revision(), () -> load(projectId, source));
        } catch (RuntimeException e) {
            log.info("The class tree of project {} will be read on the next click instead: {}", projectId, e.getMessage());
        }
    }

    @PreDestroy
    void stop() {
        refresher.shutdownNow();
    }

    private record Source(ClassTreeCache.Scope scope, String revision) {
    }

    private ClassTree load(String projectId, Source source) {
        ClassTree tree = queries.classTree(projectId);
        if (source(projectId).equals(source)) {
            trees.put(source.scope(), source.revision(), tree);
        }
        return tree;
    }

    private Source source(String projectId) {
        String userId = SparqlQueryContext.getUserId();
        String mainGraph = datasets.getGraphUri(projectId);
        boolean draft = !mainGraph.equals(datasets.editableReadGraphUri(projectId));
        SparqlQueryScope scope = draft ? SparqlQueryScope.draftScope(projectId, userId)
                : SparqlQueryScope.publicScope(projectId, mainGraph, List.of());
        return new Source(new ClassTreeCache.Scope(projectId, draft ? "draft:" + userId : PUBLIC), revisions.revision(scope, userId)
                + "." + datasets.getPublicReadStamp(projectId));
    }

    private static List<OntologyDto.TreeNode> details(View view, Collection<String> iris) {
        ClassTree tree = view.tree();
        List<OntologyDto.TreeNode> nodes = new ArrayList<>(iris.size());
        for (String iri : iris) {
            OntologyDto.TreeNode node = new OntologyDto.TreeNode();
            node.setId(iri);
            node.setLabel(tree.label(iri));
            node.setDescription("");
            nodes.add(node);
        }
        List<OntologyDto.TreeNode> filled = nodes.isEmpty() ? nodes : view.fill().apply(nodes);
        for (OntologyDto.TreeNode node : filled) {
            int below = tree.childCount(node.getId());
            node.setHasChildren(below > 0);
            node.setChildCount(below);
            node.setDeprecated(tree.isDeprecated(node.getId()) ? Boolean.TRUE : null);
        }
        return filled;
    }
}
