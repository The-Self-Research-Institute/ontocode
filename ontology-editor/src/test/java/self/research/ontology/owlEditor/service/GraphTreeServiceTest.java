package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQuery;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.query.impl.IteratingTupleQueryResult;
import org.eclipse.rdf4j.query.impl.SimpleDataset;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.dto.OntologyDto.TreeNode;
import self.research.ontology.owlEditor.service.infer.InferenceSource;

import java.io.StringReader;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class GraphTreeServiceTest {

    private static final String P = "p1";
    private static final String NS = "http://ex/";
    private static final String PREFIXES = "@prefix : <http://ex/> . @prefix owl: <http://www.w3.org/2002/07/owl#> . "
            + "@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> . @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> . ";

    private final SailRepository repo = new SailRepository(new MemoryStore());
    private final Map<String, Long> versions = new ConcurrentHashMap<>();
    private final AtomicInteger reads = new AtomicInteger();
    private volatile Runnable whileReading = () -> { };
    private volatile boolean draftReady = true;
    private final SparqlDatasetService data = mock(SparqlDatasetService.class);
    private OntologyQueryService queries;
    private GraphTreeService graphs;

    @BeforeEach
    void open() {
        when(data.getGraphUri(P)).thenReturn(SparqlGraphUris.mainProjectGraph(P));
        when(data.editableReadGraphUri(P)).thenAnswer(call -> graph());
        when(data.execSelect(anyString(), anyString())).thenAnswer(call -> select(call.getArgument(1)));
        when(data.execSelectInProjectGraph(anyString(), anyString())).thenAnswer(call -> select(call.getArgument(1)));
        queries = new OntologyQueryService(data, mock(TopLevelClassCacheService.class));
        graphs = graphs(ClassTreeCache.MAX_BYTES);
        graphs.setQuietMillis(50);
    }

    private GraphTreeService graphs(long maxBytes) {
        return new GraphTreeService(queries, data, new InferenceSource() {
            @Override
            public String revision(SparqlQueryScope scope, String userId) {
                return scope.graphs().get(0) + versions.getOrDefault(scope.graphs().get(0), 0L);
            }

            @Override
            public List<Statement> read(SparqlQueryScope scope, int maxStatements) {
                return List.of();
            }
        }, Optional.empty(), new ClassTreeCache(maxBytes));
    }

    @AfterEach
    void close() {
        SparqlQueryContext.clear();
        repo.shutDown();
    }

    private String graph() {
        String user = SparqlQueryContext.getUserId();
        return draftReady && SparqlQueryContext.wantsDraft() && "alice".equals(user) ? SparqlGraphUris.userDraftGraph(P, user)
                : SparqlGraphUris.mainProjectGraph(P);
    }

    private TupleQueryResult select(String text) {
        org.apache.jena.query.QueryFactory.create(text);
        reads.incrementAndGet();
        whileReading.run();
        try (var connection = repo.getConnection()) {
            TupleQuery query = connection.prepareTupleQuery(text);
            SimpleDataset only = new SimpleDataset();
            only.addDefaultGraph(repo.getValueFactory().createIRI(graph()));
            query.setDataset(only);
            try (TupleQueryResult rows = query.evaluate()) {
                return new IteratingTupleQueryResult(rows.getBindingNames(), QueryResults.asList(rows));
            }
        }
    }

    private void write(String graph, String turtle) throws Exception {
        try (var connection = repo.getConnection()) {
            connection.add(new StringReader(PREFIXES + turtle), "", RDFFormat.TURTLE, repo.getValueFactory().createIRI(graph));
        }
        versions.merge(graph, 1L, Long::sum);
    }

    private static String mainGraph() {
        return SparqlGraphUris.mainProjectGraph(P);
    }

    private static void as(String user, boolean draft) {
        SparqlQueryContext.setUserId(user);
        SparqlQueryContext.setWantsDraft(draft);
    }

    private static TreeSet<String> names(List<TreeNode> nodes) {
        return nodes.stream().map(node -> node.getId().replace(NS, "")).collect(Collectors.toCollection(TreeSet::new));
    }

    private static String facts(TreeNode node) {
        return node.getLabel() + "|" + node.getDescription() + "|" + sorted(node.getSubClassOf()) + "|" + sorted(node.getRestrictions())
                + "|" + sorted(node.getEquivalentClasses()) + "|" + sorted(node.getDisjointWith()) + "|"
                + (node.getClassExpressions() == null ? "" : sorted(node.getClassExpressions().stream()
                .map(e -> e.getExpressionType() + e.getAxiomType() + sorted(e.getOperands())).toList()));
    }

    private static List<String> sorted(List<?> items) {
        return items == null ? List.of() : items.stream().map(String::valueOf).sorted().toList();
    }

    private String mixedOntology(long seed, int classes) {
        Random random = new Random(seed);
        StringBuilder text = new StringBuilder(":partOf a owl:ObjectProperty ; rdfs:label \"part of\" .\n");
        for (int i = 0; i < classes; i++) {
            String c = ":c" + i;
            text.append(c).append(" a owl:Class ; rdfs:label \"Class ").append(random.nextInt(classes)).append("\" .\n");
            for (int p = random.nextInt(3); p > 0; p--) {
                text.append(c).append(" rdfs:subClassOf :c").append(random.nextInt(classes + 5)).append(" .\n");
            }
            int other = random.nextInt(classes);
            switch (random.nextInt(8)) {
                case 0 -> text.append(c).append(" rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :partOf ; owl:someValuesFrom :c").append(other).append(" ] .\n");
                case 1 -> text.append(c).append(" owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :c").append(other).append(" :c").append(random.nextInt(classes)).append(" ) ] .\n");
                case 2 -> text.append(c).append(" owl:disjointWith :c").append(other).append(" .\n");
                case 3 -> text.append(c).append(" owl:deprecated true .\n");
                case 4 -> text.append(c).append(" owl:equivalentClass [ a owl:Class ; owl:unionOf ( :c").append(other).append(" :c").append(random.nextInt(classes)).append(" ) ] .\n");
                case 5 -> text.append(c).append(" rdfs:subClassOf owl:Thing ; rdfs:comment \"About ").append(i).append("\" .\n");
                default -> { }
            }
        }
        return text.toString();
    }

    @Test
    void clickingThroughEverythingGivesTheSameFactsAsTheFullLoad() throws Exception {
        write(mainGraph(), mixedOntology(11, 250));
        as("bob", false);
        Map<String, String> full = new HashMap<>();
        queries.allClasses(P, 10_000).classes().forEach(node -> full.put(node.getId(), facts(node)));

        Map<String, String> clicked = new HashMap<>();
        List<String> waiting = new ArrayList<>(List.of(ClassTree.THING));
        while (!waiting.isEmpty()) {
            String parent = waiting.remove(waiting.size() - 1);
            int offset = 0;
            GraphTreeService.Page page;
            do {
                page = graphs.branch(P, false, parent, offset, 20);
                for (TreeNode node : page.classes()) {
                    if (clicked.put(node.getId(), facts(node)) == null && node.getHasChildren()) {
                        waiting.add(node.getId());
                    }
                }
                offset += page.classes().size();
            } while (offset < page.total());
        }

        assertEquals(full, clicked);
        assertEquals(full.size(), graphs.start(P, false).total());
    }

    @Test
    void aClassNamedOnlyAboveAnExpressionIsInTheTree() throws Exception {
        write(mainGraph(), ":A a owl:Class . [ a owl:Class ; owl:intersectionOf ( :A :A ) ] rdfs:subClassOf :OnlyHere .");
        as("bob", false);

        assertEquals(new TreeSet<>(List.of("A", "OnlyHere")), names(graphs.start(P, false).classes()));
        assertEquals(new TreeSet<>(List.of("A", "OnlyHere")), names(queries.allClasses(P, 100).classes()));
    }

    @Test
    void aDraftIsSeenOnlyByItsOwner() throws Exception {
        write(mainGraph(), ":Shared a owl:Class .");
        write(SparqlGraphUris.userDraftGraph(P, "alice"), ":Shared a owl:Class . :Secret a owl:Class ; rdfs:subClassOf :Shared .");

        as("alice", true);
        assertEquals(new TreeSet<>(List.of("Secret", "Shared")), names(graphs.start(P, false).classes()));
        as("bob", true);
        assertEquals(new TreeSet<>(List.of("Shared")), names(graphs.start(P, false).classes()));
        assertEquals(List.of(NS + "Secret"), graphs.named(P, false, List.of(NS + "Secret"), false).missing());
        assertEquals(0, graphs.branch(P, false, NS + "Shared", 0, 20).total());
        as("alice", false);
        assertEquals(new TreeSet<>(List.of("Shared")), names(graphs.start(P, false).classes()));
    }

    private List<String> outlineNames() {
        return graphs.outline(P, false, null, "0-99", false).rows().stream()
                .map(row -> ".".repeat(row.depth()) + row.id().replace(NS, "").replace(ClassTree.THING, "Thing")).toList();
    }

    @Test
    void theOutlineOfADraftIsItsOwnersAlone() throws Exception {
        write(mainGraph(), ":Shared a owl:Class .");
        write(SparqlGraphUris.userDraftGraph(P, "alice"), ":Shared a owl:Class . :Secret a owl:Class ; rdfs:subClassOf :Shared .");

        as("alice", true);
        assertEquals(List.of("Thing", ".Shared", "..Secret"), outlineNames());
        as("bob", true);
        assertEquals(List.of("Thing", ".Shared"), outlineNames());
        assertEquals(0, graphs.outlineFind(P, false, null, "secr", 0).matches());
        assertEquals(3, graphs.outlineShape(P, false, null).total() + 1);
        assertNull(graphs.outlinePlaces(P, false, null, List.of(new ClassOutlinePages.Wanted(NS + "Secret", null))).places().get(0));
        as("alice", true);
        assertEquals(1, graphs.outlineFind(P, false, null, "secr", 0).matches());
    }

    @Test
    void namesInEveryLanguageAreFoundEvenForAClassThatIsOnlyMentioned() throws Exception {
        write(mainGraph(), ":Heart a owl:Class ; rdfs:label \"Heart\"@en , \"Herz\"@de , \"Coeur\"@fr . "
                + ":Valve a owl:Class ; rdfs:subClassOf :Organ . :Organ rdfs:label \"Organ\"@en , \"Orgaan\"@nl .");
        as("bob", false);

        for (String name : List.of("heart", "herz", "coeur", "orgaan")) {
            assertEquals(1, graphs.outlineFind(P, false, null, name, 0).matches(), name);
        }
        assertEquals(List.of("Thing", "Heart", "Organ", "Valve"),
                graphs.outline(P, false, null, "0-9", false).rows().stream().map(ClassOutlinePages.Row::label).sorted(
                        java.util.Comparator.comparing((String label) -> !label.equals("Thing")).thenComparing(label -> label)).toList());
    }

    @Test
    void theOtherNamesWrittenInTheFileAreFoundToo() throws Exception {
        String names = "@prefix obo: <http://www.geneontology.org/formats/oboInOwl#> . @prefix skos: <http://www.w3.org/2004/02/skos/core#> . ";
        write(mainGraph(), names + ":Death a owl:Class ; rdfs:label \"apoptotic process\" ; obo:hasExactSynonym \"cell suicide\" ; "
                + "obo:hasNarrowSynonym \"programmed cell death by apoptosis\" , \"apoptosis\" ; obo:hasRelatedSynonym \"signalling\" . "
                + ":Eat a owl:Class ; rdfs:label \"autophagy\" ; skos:altLabel \"self-eating\"@en ; obo:hasBroadSynonym \"digestion\" ; "
                + "<http://purl.obolibrary.org/obo/IAO_0000118> \"autophagocytosis\" . :partOf a owl:ObjectProperty ; obo:hasExactSynonym \"inside\" .");
        as("bob", false);

        for (String name : List.of("cell suicide", "Apoptosis", "signalling")) {
            assertEquals(List.of(NS + "Death"), graphs.outlineFind(P, false, null, name, 5).ids(), name);
        }
        for (String name : List.of("self-eating", "digestion", "autophagocytosis")) {
            assertEquals(List.of(NS + "Eat"), graphs.outlineFind(P, false, null, name, 5).ids(), name);
        }
        assertEquals(List.of(), graphs.outlineFind(P, false, null, "inside", 5).ids());
        assertNull(graphs.outlineFind(P, false, null, "inside", 5).namesLeftOut());
        assertEquals("apoptotic process", graphs.outline(P, false, null, "0-9", false).rows().get(1).label());
    }

    private static List<String> labels(ClassOutlinePages.Page page) {
        return page.rows().stream().map(ClassOutlinePages.Row::label).toList();
    }

    @Test
    void scrollingOnAfterAnEditReadsNothingAndStaysOnTheVersionOnTheScreen() throws Exception {
        write(mainGraph(), ":A a owl:Class . :B a owl:Class ; rdfs:subClassOf :A .");
        String seen = graphs.outline(P, false, null, "0-9", false).revision();
        write(mainGraph(), ":C a owl:Class ; rdfs:subClassOf :A .");
        int before = reads.get();

        ClassOutlinePages.Page next = graphs.outline(P, false, seen, "0-9", false);

        assertEquals(List.of("Thing", "A", "B"), labels(next));
        assertEquals(seen, next.revision());
        assertEquals(seen, graphs.outlineShape(P, false, seen).revision());
        assertEquals(0, graphs.outlineFind(P, false, seen, "c", 0).matches());
        assertEquals(before, reads.get());
        assertEquals(List.of("Thing", "A", "B", "C"), labels(graphs.outline(P, false, null, "0-9", false)));
        ClassOutlinePages.Page gone = graphs.outline(P, false, seen, "0-9", false);
        assertEquals(List.of("Thing", "A", "B", "C"), labels(gone));
        assertFalse(seen.equals(gone.revision()));
    }

    @Test
    void knowingTheVersionOfSomebodysDraftDoesNotShowIt() throws Exception {
        write(mainGraph(), ":Shared a owl:Class .");
        write(SparqlGraphUris.userDraftGraph(P, "alice"), ":Shared a owl:Class . :Secret a owl:Class .");
        as("alice", true);
        String draft = graphs.outline(P, false, null, "0-9", false).revision();

        for (boolean wantsDraft : new boolean[]{true, false}) {
            as("bob", wantsDraft);
            assertEquals(List.of("Thing", "Shared"), labels(graphs.outline(P, false, draft, "0-9", false)));
        }
    }

    @Test
    void aTreeTheServerCannotKeepIsNotOfferedAsAnOutlineButStillOpens() throws Exception {
        write(mainGraph(), ":A a owl:Class . :B a owl:Class ; rdfs:subClassOf :A .");
        assertTrue(graphs.start(P, false).outline());

        GraphTreeService small = graphs(10);

        assertFalse(small.start(P, false).outline());
        assertEquals(2, small.start(P, false).classes().size());
        for (Runnable asked : List.<Runnable>of(() -> small.outline(P, false, null, "0-9", false), () -> small.outlineShape(P, false, null),
                () -> small.outlineFind(P, false, null, "a", 0),
                () -> small.outlinePlaces(P, false, null, List.of(new ClassOutlinePages.Wanted(NS + "A", null))))) {
            assertThrows(TreeTooLargeException.class, asked::run);
        }
    }

    @Test
    void theOutlineChangesItsRevisionAndItsRowsAfterAnEdit() throws Exception {
        write(mainGraph(), ":A a owl:Class .");
        as("bob", false);
        String before = graphs.outline(P, false, null, "0-9", false).revision();
        int readsForTheFirstPage = reads.get();
        graphs.outline(P, false, null, "1-9", true);
        assertEquals(readsForTheFirstPage, reads.get());

        write(mainGraph(), ":B a owl:Class ; rdfs:subClassOf :A .");

        assertEquals(List.of("Thing", ".A", "..B"), outlineNames());
        assertFalse(before.equals(graphs.outline(P, false, null, "0-9", false).revision()));
    }

    @Test
    void anEditIsSeenOnTheNextClick() throws Exception {
        write(mainGraph(), ":A a owl:Class .");
        as("bob", false);
        String before = graphs.start(P, false).revision();
        write(mainGraph(), ":B a owl:Class ; rdfs:subClassOf :A .");

        GraphTreeService.Page page = graphs.branch(P, false, NS + "A", 0, 20);

        assertEquals(new TreeSet<>(List.of("B")), names(page.classes()));
        assertFalse(before.equals(page.revision()));
    }

    @Test
    void anOpenGraphIsRefreshedAfterAnEditSoTheNextClickIsQuick() throws Exception {
        write(mainGraph(), ":A a owl:Class .");
        graphs.onMainGraphChanged(new MainGraphRevisionService.MainGraphChanged(P));
        Thread.sleep(100);
        assertEquals(0, reads.get());
        as("bob", false);
        graphs.start(P, false);
        write(mainGraph(), ":B a owl:Class .");
        reads.set(0);

        graphs.onMainGraphChanged(new MainGraphRevisionService.MainGraphChanged(P));
        for (int i = 0; i < 200 && reads.get() < 12; i++) {
            Thread.sleep(10);
        }
        Thread.sleep(200);
        int inBackground = reads.getAndSet(0);

        assertEquals(2, graphs.start(P, false).total());
        assertTrue(inBackground > reads.get(), inBackground + " then " + reads.get());
    }

    private int readsAfterAnEdit() throws Exception {
        reads.set(0);
        write(mainGraph(), ":E" + System.nanoTime() + " a owl:Class .");
        graphs.onMainGraphChanged(new MainGraphRevisionService.MainGraphChanged(P));
        Thread.sleep(400);
        return reads.get();
    }

    @Test
    void theTreeIsNotReadAgainAfterEditsOnceNobodyLooksAtIt() throws Exception {
        write(mainGraph(), ":A a owl:Class .");
        as("bob", false);
        graphs.setWatchedMillis(1_000);
        String seen = graphs.outline(P, false, null, "0-9", false).revision();

        assertTrue(readsAfterAnEdit() > 0);
        Thread.sleep(1_000);
        assertEquals(0, readsAfterAnEdit());
        assertEquals(0, readsAfterAnEdit());

        String now = graphs.outline(P, false, null, "0-9", false).revision();
        assertFalse(seen.equals(now));
        Thread.sleep(700);
        graphs.outline(P, false, now, "0-9", false);
        Thread.sleep(500);
        assertTrue(readsAfterAnEdit() > 0);
    }

    @Test
    void scrollingGoesOnOnTheFirstVersionWhileOthersNeverStopEditing() throws Exception {
        write(mainGraph(), ":A a owl:Class . :B a owl:Class .");
        as("bob", false);
        whileReading = () -> versions.merge(mainGraph(), 1L, Long::sum);
        ClassOutlinePages.Page first = graphs.outline(P, false, null, "0-1", false);
        int readsSoFar = reads.get();

        ClassOutlinePages.Page next = graphs.outline(P, false, first.revision(), "2-3", false);

        assertEquals(first.revision(), next.revision());
        assertEquals(readsSoFar, reads.get());
    }

    @Test
    void aTreeReadWhileSomeoneEditsIsNotShownOnTheNextClick() throws Exception {
        write(mainGraph(), ":A a owl:Class .");
        as("bob", false);
        whileReading = () -> versions.merge(mainGraph(), 1L, Long::sum);
        graphs.start(P, false);
        whileReading = () -> { };
        write(mainGraph(), ":B a owl:Class .");

        assertEquals(2, graphs.start(P, false).total());
    }

    @Test
    void aSecondClickDoesNotReadTheWholeTreeAgain() throws Exception {
        write(mainGraph(), mixedOntology(3, 100));
        as("bob", false);
        graphs.start(P, false);
        int first = reads.getAndSet(0);

        graphs.branch(P, false, ClassTree.THING, 0, 20);

        assertTrue(reads.get() < first - 8, reads.get() + " reads after " + first);
    }

    @Test
    void namedClassesComeWithTheirPathAndSayWhatIsMissing() throws Exception {
        write(mainGraph(), ":A a owl:Class . :B a owl:Class ; rdfs:subClassOf :A . :C a owl:Class ; rdfs:subClassOf :B .");
        as("bob", false);

        GraphTreeService.Named named = graphs.named(P, false, List.of(NS + "C", NS + "Gone"), true);

        assertEquals(new TreeSet<>(List.of("A", "B", "C")), names(named.classes()));
        assertEquals(List.of(NS + "Gone"), named.missing());
        assertEquals(new TreeSet<>(List.of("C")), names(graphs.named(P, false, List.of(NS + "C"), false).classes()));
    }

    @Test
    void veryLongPathsAreCutIntoSeveralRepliesAndNothingIsLost() throws Exception {
        StringBuilder chains = new StringBuilder();
        for (int chain = 0; chain < 3; chain++) {
            for (int i = 0; i < 1_500; i++) {
                chains.append(" :k").append(chain).append('x').append(i).append(" a owl:Class .");
                if (i > 0) {
                    chains.append(" :k").append(chain).append('x').append(i).append(" rdfs:subClassOf :k").append(chain).append('x').append(i - 1).append(" .");
                }
            }
        }
        write(mainGraph(), chains.toString());
        as("bob", false);
        List<String> wanted = List.of(NS + "k0x1499", NS + "k1x1499", NS + "k2x1499");

        GraphTreeService.Named first = graphs.named(P, false, wanted, true);

        assertTrue(first.classes().size() <= GraphTreeService.MAX_WITH_PATHS);
        assertEquals(wanted.subList(1, 3), first.notReturned());
        assertEquals(List.of(), first.missing());
        assertEquals(wanted.subList(2, 3), graphs.named(P, false, first.notReturned(), true).notReturned());
    }

    @Test
    void aSharedPublicReadNeverPicksUpADraftThatBecomesReadyMeanwhile() throws Exception {
        write(mainGraph(), ":Shared a owl:Class .");
        write(SparqlGraphUris.userDraftGraph(P, "alice"), ":Shared a owl:Class . :Secret a owl:Class .");
        draftReady = false;
        whileReading = () -> draftReady = true;
        as("alice", true);
        graphs.start(P, false);
        whileReading = () -> { };
        as("bob", false);

        assertEquals(new TreeSet<>(List.of("Shared")), names(graphs.start(P, false).classes()));
        as("alice", true);
        assertEquals(new TreeSet<>(List.of("Secret", "Shared")), names(graphs.start(P, false).classes()));
    }

    @Test
    void manyEditsInARowCauseOneBackgroundRead() throws Exception {
        write(mainGraph(), ":A a owl:Class .");
        as("bob", false);
        reads.set(0);
        graphs.start(P, false);
        int oneRead = reads.getAndSet(0);
        for (int i = 0; i < 10; i++) {
            write(mainGraph(), ":B" + i + " a owl:Class .");
            graphs.onMainGraphChanged(new MainGraphRevisionService.MainGraphChanged(P));
        }
        Thread.sleep(600);

        assertTrue(reads.get() > 0 && reads.get() <= oneRead, reads.get() + " queries, one read is " + oneRead);
    }

    @Test
    void oneClickNeverReturnsMoreThanTheLimit() throws Exception {
        StringBuilder many = new StringBuilder(":Top a owl:Class .");
        for (int i = 0; i < 450; i++) {
            many.append(" :k").append(i).append(" a owl:Class ; rdfs:subClassOf :Top .");
        }
        write(mainGraph(), many.toString());
        as("bob", false);

        GraphTreeService.Page page = graphs.branch(P, false, NS + "Top", -5, 100_000);

        assertEquals(GraphTreeService.MAX_PER_CLICK, page.classes().size());
        assertEquals(450, page.total());
        assertEquals(0, page.offset());
    }

    @Test
    void anAddressThatCouldChangeTheQueryIsRefused() {
        assertThrows(IllegalArgumentException.class, () -> graphs.branch(P, false, "http://ex/a> } DROP ALL {", 0, 20));
        assertEquals(List.of("http://ex/a> x"), graphs.named(P, false, List.of("http://ex/a> x"), false).missing());
    }
}
