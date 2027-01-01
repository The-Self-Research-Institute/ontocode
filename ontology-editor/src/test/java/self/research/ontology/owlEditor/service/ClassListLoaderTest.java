package self.research.ontology.owlEditor.service;

import org.apache.jena.query.QueryFactory;
import org.apache.jena.sparql.algebra.Algebra;
import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import self.research.ontology.common.admission.Estimates;
import self.research.ontology.common.admission.RefusalReason;
import self.research.ontology.owlEditor.dto.ClassListPage;
import self.research.ontology.owlEditor.dto.OntologyDto.TreeNode;

import java.io.StringReader;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

class ClassListLoaderTest {

    private static final String P = "p";
    private static final String HEADER = "@prefix owl: <http://www.w3.org/2002/07/owl#> .\n"
            + "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n@prefix : <http://ex/> .\n";

    private final SailRepository repo = new SailRepository(new MemoryStore());
    private final SparqlDatasetService data = Mockito.mock(SparqlDatasetService.class);
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private final AtomicInteger reads = new AtomicInteger();
    private volatile Supplier<RuntimeException> failure = () -> null;

    @BeforeEach
    void setUp() {
        repo.init();
        when(data.execSelectInProjectGraph(Mockito.eq(P), anyString())).thenAnswer(inv -> {
            reads.incrementAndGet();
            RuntimeException problem = failure.get();
            if (problem != null) {
                throw problem;
            }
            return select(inv.getArgument(1));
        });
    }

    @AfterEach
    void tearDown() {
        SparqlQueryContext.clear();
        pool.shutdownNow();
        repo.shutDown();
    }

    private void add(String turtle) throws Exception {
        try (RepositoryConnection c = repo.getConnection()) {
            c.add(new StringReader(HEADER + turtle), "", RDFFormat.TURTLE);
        }
    }

    private TupleQueryResult select(String query) {
        org.apache.jena.query.QueryFactory.create(query);
        try (RepositoryConnection c = repo.getConnection(); TupleQueryResult rows = c.prepareTupleQuery(query).evaluate()) {
            return new SimpleTupleQueryResult(rows.getBindingNames(), QueryResults.asList(rows));
        }
    }

    private static String classes(int count) {
        StringBuilder out = new StringBuilder(":P1 a owl:Class . :P2 a owl:Class . :P3 a owl:Class .\n");
        for (int i = 10; i < 10 + count; i++) {
            out.append(":C").append(i).append(" a owl:Class ; rdfs:label \"c").append(i)
                    .append("\" ; rdfs:subClassOf :P1 , :P2 , :P3 .\n");
        }
        return out.toString();
    }

    private ClassListPage load(ClassListLoader loader, int limit) {
        return loader.load(P, limit, pool, nodes -> { });
    }

    @Test
    void theLimitCountsClassesAndTheTotalIsReported() throws Exception {
        add(classes(20));

        ClassListPage page = load(new ClassListLoader(data), 10);

        assertEquals(10, page.classes().size());
        assertEquals(23, page.total());
        assertTrue(page.truncated());
        assertTrue(page.classes().stream().allMatch(node -> node.getSubClassOf().size() == 3));
        assertEquals(List.of("c10", "c11"), page.classes().stream().limit(2).map(TreeNode::getLabel).toList());
        assertEquals(Set.of("success", "classes", "total", "truncated"), page.toResponse().keySet());
    }

    @Test
    void aCompleteListSaysSo() throws Exception {
        add(classes(5));

        ClassListPage page = load(new ClassListLoader(data), 1000);

        assertEquals(8, page.total());
        assertFalse(page.truncated());
    }

    @Test
    void anEmptyOntologyGivesAnEmptyList() {
        ClassListPage page = load(new ClassListLoader(data), 1000);

        assertTrue(page.classes().isEmpty());
        assertEquals(0, page.total());
    }

    @Test
    void aHugeOntologyIsCutShortButKeepsTheTrueTotal() throws Exception {
        add(classes(40));

        ClassListPage page = new ClassListReader(data, 12).read(P, 1000, pool, nodes -> { });

        assertEquals(43, page.total());
        assertTrue(page.truncated());
        assertTrue(page.classes().size() < 43);
    }

    private static String translated(int classes, int languages) {
        StringBuilder out = new StringBuilder();
        for (int c = 0; c < classes; c++) {
            for (int l = 0; l < languages; l++) {
                out.append(":T").append(c).append(" a owl:Class ; rdfs:label \"name ").append(c).append(" in ").append(l)
                        .append("\"@l").append((char) ('a' + l)).append(" .\n");
            }
            out.append(":T").append(c).append(" rdfs:label \"name ").append(c).append("\"@en .\n");
        }
        return out.toString();
    }

    @Test
    void noClassIsMissingWhenEveryClassHasNamesInManyLanguages() throws Exception {
        add(translated(30, 9));

        ClassListPage page = new ClassListReader(data, 40).read(P, 1000, pool, nodes -> { });
        ClassTree tree = new ClassListReader(data, 40).readTree(P, pool);

        assertEquals(30, page.classes().size());
        assertEquals(30, page.total());
        assertFalse(page.truncated());
        assertEquals(30, tree.size());
        assertFalse(tree.hasAllNames());
        for (int c = 0; c < 30; c++) {
            assertEquals("name " + c, tree.label("http://ex/T" + c));
        }
    }

    @Test
    void theQuestionsForTheClassListNeverReadTheWholeGraphFirst() throws Exception {
        add(translated(30, 9));
        List<String> asked = new ArrayList<>();
        when(data.execSelectInProjectGraph(Mockito.eq(P), anyString())).thenAnswer(inv -> {
            synchronized (asked) {
                asked.add(inv.getArgument(1));
            }
            return select(inv.getArgument(1));
        });

        new ClassListLoader(data, new ClassListReader(data, 40)).loadTree(P, pool);

        for (String question : asked) {
            String plan = Algebra.optimize(Algebra.compile(QueryFactory.create(question))).toString();
            assertFalse(plan.contains("(leftjoin") || plan.contains("(join"), plan);
        }
    }

    @Test
    void theOtherNamesOfIndividualsDoNotUseUpTheRoomForThoseOfClasses() throws Exception {
        String skos = "<http://www.w3.org/2004/02/skos/core#altLabel>";
        String individuals = IntStream.range(0, 100).mapToObj(i -> ":thing" + i + " " + skos + " \"sort five " + i + "\" . ")
                .collect(Collectors.joining());
        add(individuals + ":Kind a owl:Class ; " + skos + " \"the fifth sort\" .");

        ClassTree tree = new ClassListReader(data, 60).readTree(P, pool);

        assertTrue(tree.hasAllNames());
    }

    @Test
    void anUnusableAddressDoesNotBreakTheList() throws Exception {
        add(":Good a owl:Class ; rdfs:label \"Good\" .");
        try (RepositoryConnection c = repo.getConnection()) {
            var vf = c.getValueFactory();
            c.add(vf.createIRI("http://ex/bad name"), org.eclipse.rdf4j.model.vocabulary.RDF.TYPE, org.eclipse.rdf4j.model.vocabulary.OWL.CLASS);
        }

        assertEquals(2, load(new ClassListLoader(data), 1000).classes().size());
    }

    @Test
    void everyQueryRunsWithTheCallersDraftSetting() throws Exception {
        add(classes(3));
        Map<String, Integer> seen = new ConcurrentHashMap<>();
        failure = () -> {
            seen.merge(SparqlQueryContext.getUserId() + ":" + SparqlQueryContext.wantsDraft(), 1, Integer::sum);
            return null;
        };
        SparqlQueryContext.setUserId("alice");
        SparqlQueryContext.setWantsDraft(true);

        load(new ClassListLoader(data), 1000);

        assertEquals(Set.of("alice:true"), seen.keySet());
    }

    @Test
    void anEditDuringLoadingIsReadAgain() throws Exception {
        add(classes(3));
        MainGraphRevisionService revisions = Mockito.mock(MainGraphRevisionService.class);
        when(revisions.getRevision(P)).thenReturn(1L, 2L, 2L, 2L);
        ClassListLoader loader = new ClassListLoader(data);
        load(loader, 1000);
        int oneLoad = reads.getAndSet(0);
        loader.useGuards(HeavyWorkAdmission.disabled(), revisions);

        assertEquals(6, load(loader, 1000).classes().size());
        assertEquals(2 * oneLoad, reads.get());
    }

    @Test
    void constantEditsEndWithAnErrorInsteadOfAMixedList() throws Exception {
        add(classes(3));
        AtomicInteger revision = new AtomicInteger();
        MainGraphRevisionService revisions = Mockito.mock(MainGraphRevisionService.class);
        when(revisions.getRevision(P)).thenAnswer(inv -> (long) revision.incrementAndGet());
        ClassListLoader loader = new ClassListLoader(data);
        loader.useGuards(HeavyWorkAdmission.disabled(), revisions);

        assertThrows(IllegalStateException.class, () -> load(loader, 1000));
    }

    @Test
    void aFailedQueryFailsTheLoadAndFreesItsPlaceInTheWaitingLine() throws Exception {
        add(classes(3));
        RuntimeException broken = new IllegalStateException("database stopped");
        failure = () -> broken;
        AtomicInteger open = new AtomicInteger();
        HeavyWorkAdmission admission = Mockito.mock(HeavyWorkAdmission.class);
        when(admission.estimates()).thenReturn(new Estimates());
        when(admission.admit(any(), any(), anyLong())).thenAnswer(inv -> {
            open.incrementAndGet();
            return new HeavyWorkAdmission.Hold() {
                @Override
                public void close() {
                    open.decrementAndGet();
                }

                @Override
                public long bytes() {
                    return 1;
                }
            };
        });
        ClassListLoader loader = new ClassListLoader(data);
        loader.useGuards(admission, null);

        assertSame(broken, assertThrows(IllegalStateException.class, () -> load(loader, 1000)));
        assertEquals(0, open.get());
        Mockito.verify(admission).admit(any(), any(), anyLong());
    }

    @Test
    void aBusyServerRefusesBeforeReadingAnything() {
        HeavyWorkAdmission admission = Mockito.mock(HeavyWorkAdmission.class);
        when(admission.estimates()).thenReturn(new Estimates());
        when(admission.admit(any(), any(), anyLong())).thenThrow(new BusyException(RefusalReason.OVER_CAPACITY, "busy", 1000));
        ClassListLoader loader = new ClassListLoader(data);
        loader.useGuards(admission, null);

        assertThrows(BusyException.class, () -> load(loader, 1000));
        assertEquals(0, reads.get());
    }

    @Test
    void theTreeReservesMemoryForItsOwnSizeAndNeverMoreThanForALargeOntology() throws Exception {
        List<Long> reserved = new ArrayList<>();
        HeavyWorkAdmission admission = Mockito.mock(HeavyWorkAdmission.class);
        when(admission.estimates()).thenReturn(new Estimates());
        when(admission.admit(any(), any(), anyLong())).thenAnswer(inv -> {
            reserved.add(inv.getArgument(2));
            return HeavyWorkAdmission.Hold.NONE;
        });
        ClassListLoader loader = new ClassListLoader(data);
        loader.useGuards(admission, null);
        add(classes(300));

        assertEquals(303, loader.loadTree(P, pool).total());
        add(classes(25_000));
        loader.loadTree(P, pool);

        assertEquals(List.of(new Estimates().sparqlRows((303 + 300 * 3) * 4 + 300), new Estimates().sparqlRows(400_000)), reserved);
    }

    @Test
    void theTreeReservesMemoryForNamesInManyLanguages() throws Exception {
        AtomicInteger rowsRead = new AtomicInteger();
        when(data.execSelectInProjectGraph(Mockito.eq(P), anyString())).thenAnswer(inv -> {
            List<org.eclipse.rdf4j.query.BindingSet> rows = QueryResults.asList(select(inv.getArgument(1)));
            rowsRead.addAndGet(rows.size());
            return new SimpleTupleQueryResult(List.of("c", "text", "parent", "n"), rows);
        });
        List<Long> reserved = new ArrayList<>();
        HeavyWorkAdmission admission = Mockito.mock(HeavyWorkAdmission.class);
        when(admission.estimates()).thenReturn(new Estimates());
        when(admission.admit(any(), any(), anyLong())).thenAnswer(inv -> {
            reserved.add(inv.getArgument(2));
            return HeavyWorkAdmission.Hold.NONE;
        });
        ClassListLoader loader = new ClassListLoader(data);
        loader.useGuards(admission, null);
        add(translated(200, 20));

        loader.loadTree(P, pool);

        assertTrue(reserved.get(0) >= new Estimates().sparqlRows(rowsRead.get()), reserved + " for " + rowsRead.get() + " rows");
    }

    private List<ClassListPage> loadTogether(ClassListLoader loader, boolean draft) throws Exception {
        CountDownLatch bothStarted = new CountDownLatch(1);
        AtomicInteger started = new AtomicInteger();
        failure = () -> {
            started.incrementAndGet();
            try {
                bothStarted.await(5, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            return null;
        };
        ExecutorService users = Executors.newFixedThreadPool(2);
        try {
            List<Future<ClassListPage>> both = new ArrayList<>();
            for (String user : List.of("alice", "bob")) {
                both.add(users.submit(() -> {
                    SparqlQueryContext.setUserId(user);
                    SparqlQueryContext.setWantsDraft(draft);
                    return load(loader, 1000);
                }));
                int already = both.size();
                for (int i = 0; i < 100 && started.get() < (draft ? already : 1); i++) {
                    Thread.sleep(10);
                }
            }
            Thread.sleep(100);
            bothStarted.countDown();
            return List.of(both.get(0).get(10, TimeUnit.SECONDS), both.get(1).get(10, TimeUnit.SECONDS));
        } finally {
            users.shutdownNow();
        }
    }

    @Test
    void usersOfTheSamePublishedOntologyShareOneLoad() throws Exception {
        add(classes(3));

        List<ClassListPage> pages = loadTogether(new ClassListLoader(data), false);

        assertSame(pages.get(0), pages.get(1));
    }

    @Test
    void draftsNeverShareALoad() throws Exception {
        add(classes(3));

        List<ClassListPage> pages = loadTogether(new ClassListLoader(data), true);

        assertNotSame(pages.get(0), pages.get(1));
        assertEquals(6, pages.get(1).classes().size());
    }

    @Test
    void aLoadAfterAFailureStartsFresh() throws Exception {
        add(classes(3));
        ClassListLoader loader = new ClassListLoader(data);
        failure = () -> new IllegalStateException("database stopped");
        assertThrows(IllegalStateException.class, () -> load(loader, 1000));
        failure = () -> null;

        assertEquals(6, load(loader, 1000).classes().size());
    }

    @Test
    void restrictionsOfDifferentClassesStayApart() throws Exception {
        add(":p a owl:ObjectProperty . :A a owl:Class ; rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :B ] .\n"
                + ":B a owl:Class ; rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:allValuesFrom :A ] .");

        Map<String, String> types = load(new ClassListLoader(data), 1000).classes().stream()
                .collect(Collectors.toMap(TreeNode::getLabel, node -> node.getRestrictions().get(0).get("restrictionType")));

        assertEquals(Map.of("A", "some", "B", "only"), types);
    }
}
