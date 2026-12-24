package self.research.ontology.owlEditor.service.search;

import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.service.search.EntitySearch.EntityType;
import self.research.ontology.owlEditor.service.search.EntitySearch.SearchRequest;

import java.io.StringReader;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class EntitySearchSparqlCitationTest {

    private static final String DATA = """
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix bibo: <http://purl.org/ontology/bibo/> .
            @prefix ex: <http://example.org/> .
            bibo:Document a owl:Class .
            ex:Real a owl:Class ; rdfs:label "Real" .
            <urn:citation:AB12> a owl:NamedIndividual , bibo:Document ; rdfs:label "Real paper" .
            ex:real1 a owl:NamedIndividual , ex:Real ; rdfs:label "Real one" .
            """;

    private List<String> candidates(EntityType type) throws Exception {
        SailRepository repository = new SailRepository(new MemoryStore());
        repository.init();
        try (RepositoryConnection c = repository.getConnection()) {
            c.add(new StringReader(DATA), "", RDFFormat.TURTLE);
            SearchRequest request = new SearchRequest(SearchMatcher.of("e", false, false, false, false),
                    EntityType.parse(null), false, true, false, 5000, true);
            String query = "PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> "
                    + "PREFIX owl: <http://www.w3.org/2002/07/owl#> " + EntitySearchSparql.candidateQuery(type, request);
            List<String> found = new ArrayList<>();
            try (TupleQueryResult result = c.prepareTupleQuery(query).evaluate()) {
                while (result.hasNext()) {
                    found.add(result.next().getValue("e").stringValue());
                }
            }
            return found;
        } finally {
            repository.shutDown();
        }
    }

    @Test
    void theCitationRecordIsNotACandidate() throws Exception {
        assertEquals(List.of("http://example.org/real1"), candidates(EntityType.INDIVIDUAL));
    }

    @Test
    void theBareCitationClassIsNotACandidate() throws Exception {
        assertEquals(List.of("http://example.org/Real"), candidates(EntityType.CLASS));
    }
}
