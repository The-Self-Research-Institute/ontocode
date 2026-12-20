package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.time.Duration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class ManchesterLongInputTest {

    @TempDir
    Path dir;

    private ManchesterExpressionService service;

    @BeforeEach
    void setUp() throws Exception {
        service = ManchesterLabelParseTest.serviceFor(dir, mock(OntologyMutationService.class));
    }

    private IllegalArgumentException errorFor(String expression) {
        return assertThrows(IllegalArgumentException.class,
                () -> service.parseClassExpression("p", expression, false, "user-1"));
    }

    @Test
    void theDataPropertyHintStillWorksAfterALongPrefix() {
        String expression = "owl:Thing and ".repeat(100) + "note some 'Activity Context'";

        ManchesterSyntaxError error = assertThrows(ManchesterSyntaxError.class,
                () -> service.parseClassExpression("p", expression, false, "user-1"));

        assertEquals("'note' is a data property, so after some put a datatype such as xsd:string.", error.getMessage());
    }

    @Test
    void aHugeLiteralBeforeAnUnknownNameFailsQuickly() {
        String expression = "note value \"" + "a".repeat(200_000) + "\" Persn";

        assertTimeoutPreemptively(Duration.ofSeconds(1), () -> errorFor(expression));
    }

    @Test
    void aHugeUnquotedTokenFailsQuickly() {
        String expression = "note some " + "a".repeat(15_000) + " Persn";

        assertTimeoutPreemptively(Duration.ofSeconds(2), () -> errorFor(expression));
    }

    @Test
    void anExpressionOverTheLimitIsRefusedBeforeParsing() {
        String expression = "owl:Thing and ".repeat(2_000) + "owl:Thing";

        IllegalArgumentException error = assertTimeoutPreemptively(Duration.ofMillis(500), () -> errorFor(expression));

        assertTrue(error.getMessage().contains("too long"), error.getMessage());
    }

    @Test
    void anExpressionJustUnderTheLimitIsStillParsed() throws Exception {
        String expression = "owl:Thing and ".repeat(1_400) + "owl:Thing";

        service.parseClassExpression("p", expression, false, "user-1");
    }
}
