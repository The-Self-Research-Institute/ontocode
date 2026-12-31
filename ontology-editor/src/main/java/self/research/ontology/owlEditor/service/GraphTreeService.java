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
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;

@Service
public class GraphTreeService {

    private static final Logger log = LoggerFactory.getLogger(GraphTreeService.class);
    private static final String PUBLIC = "public";
    private static final String STARTED = Long.toString(System.currentTimeMillis(), Character.MAX_RADIX);

    public static final int FIRST_CLASSES = 35;
    public static final int PER_CLICK = 20;
    public static final int MAX_PER_CLICK = 200;
    public static final int MAX_NAMED = 500;
    static final int MAX_WITH_PATHS = 2_000;
    private static final long QUIET_MILLIS = 1_500;
    private static final long LONGEST_WAIT_MILLIS = 10_000;
    private static final long WATCHED_MILLIS = 10 * 60 * 1_000L;

    public record Start(long total, String revision, List<OntologyDto.TreeNode> classes, List<ClassTree.Branch> branches,
                        boolean outline) {
    }

    public record Page(String parent, int offset, int total, String revision, List<OntologyDto.TreeNode> classes) {
    }

    public record Named(String revision, List<OntologyDto.TreeNode> classes, List<ClassTree.Branch> branches, List<String> missing,
                        List<String> notReturned) {
    }

    private record View(ClassTree tree, String revision, Function<List<OntologyDto.TreeNode>, List<OntologyDto.TreeNode>> fill) {
    }

    private final OntologyQueryService queries;
    private final SparqlDatasetService datasets;
    private final InferenceSource revisions;
    private final DesktopClassTree desktop;
    private final Map<String, Planned> waiting = new ConcurrentHashMap<>();
    private volatile long quietMillis = QUIET_MILLIS;
    private volatile long watchedMillis = WATCHED_MILLIS;
    private final ScheduledExecutorService refresher = Executors.newSingleThreadScheduledExecutor(task -> {
        Thread thread = new Thread(task, "graph-tree-refresh");
        thread.setDaemon(true);
        return thread;
    });
    private final ClassTreeCache trees;

    @Autowired
    public GraphTreeService(OntologyQueryService queries, SparqlDatasetService datasets, InferenceSource revisions,
                            Optional<DesktopClassTree> desktop) {
        this(queries, datasets, revisions, desktop, ClassTreeCache.forHeap(Runtime.getRuntime().maxMemory()));
    }

    GraphTreeService(OntologyQueryService queries, SparqlDatasetService datasets, InferenceSource revisions,
                     Optional<DesktopClassTree> desktop, ClassTreeCache trees) {
        this.queries = queries;
        this.datasets = datasets;
        this.revisions = revisions;
        this.desktop = desktop.orElse(null);
        this.trees = trees;
    }

    @Autowired(required = false)
    void setCapacityLedger(ReservationLedger ledger) {
        trees.bindAccount(ledger.cacheAccount("graphClassTrees"));
    }

    public Start start(String projectId, boolean inMemory) {
        View view = view(projectId, inMemory);
        ClassTree.Start first = view.tree().start(FIRST_CLASSES, PER_CLICK);
        return new Start(view.tree().total(), view.revision(), details(view, first.classes()), first.branches(),
                trees.canHold(view.tree()));
    }

    public Page branch(String projectId, boolean inMemory, String parent, int offset, int limit) {
        requireSafe(parent);
        View view = view(projectId, inMemory);
        int from = Math.max(0, offset);
        List<String> shown = view.tree().children(parent, from, Math.min(MAX_PER_CLICK, Math.max(1, limit)));
        return new Page(parent, from, view.tree().childCount(parent), view.revision(), details(view, shown));
    }

    public Named named(String projectId, boolean inMemory, List<String> iris, boolean withPaths) {
        View view = view(projectId, inMemory);
        ClassTree tree = view.tree();
        LinkedHashSet<String> found = new LinkedHashSet<>();
        List<String> missing = new ArrayList<>();
        List<String> notReturned = new ArrayList<>();
        for (String iri : new LinkedHashSet<>(iris)) {
            if (iri == null || !SparqlSafety.isSafeIri(iri) || !tree.contains(iri)) {
                missing.add(iri);
                continue;
            }
            List<String> wanted = withPaths ? tree.pathFromTop(iri) : List.of(iri);
            long added = wanted.stream().filter(step -> !found.contains(step)).count();
            if (found.size() + added <= MAX_WITH_PATHS) {
                found.addAll(wanted);
            } else if (found.isEmpty()) {
                found.add(iri);
            } else {
                notReturned.add(iri);
            }
        }
        List<ClassTree.Branch> branches = found.stream().filter(iri -> tree.childCount(iri) > 0)
                .map(iri -> new ClassTree.Branch(iri, 0, tree.childCount(iri))).toList();
        return new Named(view.revision(), details(view, found), branches, missing, notReturned);
    }

    public ClassOutlinePages.Page outline(String projectId, boolean inMemory, String revision, String rows, boolean withTops) {
        View view = keptView(projectId, inMemory, revision);
        return ClassOutlinePages.page(view.tree(), view.revision(), rows, withTops);
    }

    public ClassOutlinePages.Shape outlineShape(String projectId, boolean inMemory, String revision) {
        View view = keptView(projectId, inMemory, revision);
        return ClassOutlinePages.shape(view.tree(), view.revision());
    }

    public ClassOutlinePages.Matches outlineFind(String projectId, boolean inMemory, String revision, String text, int ids) {
        View view = keptView(projectId, inMemory, revision);
        return ClassOutlinePages.find(view.tree(), view.revision(), text, ids);
    }

    public ClassOutlinePages.Places outlinePlaces(String projectId, boolean inMemory, String revision, List<ClassOutlinePages.Wanted> wanted) {
        View view = keptView(projectId, inMemory, revision);
        return ClassOutlinePages.places(view.tree(), view.revision(), wanted);
    }

    public ClassOutlinePages.Names outlineNames(String projectId, boolean inMemory, String revision, String id) {
        requireSafe(id);
        View view = keptView(projectId, inMemory, revision);
        return ClassOutlinePages.names(view.tree(), view.revision(), id, ClassOutlinePages.MAX_NAMES);
    }

    private View keptView(String projectId, boolean inMemory, String revision) {
        ClassTreeCache.Scope scope = inMemory ? memoryScope(projectId) : scope(projectId);
        ClassTree seen = revision == null ? null : trees.cached(scope, revision);
        if (seen != null) {
            trees.viewed(scope);
            return new View(seen, revision, nodes -> nodes);
        }
        View view = view(projectId, inMemory);
        if (!trees.canHold(view.tree())) {
            throw new TreeTooLargeException();
        }
        return view;
    }

    private static void requireSafe(String iri) {
        if (iri == null || iri.isBlank() || !SparqlSafety.isSafeIri(iri)) {
            throw new IllegalArgumentException("That is not a valid class address");
        }
    }

    private View view(String projectId, boolean inMemory) {
        if (inMemory) {
            DesktopClassTree.Version version = desktop.version(projectId);
            ClassTreeCache.Scope scope = memoryScope(projectId);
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
        trees.viewed(source.scope());
        return new View(tree, source.revision(), nodes -> {
            queries.fillClasses(projectId, nodes);
            return nodes;
        });
    }

    @EventListener
    public void onMainGraphChanged(MainGraphRevisionService.MainGraphChanged event) {
        String projectId = event.projectId();
        if (!trees.viewedWithin(new ClassTreeCache.Scope(projectId, PUBLIC), watchedMillis)) {
            return;
        }
        waiting.compute(projectId, (id, planned) -> {
            long now = System.currentTimeMillis();
            long first = planned == null ? now : planned.firstEdit();
            if (planned != null) {
                planned.run().cancel(false);
            }
            long delay = Math.max(0, Math.min(quietMillis, first + LONGEST_WAIT_MILLIS - now));
            try {
                return new Planned(first, refresher.schedule(() -> refresh(projectId), delay, TimeUnit.MILLISECONDS));
            } catch (RejectedExecutionException e) {
                return null;
            }
        });
    }

    private record Planned(long firstEdit, ScheduledFuture<?> run) {
    }

    void setQuietMillis(long millis) {
        quietMillis = millis;
    }

    void setWatchedMillis(long millis) {
        watchedMillis = millis;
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
        String heldBefore = trees.heldRevision(source.scope());
        ClassTree tree = readOnlyFrom(source, projectId);
        boolean isNewest = source(projectId).equals(source);
        if (isNewest || Objects.equals(heldBefore, trees.heldRevision(source.scope()))) {
            trees.put(source.scope(), source.revision(), tree);
        }
        return tree;
    }

    private ClassTree readOnlyFrom(Source source, String projectId) {
        boolean wantsDraft = SparqlQueryContext.wantsDraft();
        if (PUBLIC.equals(source.scope().owner())) {
            SparqlQueryContext.setWantsDraft(false);
        }
        try {
            return queries.classTree(projectId);
        } finally {
            SparqlQueryContext.setWantsDraft(wantsDraft);
        }
    }

    private static ClassTreeCache.Scope memoryScope(String projectId) {
        return new ClassTreeCache.Scope(projectId, "memory");
    }

    private ClassTreeCache.Scope scope(String projectId) {
        boolean draft = !datasets.getGraphUri(projectId).equals(datasets.editableReadGraphUri(projectId));
        return new ClassTreeCache.Scope(projectId, draft ? "draft:" + SparqlQueryContext.getUserId() : PUBLIC);
    }

    private Source source(String projectId) {
        String userId = SparqlQueryContext.getUserId();
        ClassTreeCache.Scope owned = scope(projectId);
        SparqlQueryScope read = PUBLIC.equals(owned.owner())
                ? SparqlQueryScope.publicScope(projectId, datasets.getGraphUri(projectId), List.of())
                : SparqlQueryScope.draftScope(projectId, userId);
        return new Source(owned, String.join(".", revisions.revision(read, userId),
                Long.toString(datasets.getPublicReadStamp(projectId)), STARTED));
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
