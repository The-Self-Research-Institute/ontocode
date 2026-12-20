package self.research.ontology.owlEditor.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ValidNamespacesOnlyTest {

    @Test
    void dropsInvalidPrefixDeclarationsAndKeepsTheRest() {
        Map<String, String> in = new LinkedHashMap<>();
        in.put("owl", "http://www.w3.org/2002/07/owl#");
        in.put("oboInOwl", "http://www.geneontology.org/formats/oboInOwl#%3");
        in.put("ex", "http://example.org/");
        Map<String, String> out = SparqlDatasetService.validNamespacesOnly("p1", in);
        assertEquals(Map.of("owl", "http://www.w3.org/2002/07/owl#", "ex", "http://example.org/"), out);
    }

    @Test
    void validDeclarationsPassUnchanged() {
        Map<String, String> in = Map.of("oboInOwl", "http://www.geneontology.org/formats/oboInOwl#");
        assertEquals(in, SparqlDatasetService.validNamespacesOnly("p1", in));
    }
}
