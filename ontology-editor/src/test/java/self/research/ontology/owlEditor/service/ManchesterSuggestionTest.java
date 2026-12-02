package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.ResponseEntity;
import self.research.ontology.owlEditor.controller.ExpressionParseController;
import self.research.ontology.owlEditor.controller.ExpressionRequests;
import self.research.ontology.owlEditor.service.collaboration.CollaborativeEditService;

import java.nio.file.Path;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

class ManchesterSuggestionTest {

    @TempDir
    Path dir;

    private OntologyMutationService mutations;
    private ManchesterExpressionService service;

    @BeforeEach
    void setUp() throws Exception {
        mutations = mock(OntologyMutationService.class);
        service = ManchesterLabelParseTest.serviceFor(dir, mutations);
    }

    private ManchesterSyntaxError errorFor(String expression) {
        return assertThrows(ManchesterSyntaxError.class,
                () -> service.parseClassExpression("p", expression, false, "user-1"));
    }

    @Test
    void anUnquotedLabelSuggestsTheQuotedExpression() {
        assertEquals("'has specified numeric value' exactly 1",
                errorFor("has specified numeric value exactly 1").suggestion());
    }

    @Test
    void aMisspeltNameSuggestsItsOneCloseMatch() {
        ManchesterSyntaxError error = errorFor("CardiovascularDataSourc");

        assertEquals("'CardiovascularDataSourc' isn't a class, property or individual in this ontology."
                + " Did you mean 'Cardiovascular Data Source'?", error.getMessage());
        assertEquals("'Cardiovascular Data Source'", error.suggestion());
    }

    @Test
    void noSuggestionWhenTheCloseMatchIsAmbiguous() {
        ManchesterSyntaxError error = errorFor("Persn");

        assertNull(error.suggestion());
        assertFalse(error.getMessage().contains("Did you mean"), error.getMessage());
    }

    @Test
    void noSuggestionWhenTheCorrectedTextStillFails() {
        ManchesterSyntaxError error = errorFor("has specified numeric value exactly");

        assertEquals("'has' isn't a name in this ontology. Names with spaces go in single quotes, like "
                + "'has specified numeric value'.", error.getMessage());
        assertNull(error.suggestion());
    }

    @Test
    void aClassAfterADataPropertyCountNamesTheRange() {
        ManchesterSyntaxError error = errorFor("'has specified numeric value' exactly 1 owl:Thing");

        assertEquals("'has specified numeric value' is a data property, so after the number put a datatype such as "
                + "xsd:decimal, or nothing.", error.getMessage());
        assertEquals("'has specified numeric value' exactly 1", error.suggestion());
    }

    @Test
    void aClassAfterADataPropertyWithoutARangeSuggestsString() {
        ManchesterSyntaxError error = errorFor("note some 'Activity Context'");

        assertEquals("'note' is a data property, so after some put a datatype such as xsd:string.", error.getMessage());
        assertEquals("note some xsd:string", error.suggestion());
    }

    @Test
    void aWrongCaseBuiltInAfterAnObjectPropertyIsCorrected() {
        ManchesterSyntaxError error = errorFor("'has activity context' some owl:thing");

        assertEquals("'owl:thing' isn't a name in this ontology. Names are case-sensitive: did you mean owl:Thing?",
                error.getMessage());
        assertEquals("'has activity context' some owl:Thing", error.suggestion());
    }

    @Test
    void aWrongCaseClassAfterADataPropertyGetsTheDataPropertyMessage() {
        ManchesterSyntaxError error = errorFor("'has specified numeric value' exactly 1 owl:thing");

        assertEquals("'has specified numeric value' is a data property, so after the number put a datatype such as "
                + "xsd:decimal, or nothing.", error.getMessage());
        assertEquals("'has specified numeric value' exactly 1", error.suggestion());
    }

    @Test
    void severalMistakesAreRepairedIntoOneExpressionThatValidates() {
        ManchesterSyntaxError error = errorFor("has specified numeric value exactly 1 owl:thing");

        assertEquals("'has' isn't a name in this ontology. Names with spaces go in single quotes, like "
                + "'has specified numeric value'.", error.getMessage());
        assertEquals("'has specified numeric value' exactly 1", error.suggestion());
    }

    @Test
    void savingNeverAppliesTheSuggestion() throws Exception {
        assertThrows(ManchesterSyntaxError.class, () -> service.addClassExpressionAxiom("p",
                ManchesterLabelParseTest.CVS + "ActivityContext", "SubClassOf", "has specified numeric value exactly 1",
                false, "user-1", "User"));

        verify(mutations, never()).applyRawUpdateWithHistory(anyString(), anyString(), anyBoolean(), any(), any());
    }

    @Test
    void theParseEndpointReturnsTheSuggestion() {
        ExpressionParseController controller = new ExpressionParseController(service, mock(CollaborativeEditService.class));
        ExpressionRequests.ParseExpressionRequest request = new ExpressionRequests.ParseExpressionRequest();
        request.expression = "has specified numeric value exactly 1";

        ResponseEntity<?> response = controller.parseExpression("p", request, "user-1", false);

        assertEquals(400, response.getStatusCode().value());
        assertEquals("'has specified numeric value' exactly 1", ((Map<?, ?>) response.getBody()).get("suggestion"));
    }
}
