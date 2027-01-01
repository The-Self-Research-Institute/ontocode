package self.research.ontology.owlEditor.config;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class LoggedQueryTest {

    @Test
    void theWordsLookedForInTheClassTreeAreNotWrittenToTheLogs() {
        String asked = "text=unannounced+drug&draft=true";
        String logged = "text=***REDACTED***&draft=true";

        assertEquals(logged, PerformanceLoggingInterceptor.redactQuery(asked));
        assertEquals(logged, RequestResponseLoggingFilter.redactQuery(asked));
    }
}
