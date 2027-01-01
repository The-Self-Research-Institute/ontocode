package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.BooleanQuery;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class EmptyGraphCheckTest {

    private final RepositoryConnection conn = mock(RepositoryConnection.class);
    private final EmptyGraphCheck check = new EmptyGraphCheck();

    @Test
    void manyEmptyAnswersAskOncePerProject() {
        BooleanQuery ask = mock(BooleanQuery.class);
        when(ask.evaluate()).thenReturn(true);
        when(conn.prepareBooleanQuery(anyString())).thenReturn(ask);

        for (int i = 0; i < 50; i++) {
            check.afterEmptyAnswer(conn, "a", () -> List.of("g"));
            check.afterEmptyAnswer(conn, "b", () -> List.of("g"));
        }

        verify(ask, times(2)).evaluate();
    }

    @Test
    void aFailedCheckNeverSpoilsTheAnswer() {
        when(conn.prepareBooleanQuery(anyString())).thenThrow(new IllegalStateException("closed"));

        assertDoesNotThrow(() -> check.afterEmptyAnswer(conn, "a", () -> List.of("g")));
    }
}
