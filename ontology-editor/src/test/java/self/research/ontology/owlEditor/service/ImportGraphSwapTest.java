package self.research.ontology.owlEditor.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.junit.jupiter.api.Test;

class ImportGraphSwapTest {

    private static final String LIVE = "http://ex.org/graph/p1";
    private final ImportGraphSwap swap = new ImportGraphSwap(LIVE);

    @Test
    void stagingNameIsUnderTheLiveGraphButNeverEqualToIt() {
        assertEquals(LIVE + "/import-staging", swap.base());
        assertEquals(LIVE, swap.liveFor(swap.base()));
        assertEquals(LIVE + "/ns/abc", swap.liveFor(swap.base() + "/ns/abc"));
        assertEquals("http://other/graph", swap.liveFor("http://other/graph"));
    }

    @Test
    void mainGraphOnlySwapIsOneRequestInTheRightOrder() {
        String update = swap.swapUpdate(List.of());
        assertTrue(update.startsWith("DELETE { GRAPH <" + LIVE + ">"));
        assertTrue(update.contains("FILTER NOT EXISTS { GRAPH <" + swap.base() + ">"));
        assertTrue(update.contains("INSERT { GRAPH <" + LIVE + ">"));
        assertTrue(update.endsWith("DROP SILENT GRAPH <" + swap.base() + ">"));
        assertFalse(update.contains("CLEAR"));
    }

    @Test
    void stagedPartitionsReplaceTheirLiveGraphAndStaleOnesAreOnlyCleared() {
        swap.track(SimpleValueFactory.getInstance().createIRI(swap.base() + "/ns/a"));
        String update = swap.swapUpdate(List.of(LIVE + "/ns/a", LIVE + "/ns/old"));
        assertTrue(update.contains("CLEAR SILENT GRAPH <" + LIVE + "/ns/a> ; ADD SILENT <" + swap.base()
                + "/ns/a> TO <" + LIVE + "/ns/a> ; DROP SILENT GRAPH <" + swap.base() + "/ns/a>"));
        assertTrue(update.endsWith("CLEAR SILENT GRAPH <" + LIVE + "/ns/old>"));
        assertEquals(1, update.split("CLEAR SILENT GRAPH <" + LIVE + "/ns/a>", -1).length - 1);
        assertFalse(update.endsWith(";"));
    }

    @Test
    void trackReturnsTheSameIri() {
        var iri = SimpleValueFactory.getInstance().createIRI(swap.base() + "/ns/x");
        assertEquals(iri, swap.track(iri));
    }
}
