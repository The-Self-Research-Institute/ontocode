package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Duration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class DatatypeRestrictionParsingTest {

    private OntologyMutationService service;

    @BeforeEach
    void setUp() {
        service = new OntologyMutationService(mock(SparqlDatasetService.class), mock(OntologyIndexService.class),
                mock(ProjectMetadataService.class), mock(GraphGeneratingService.class),
                mock(TopLevelClassCacheService.class), mock(StorageManager.class), Runnable::run);
    }

    private String sparql(String expression) {
        return ReflectionTestUtils.invokeMethod(service, "buildDatatypeRestrictionSparql",
                "http://ex.org/MyType", expression, "owl:equivalentClass");
    }

    @Test
    void twoFacetsBecomeMinAndMaxInclusive() {
        String out = sparql("xsd:integer[>= 0, <= 100]");

        assertTrue(out.contains("owl:onDatatype <http://www.w3.org/2001/XMLSchema#integer>"), out);
        assertTrue(out.contains("<http://www.w3.org/2001/XMLSchema#minInclusive> \"0\""), out);
        assertTrue(out.contains("<http://www.w3.org/2001/XMLSchema#maxInclusive> \"100\""), out);
    }

    @Test
    void anEqualsFacetSetsBothMinAndMaxInclusive() {
        String out = sparql("xsd:integer[= 5]");

        assertTrue(out.contains("minInclusive> \"5\""), out);
        assertTrue(out.contains("maxInclusive> \"5\""), out);
    }

    @Test
    void theFirstBracketSplitsTheDatatypeFromTheFacets() {
        String out = sparql("a[b[c]]");

        assertTrue(out.contains("owl:onDatatype <a>"), out);
    }

    @Test
    void spacesAfterTheOperatorAreIgnored() {
        String out = sparql("xsd:integer[>     5]");

        assertTrue(out.contains("minExclusive> \"5\""), out);
    }

    @Test
    void aLongRunOfSpacesAfterTheOperatorIsHandledQuickly() {
        String expression = "xsd:integer[>" + " ".repeat(200_000) + "5]";

        String out = assertTimeoutPreemptively(Duration.ofSeconds(2), () -> sparql(expression));

        assertTrue(out.contains("minExclusive> \"5\""), out);
    }

    @ParameterizedTest
    @ValueSource(strings = {"xsd:integer[]", "xsd:integer[>= 0", "[x]", "xsd:integer", "", "xsd:integer[>= 0\n]",
            "xsd:int\reger[>= 0]", "xsd:integer[>= 0\u2028]"})
    void textThatIsNotADatatypeRestrictionGivesNoSparql(String expression) {
        assertEquals("", sparql(expression));
    }

    @Test
    void aLongRunOfOpeningBracketsIsRefusedQuickly() {
        String expression = "[a".repeat(500_000);

        assertTimeoutPreemptively(Duration.ofMillis(500), () -> assertEquals("", sparql(expression)));
    }
}
