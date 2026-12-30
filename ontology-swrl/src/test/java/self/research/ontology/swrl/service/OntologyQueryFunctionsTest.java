package self.research.ontology.swrl.service;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.OWLOntology;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.Function;
import java.util.function.UnaryOperator;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OntologyQueryFunctionsTest {

    private static final int WORKERS = 5;
    private static final SwrlEngineService SERVICE = new SwrlEngineService();

    @BeforeAll
    static void setUp() throws Exception {
        OntologyClientService client = Mockito.mock(OntologyClientService.class);
        Mockito.when(client.fetchOntology(Mockito.anyString())).thenAnswer(invocation -> zoo());
        Mockito.when(client.fetchOntologyWithStamp(Mockito.anyString(), Mockito.any()))
                .thenAnswer(invocation -> new OntologyClientService.FetchedOntology(zoo(), 1L, null));
        ReflectionTestUtils.setField(SERVICE, "ontologyClient", client);
        ReflectionTestUtils.setField(SERVICE, "maxInferredAxioms", 1000);
        ReflectionTestUtils.setField(SERVICE, "executionTimeoutSeconds", 60);
        ReflectionTestUtils.setField(SERVICE, "executionWorkers", WORKERS);
        ReflectionTestUtils.setField(SERVICE, "perOwnerActive", WORKERS);
    }

    private static OWLOntology zoo() throws Exception {
        try (var in = OntologyQueryFunctionsTest.class.getResourceAsStream("/zoo_axioms.ofn")) {
            String text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            return OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(new StringDocumentSource(text));
        }
    }

    private static List<String> rows(String query) {
        SqwrlQueryResult result = SERVICE.executeSqwrlQuery("zoo", query, "q", null);
        assertTrue(result.isSuccess(), query + ": " + result.getErrorMessage());
        return result.getRows().stream().map(row -> row.values().stream()
                .map(value -> value.replaceFirst("^:", "")).collect(Collectors.joining(" ")))
                .sorted(query.contains("orderBy") ? (a, b) -> 0 : Comparator.naturalOrder()).toList();
    }

    private static <T> Map<String, T> inParallel(List<String> names, Function<String, T> work) {
        try (ExecutorService pool = Executors.newFixedThreadPool(WORKERS)) {
            Map<String, Future<T>> running = new LinkedHashMap<>();
            names.forEach(name -> running.put(name, pool.submit(() -> work.apply(name))));
            Map<String, T> done = new LinkedHashMap<>();
            for (Map.Entry<String, Future<T>> entry : running.entrySet()) {
                done.put(entry.getKey(), entry.getValue().get());
            }
            return done;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static void assertRows(String expectedByFunction, UnaryOperator<String> query) {
        Map<String, List<String>> expected = new LinkedHashMap<>();
        expectedByFunction.lines().map(line -> line.split(" =", 2))
                .forEach(parts -> expected.put(parts[0], parts[1].isBlank() ? List.of() : List.of(parts[1].trim().split(";"))));

        assertEquals(expected, inParallel(List.copyOf(expected.keySet()), function -> rows(query.apply(function))));
    }

    @Test
    void oneValueQueriesListTheMatchingEntities() {
        assertRows("""
                tbox:cd = Animal;Cat;Chosen;Dog;Hound;Item
                tbox:opd = adores;hates;likes;loves;ownedBy;owns;twin
                tbox:dpd = at;grade;mark;score;serial
                tbox:apd = note
                tbox:fopa = ownedBy
                tbox:fdpa = serial
                tbox:ifopa = owns
                rbox:topa = likes
                rbox:spa = twin
                rbox:aopa = owns
                rbox:ropa = adores
                rbox:iropa = hates
                """, function -> function + "(?a) -> sqwrl:select(?a)");
    }

    @Test
    void twoValueQueriesListTheMatchingPairs() {
        assertRows("""
                tbox:sca = Dog Animal
                tbox:eca = Dog Hound
                tbox:dca = Cat Dog
                tbox:opda = owns Item
                tbox:opra = owns Animal
                tbox:dpda = score Item
                rbox:sopa = loves likes
                rbox:sdpa = mark score
                rbox:eopa = adores loves
                rbox:edpa = grade mark
                rbox:djopa = hates likes
                rbox:djdpa = score serial
                rbox:iopa = owns ownedBy
                abox:sia = s1 s2
                abox:dia = r1 r2;r2 r3
                """, function -> function + "(?a, ?b) -> sqwrl:select(?a, ?b)");
    }

    @Test
    void negativeFactsAreListed() {
        assertRows("""
                abox:nopaa = r2 owns r3
                abox:ndpaa = r1 score 99
                """, function -> function + "(?a, ?b, ?c) -> sqwrl:select(?a, ?b, ?c)");
    }

    @Test
    void functionsListedAsNotAvailableReallyCannotRun() {
        List<String> functions = List.of("tbox:dpra", "tbox:dua", "tbox:dda", "tbox:hka", "rbox:spoca", "rbox:dpda", "swrlx:makeOWLIndividual");

        assertEquals(functions, inParallel(functions, function -> SERVICE.executeSqwrlQuery("zoo",
                "Item(?b) ^ " + function + "(?a, ?b) -> sqwrl:select(?b)", "q", null)).entrySet().stream()
                .filter(entry -> !entry.getValue().isSuccess()).map(Map.Entry::getKey).toList());
    }

    @Test
    void rowsArePickedFromTheRightEndOfFiveSortedRows() {
        assertRows("""
                notNthLast(1) = 7;12;20;30
                nthLast(1) = 40
                nthLast(2) = 30
                notLastN(2) = 7;12;20
                nthSlice(2, 2) = 12;20
                notNthSlice(2, 2) = 7;30;40
                nthGreatest(2) = 30
                nthLastSlice(1, 2) = 30;40
                nthLastSlice(2, 3) = 12;20;30
                nthLastSlice(4, 3) = 7;12
                nthLastSlice(9, 1) =
                notNthLastSlice(1, 2) = 7;12;20
                notNthLastSlice(4, 3) = 20;30;40
                nthGreatestSlice(1, 2) = 30;40
                nthGreatestSlice(2, 3) = 12;20;30
                notNthGreatestSlice(1, 2) = 7;12;20
                notGreatestN(2) = 7;12;20
                notLeastN(2) = 20;30;40
                """, operator -> "score(?r, ?v) -> sqwrl:select(?v) ^ sqwrl:orderBy(?v) ^ sqwrl:" + operator);
    }

    @Test
    void slicesKeepTheSortOrderOfTheQueryWhenTheBiggestValueComesFirst() {
        assertRows("""
                nthLastSlice(1, 2) = 12;7
                notNthLastSlice(1, 2) = 40;30;20
                nthGreatestSlice(1, 2) = 40;30
                notNthGreatestSlice(2, 2) = 40;12;7
                """, operator -> "score(?r, ?v) -> sqwrl:select(?v) ^ sqwrl:orderByDescending(?v) ^ sqwrl:" + operator);
    }

    @Test
    void aSliceIsCutBeforeTheRowLimitIsApplied() {
        SqwrlQueryResult result = SERVICE.executeSqwrlQuery("zoo",
                "score(?r, ?v) -> sqwrl:select(?v) ^ sqwrl:orderBy(?v) ^ sqwrl:nthLastSlice(1, 3)", "q", 2);

        assertEquals(List.of("20", "30"), result.getRows().stream().map(row -> row.get("v")).toList());
        assertEquals(3, result.getTotalRows());
        assertTrue(result.isTruncated());
    }

    @Test
    void aSliceStillNeedsASortOrder() {
        SqwrlQueryResult result = SERVICE.executeSqwrlQuery("zoo", "score(?r, ?v) -> sqwrl:select(?v) ^ sqwrl:nthLastSlice(1, 2)", "q", null);

        assertTrue(result.getErrorMessage().contains("needs a sort order"), result.getErrorMessage());
    }

    @Test
    void aCollectionWithoutOneItemIsAgainACollection() {
        assertRows("""
                notFirst = 12;20;30;40
                notLast = 7;12;20;30
                notGreatest = 7;12;20;30
                notLeast = 12;20;30;40
                """, function -> "score(?r, ?v) ^ sqwrl:makeSet(?s, ?v) ^ sqwrl:" + function
                + "(?t, ?s) ^ sqwrl:element(?e, ?t) -> sqwrl:select(?e) ^ sqwrl:orderBy(?e)");
    }

    @Test
    void aValueCanBeLookedUpInACollection() {
        assertRows("""
                notElement = r1;r3;r4;r5
                element = r2
                """, function -> "score(?r, ?v) ^ Chosen(?q) ^ score(?q, ?w) ^ sqwrl:makeSet(?s, ?w) ^ sqwrl:" + function
                + "(?v, ?s) -> sqwrl:select(?r)");
    }

    @Test
    void aDateIsComparedWithATimeSpan() {
        assertRows("""
                before = r1
                notBefore = r2;r3;r5
                after = r5
                notAfter = r1;r2;r3
                during = r2;r3
                notDuring = r1;r5
                intersects = r2;r3
                notIntersects = r1;r5
                overlaps = r2
                notOverlaps = r1;r3;r5
                starts = r2
                notStarts = r1;r3;r5
                meets =
                metBy =
                overlappedBy =
                startedBy =
                finishes =
                finishedBy =
                notMeets = r1;r2;r3;r5
                notFinishes = r1;r2;r3;r5
                """, function -> "at(?r, ?v) ^ temporal:" + function
                + "(?v, \"2024-01-03T00:00:00\", \"2024-01-08T00:00:00\", \"Days\") -> sqwrl:select(?r)");
    }

    @Test
    void theFinishOfATimeSpanCountsOnlyForSomeComparisons() {
        assertRows("""
                during = r2;r3
                intersects = r2
                finishedBy = r3
                overlappedBy = r3
                after = r5
                finishes =
                """, function -> "at(?r, ?v) ^ temporal:" + function
                + "(?v, \"2024-01-03T00:00:00\", \"2024-01-05T00:00:00\", \"Days\") -> sqwrl:select(?r)");
    }

    @Test
    void aDateIsComparedWithADate() {
        assertRows("""
                equals = r2
                contains = r2
                notEquals = r1;r3;r5
                notContains = r1;r3;r5
                """, function -> "at(?r, ?v) ^ temporal:" + function
                + "(?v, \"2024-01-03T00:00:00\", \"Days\") -> sqwrl:select(?r)");
    }
}
