package self.research.ontology.owlEditor.service.search;

import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import self.research.ontology.owlEditor.service.search.EntitySearch.EntityType;
import self.research.ontology.owlEditor.service.search.EntitySearch.SearchRequest;

import java.io.StringReader;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RegexSearchSafetyTest {

    @ParameterizedTest
    @CsvSource(delimiter = '~', nullValues = "NULL", value = {
            "^Pers~pers",
            "colou?r~colo",
            "Cell$~cell",
            ".*Cell.*~cell",
            "foo\\.bar~foo.bar",
            "[A-Z]{3}Cell~cell",
            "ab+c~a",
            "(abc)?xyz~xyz",
            "a|b~NULL",
            "(a|b)cd~cd",
            "\\d+~NULL",
            "[a-z]+~NULL",
            "(?i)Cell~NULL",
            "\\Qfoo\\E~NULL",
            "xy*z~x",
            "ab{2}c~a",
            "^\\u0050izza$~NULL",
            "^\\x50izza$~NULL",
            "^\\x{50}izza$~NULL",
            "\\0120izza~NULL",
            "\\p{L}Pizza~NULL",
            "\\d+Pizza~pizza",
            "\\bPizza\\b~pizza",
            "(a)\\1bcd~NULL"})
    void theRequiredTextOfARegexIsFoundOrNothingIsClaimed(String regex, String expected) {
        assertEquals(expected, RegexLiteral.longestRequiredRun(regex));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '~', value = {"^\\u0050izza$~Pizza", "^\\x50izza$~Pizza", "^\\x{50}izza$~Pizza", "\\p{Lu}izza~Pizza"})
    void escapedLettersNeverDropARealMatchFromTheCandidates(String regex, String value) throws Exception {
        assertTrue(candidates(regex, value).contains("http://example.org/" + value), regex);
        assertEquals(1, SearchMatcher.of(regex, true, false, false, false).find(value).size());
    }

    @ParameterizedTest
    @CsvSource(delimiter = '~', value = {"^[]ABCDEFG]Pizza$~APizza", "^[^]ABCDEFG]Pizza$~ZPizza",
            "^([]ABCDEFG])Pizza$~BPizza", "^[A-Z&&[^]ABCDEFG]]Pizza$~ZPizza", "^[\\Q]ABCDEFG\\E]Pizza$~CPizza"})
    void literalClosingBracketsNeverBecomeRequiredText(String regex, String value) throws Exception {
        assertEquals(1, SearchMatcher.regex(regex).find(value).size());
        assertTrue(candidates(regex, value).contains("http://example.org/" + value), regex);
    }

    @Test
    void aSearchThatHitsTheCandidateCapReportsTruncated() {
        EntitySearch.EntitySearchResult.Builder builder = EntitySearch.EntitySearchResult.builder(10);
        builder.markTruncated();
        assertTrue(builder.build().truncated());
    }

    @Test
    void theLongestOfSeveralRequiredRunsWins() {
        assertEquals("catalog", RegexLiteral.longestRequiredRun("ab.*catalog\\d+x"));
    }

    private static final String DATA = """
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix ex: <http://example.org/> .
            ex:Person a owl:Class ; rdfs:label "Person" .
            ex:SuperPerson a owl:Class ; rdfs:label "Super Person" .
            ex:Colour a owl:Class ; rdfs:label "Colour" .
            ex:Color a owl:Class ; rdfs:label "Color" .
            ex:Cell1 a owl:Class ; rdfs:label "Cell" .
            """;

    private static SearchRequest request(String regex) {
        return new SearchRequest(SearchMatcher.of(regex, true, false, false, false),
                EntityType.parse(null), false, true, false, 5000, true);
    }

    private List<String> candidates(String regex) throws Exception {
        return candidates(regex, "");
    }

    private List<String> candidates(String regex, String extraLabel) throws Exception {
        SailRepository repository = new SailRepository(new MemoryStore());
        repository.init();
        try (RepositoryConnection c = repository.getConnection()) {
            c.add(new StringReader(DATA + (extraLabel.isEmpty() ? "" : "ex:" + extraLabel + " a owl:Class ; rdfs:label \"" + extraLabel + "\" .\n")), "", RDFFormat.TURTLE);
            String query = "PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> "
                    + "PREFIX owl: <http://www.w3.org/2002/07/owl#> "
                    + EntitySearchSparql.candidateQuery(EntityType.CLASS, request(regex));
            List<String> found = new ArrayList<>();
            try (TupleQueryResult result = c.prepareTupleQuery(query).evaluate()) {
                while (result.hasNext()) {
                    found.add(result.next().getValue("e").stringValue());
                }
            }
            return found;
        } finally {
            repository.shutDown();
        }
    }

    @Test
    void theUsersRegexIsNeverSentToTheTripleStore() {
        String query = EntitySearchSparql.candidateQuery(EntityType.CLASS, request("(.*a){16}x"));

        assertFalse(query.contains("REGEX("), query);
        assertFalse(query.contains("(.*a){16}x"), query);
    }

    @Test
    void aRegexWithRequiredTextNarrowsByThatTextOnly() {
        String query = EntitySearchSparql.candidateQuery(EntityType.CLASS, request("^Pers"));

        assertTrue(query.contains("CONTAINS(LCASE(STR(?e)), \"pers\")"), query);
        assertFalse(query.contains("REGEX("), query);
    }

    @Test
    void theCandidatesStillContainEveryRealMatch() throws Exception {
        List<String> pers = candidates("^Pers");
        assertTrue(pers.contains("http://example.org/Person"), pers.toString());
        assertTrue(candidates("colou?r").containsAll(List.of("http://example.org/Colour", "http://example.org/Color")));
        assertTrue(candidates("\\d+").contains("http://example.org/Cell1"));
    }

    @Test
    void theJavaRegexStillDecidesTheFinalMatches() {
        SearchMatcher matcher = SearchMatcher.of("^Pers", true, false, false, false);

        assertEquals(1, matcher.find("Person").size());
        assertTrue(matcher.find("Super Person").isEmpty());
        assertEquals(1, SearchMatcher.of("colou?r", true, false, false, false).find("Color").size());
        assertEquals(1, SearchMatcher.of("colou?r", true, false, false, false).find("Colour").size());
    }

    @Test
    void theTimeLeftForTheWholeSearchCapsEachValue() {
        SearchMatcher matcher = SearchMatcher.of("(.*a){16}x", true, false, false, false);
        matcher.limitRequestBudget(50_000_000L);

        long started = System.nanoTime();
        assertThrows(SearchMatcher.SearchTimeoutException.class, () -> matcher.find("a".repeat(32)));

        assertTrue((System.nanoTime() - started) / 1_000_000 < 180);
    }

    @Test
    void onceTheSearchBudgetIsSpentEveryLaterValueIsRefusedAtOnce() {
        SearchMatcher matcher = SearchMatcher.of("^Pers", true, false, false, false);
        matcher.limitRequestBudget(0);

        long started = System.nanoTime();
        assertThrows(SearchMatcher.SearchTimeoutException.class, () -> matcher.find("Person"));

        assertTrue((System.nanoTime() - started) / 1_000_000 < 50);
    }

    @Test
    void aNormalSearchOverManyValuesStaysUnderTheBudget() {
        SearchMatcher matcher = SearchMatcher.of("^Pers", true, false, false, false);

        for (int i = 0; i < 20_000; i++) {
            matcher.find("Person " + i);
        }

        assertEquals(1, matcher.find("Person").size());
    }

    @Test
    void invalidAndOverlongRegexesAreStillRefused() {
        assertThrows(IllegalArgumentException.class, () -> SearchMatcher.of("[unclosed", true, false, false, false));
        assertThrows(IllegalArgumentException.class, () -> SearchMatcher.of("a".repeat(201), true, false, false, false));
        assertNull(SearchMatcher.of("a|b", true, false, false, false).regexNeedle());
    }
}
