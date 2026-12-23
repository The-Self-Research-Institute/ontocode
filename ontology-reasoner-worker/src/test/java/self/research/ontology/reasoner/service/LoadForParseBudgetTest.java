package self.research.ontology.reasoner.service;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.profile.OwlProfileChecker;
import self.research.ontology.common.profile.OwlProfileLimits;
import self.research.ontology.common.profile.TripleBudgetInputStream;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.function.Function;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class LoadForParseBudgetTest {

    private static String triples(int count) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < count; i++) {
            sb.append("<http://example.org/C").append(i).append("> <http://www.w3.org/2000/01/rdf-schema#subClassOf> <http://example.org/Top> .\n");
        }
        return sb.toString();
    }

    @SuppressWarnings("unchecked")
    private static OntologySessionService service(String body) {
        EditorClient editor = mock(EditorClient.class);
        when(editor.loadOntologyStream(anyString(), any(), any())).thenAnswer(invocation -> {
            Function<InputStream, Object> reader = invocation.getArgument(2);
            return reader.apply(new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
        });
        return new OntologySessionService(editor, mock(OntologyCache.class), 500_000L, 1_800_000L, 5_000_000L);
    }

    @Test
    void aStreamOverTheBudgetStopsTheLoadWithTheBudgetException() {
        OntologySessionService sessions = service(triples(50));

        TripleBudgetInputStream.Exceeded e = assertThrows(TripleBudgetInputStream.Exceeded.class,
                () -> sessions.loadForParse("P1", null, 20L));
        assertEquals(20L, e.limit());
    }

    @Test
    void aStreamWithinTheBudgetLoadsNormally() {
        OWLOntology ontology = service(triples(50)).loadForParse("P1", null, 50L);
        try {
            assertEquals(50, ontology.getAxiomCount());
        } finally {
            ontology.getOWLOntologyManager().clearOntologies();
        }
    }

    @Test
    void theProfileCheckLearnsFromTheStreamWhetherTheHeaderIsThere() {
        String header = "<http://example.org/> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Ontology> .\n";

        assertEquals(1, headerProblems(triples(1)));
        assertEquals(0, headerProblems(triples(1) + header));
    }

    private static long headerProblems(String body) {
        OWLOntology ontology = service(body).loadForParse("P1", null, 50L);
        try {
            return OwlProfileChecker.check(ontology, List.of("DL"), new OwlProfileLimits(50, 0, 0), List.of(), () -> false)
                    .toString().split("The ontology header is missing", -1).length - 1;
        } finally {
            ontology.getOWLOntologyManager().clearOntologies();
        }
    }

    @Test
    void noBudgetLoadsTheWholeStream() {
        OWLOntology ontology = service(triples(50)).loadForParse("P1", null);
        try {
            assertEquals(50, ontology.getAxiomCount());
        } finally {
            ontology.getOWLOntologyManager().clearOntologies();
        }
    }
}
