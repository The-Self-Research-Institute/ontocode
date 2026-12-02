package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ManchesterDraftParseTest {

    private static final String HEADER = """
            @prefix : <http://ex.org/pizza#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            <http://ex.org/pizza> a owl:Ontology .
            :Order a owl:Class .
            :Delivery a owl:Class .
            """;
    private static final String PUBLIC = HEADER + ":hasDelivery a owl:ObjectProperty .\n";
    private static final String DRAFT = HEADER;

    @TempDir
    Path dir;

    private SparqlDatasetService dataset;
    private OntologyMutationService mutations;
    private ManchesterExpressionService service;

    @BeforeEach
    void setUp() throws Exception {
        StorageManager storage = mock(StorageManager.class);
        dataset = mock(SparqlDatasetService.class);
        mutations = mock(OntologyMutationService.class);
        Path publicFile = Files.writeString(dir.resolve("public.ttl"), PUBLIC);
        when(storage.exportOntology(eq("p"), anyString())).thenReturn(publicFile);
        when(dataset.getDraftGraphUri("p", "user-1")).thenReturn("urn:draft:user-1");
        when(dataset.exportNamedGraph(eq("p"), eq("urn:draft:user-1"), any(RDFFormat.class))).thenReturn(DRAFT);
        service = new ManchesterExpressionService(storage, dataset, mutations);
    }

    @Test
    void validationInPublicModeChecksThePublicOntology() throws Exception {
        assertNotNull(service.parseClassExpression("p", "hasDelivery exactly 1 Delivery", false, "user-1"));
    }

    @Test
    void validationInDraftModeChecksTheUsersDraftAndExplainsAMissingName() {
        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> service.parseClassExpression("p", "hasDelivery exactly 1 Delivery", true, "user-1"));

        assertTrue(error.getMessage().startsWith("'hasDelivery' isn't in your draft."), error.getMessage());
        verify(dataset).exportNamedGraph(eq("p"), eq("urn:draft:user-1"), any(RDFFormat.class));
    }

    @Test
    void savingInDraftModeFailsAsBadInputWithoutWritingAnything() throws Exception {
        assertThrows(IllegalArgumentException.class, () -> service.addClassExpressionAxiom(
                "p", "http://ex.org/pizza#Order", "SubClassOf", "hasDelivery exactly 1 Delivery", true, "user-1", "User"));

        verify(mutations, never()).applyRawUpdateWithHistory(anyString(), anyString(), org.mockito.ArgumentMatchers.anyBoolean(),
                any(), any());
    }

    @Test
    void anUnknownNameInPublicModeSaysItIsNotInTheOntology() {
        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> service.parseClassExpression("p", "hasDeliveries some Delivery", false, "user-1"));

        assertEquals("'hasDeliveries' isn't a class, property or individual in this ontology.", error.getMessage());
    }

    @Test
    void aNameWithTheWrongCapitalisationSuggestsTheRightOne() {
        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> service.parseClassExpression("p", "hasdelivery some Delivery", false, "user-1"));

        assertEquals("'hasdelivery' isn't a name in this ontology. Names are case-sensitive: did you mean hasDelivery?",
                error.getMessage());
    }

    @Test
    void aSyntaxErrorKeepsTheParserMessage() {
        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> service.parseClassExpression("p", "Order and and Delivery", false, "user-1"));

        assertFalse(error.getMessage().contains("isn't"), error.getMessage());
        assertTrue(error.getMessage().startsWith("Encountered"), error.getMessage());
    }
}
