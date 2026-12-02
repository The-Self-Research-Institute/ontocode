package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLDataFactory;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ManchesterLabelParseTest {

    static final String CVS = "https://w3id.org/sda/cvs#";
    static final String NUMERIC_VALUE = "http://purl.obolibrary.org/obo/OBI_0001937";

    @TempDir
    Path dir;

    private OntologyMutationService mutations;
    private ManchesterExpressionService service;
    private final OWLDataFactory df = OWLManager.getOWLDataFactory();

    static String fixture() throws Exception {
        try (var in = ManchesterLabelParseTest.class.getResourceAsStream("/manchester/cvs-labels.ttl")) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    static ManchesterExpressionService serviceFor(Path dir, OntologyMutationService mutations) throws Exception {
        StorageManager storage = mock(StorageManager.class);
        SparqlDatasetService dataset = mock(SparqlDatasetService.class);
        Path publicFile = Files.writeString(dir.resolve("public.ttl"), fixture());
        when(storage.exportOntology(eq("p"), anyString())).thenReturn(publicFile);
        when(dataset.getDraftGraphUri("p", "user-1")).thenReturn("urn:draft:user-1");
        when(dataset.exportNamedGraph(eq("p"), eq("urn:draft:user-1"), any(RDFFormat.class))).thenReturn(fixture());
        return new ManchesterExpressionService(storage, dataset, mutations);
    }

    @BeforeEach
    void setUp() throws Exception {
        mutations = mock(OntologyMutationService.class);
        service = serviceFor(dir, mutations);
    }

    private String errorFor(String expression) {
        return assertThrows(IllegalArgumentException.class,
                () -> service.parseClassExpression("p", expression, false, "user-1")).getMessage();
    }

    private String savedSparql(boolean draft) throws Exception {
        service.addClassExpressionAxiom("p", CVS + "CardiovascularMeasurementDatum", "SubClassOf",
                "'has specified numeric value' exactly 1", draft, "user-1", "User");
        ArgumentCaptor<String> sparql = ArgumentCaptor.forClass(String.class);
        verify(mutations).applyRawUpdateWithHistory(eq("p"), sparql.capture(), eq(draft), eq("user-1"), eq("User"));
        return sparql.getValue();
    }

    @Test
    void aQuotedLabelValidates() throws Exception {
        assertEquals(df.getOWLDataExactCardinality(1, df.getOWLDataProperty(IRI.create(NUMERIC_VALUE))),
                service.parseClassExpression("p", "'has specified numeric value' exactly 1", false, "user-1"));
    }

    @Test
    void aQuotedLabelSavesAStandardUnqualifiedCardinality() throws Exception {
        String sparql = savedSparql(false);

        assertTrue(sparql.contains("cardinality"), sparql);
        assertTrue(!sparql.contains("qualifiedCardinality"), sparql);
        assertTrue(sparql.contains("nonNegativeInteger"), sparql);
        assertTrue(sparql.contains(NUMERIC_VALUE), sparql);
    }

    @Test
    void aQuotedLabelSavesInDraftModeToo() throws Exception {
        String sparql = savedSparql(true);

        assertTrue(sparql.contains(NUMERIC_VALUE), sparql);
        assertTrue(sparql.contains("nonNegativeInteger"), sparql);
    }

    @Test
    void aMissingCountAsksForAWholeNumber() {
        assertEquals("Add a whole number after exactly.", errorFor("'has specified numeric value' exactly"));
        assertEquals("Add a whole number after min.", errorFor("'has activity context' min 'Activity Context'"));
    }

    @Test
    void aNegativeCountIsRejectedPlainly() {
        assertEquals("A count can't be negative.", errorFor("'has specified numeric value' exactly -1"));
    }

    @Test
    void aDecimalCountIsRejectedPlainly() {
        assertEquals("Use a whole number, 0 or more.", errorFor("'has specified numeric value' exactly 1.5"));
    }

    @Test
    void anUnquotedMultiWordLabelExplainsTheQuotes() {
        assertEquals("'has' isn't a name in this ontology. Names with spaces go in single quotes, like "
                + "'has specified numeric value'.", errorFor("has specified numeric value exactly 1"));
    }

    @Test
    void anAmbiguousLabelNamesBothMatches() {
        assertEquals("'Person' matches 2 classes: <https://w3id.org/sda/cvs#Human>, <https://w3id.org/sda/cvs#Patient>."
                + " Use the IRI name or the full IRI.", errorFor("Person"));
    }

    @Test
    void anUnknownQuotedNameKeepsItsQuotesOnce() {
        assertEquals("'blood volume' isn't a class, property or individual in this ontology.", errorFor("'blood volume'"));
    }
}
