package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.StringReader;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CitationRemovalTest {

    private static final String ENTITY = "http://www.w3.org/ns/prov#Entity";
    private static final CitationRemoval.Declared TYPES = new CitationRemoval.Declared(List.of(ENTITY), List.of());
    private static final String TITLE = "http://purl.org/dc/elements/1.1/title";
    private static final CitationRemoval.Declared BOTH = new CitationRemoval.Declared(List.of(ENTITY), List.of(TITLE));
    private SailRepository repo;

    @BeforeEach
    void open() {
        repo = new SailRepository(new MemoryStore());
        repo.init();
    }

    @AfterEach
    void close() {
        repo.shutDown();
    }

    private static Model citation(String key) throws Exception {
        return Rio.parse(new StringReader("""
                @prefix dc: <http://purl.org/dc/elements/1.1/> .
                @prefix prov: <http://www.w3.org/ns/prov#> .
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                <urn:citation:%s> a owl:NamedIndividual , prov:Entity ; dc:title "A paper" .
                """.formatted(key)), "", RDFFormat.TURTLE);
    }

    private void run(String sparql) {
        try (RepositoryConnection c = repo.getConnection()) {
            c.prepareUpdate(sparql).execute();
        }
    }

    private boolean ask(String pattern) {
        try (RepositoryConnection c = repo.getConnection()) {
            return c.prepareBooleanQuery("PREFIX owl: <http://www.w3.org/2002/07/owl#> ASK { " + pattern + " }").evaluate();
        }
    }

    @Test
    void removingTheLastCitationAlsoRemovesTheClassDeclarationItAdded() throws Exception {
        run(CitationSparql.insertData(citation("AB")));
        assertTrue(ask("<" + ENTITY + "> a owl:Class"));
        run(CitationRemoval.update("urn:citation:AB", TYPES));
        assertFalse(ask("<urn:citation:AB> ?p ?o"));
        assertFalse(ask("<" + ENTITY + "> a owl:Class"));
        assertTrue(ask("<" + TITLE + "> a owl:AnnotationProperty"));
    }

    @Test
    void theDeclarationStaysWhileAnotherCitationStillUsesIt() throws Exception {
        run(CitationSparql.insertData(citation("AB")));
        run(CitationSparql.insertData(citation("ABC")));
        run(CitationRemoval.update("urn:citation:AB", TYPES));
        assertFalse(ask("<urn:citation:AB> ?p ?o"));
        assertTrue(ask("<urn:citation:ABC> a <" + ENTITY + ">"));
        assertTrue(ask("<" + ENTITY + "> a owl:Class"));
        run(CitationRemoval.update("urn:citation:ABC", TYPES));
        assertFalse(ask("<" + ENTITY + "> a owl:Class"));
    }

    @Test
    void aClassThatTheOntologyAlsoDescribesOrUsesIsKept() throws Exception {
        run(CitationSparql.insertData(citation("AB")));
        run("INSERT DATA { <" + ENTITY + "> <http://www.w3.org/2000/01/rdf-schema#label> \"Entity\" }");
        run(CitationRemoval.update("urn:citation:AB", TYPES));
        assertTrue(ask("<" + ENTITY + "> a owl:Class"));

        run("DELETE WHERE { <" + ENTITY + "> <http://www.w3.org/2000/01/rdf-schema#label> ?l }");
        run("INSERT DATA { <http://ex.org/Report> <http://www.w3.org/2000/01/rdf-schema#subClassOf> <" + ENTITY + "> }");
        run(CitationRemoval.update("urn:citation:AB", TYPES));
        assertTrue(ask("<" + ENTITY + "> a owl:Class"));
    }

    @Test
    void anIdentifierThatCouldBreakTheUpdateIsRefused() {
        assertThrows(IllegalArgumentException.class, () -> CitationRemoval.update("urn:citation:A> ?p ?o } ; DROP ALL ; #", TYPES));
        assertThrows(IllegalArgumentException.class, () -> CitationRemoval.update("urn:citation:AB", new CitationRemoval.Declared(List.of("x> a ?y"), List.of())));
    }

    @Test
    void aPropertyDeclarationGoesWithTheLastCitationButStaysWhileAnythingElseUsesIt() throws Exception {
        run(CitationSparql.insertData(citation("AB")));
        run(CitationSparql.insertData(citation("ABC")));
        run(CitationRemoval.update("urn:citation:AB", BOTH));
        assertTrue(ask("<" + TITLE + "> a owl:AnnotationProperty"));
        run(CitationRemoval.update("urn:citation:ABC", BOTH));
        assertFalse(ask("<" + TITLE + "> a owl:AnnotationProperty"));
        assertFalse(ask("<" + ENTITY + "> a owl:Class"));

        run(CitationSparql.insertData(citation("AB")));
        run("INSERT DATA { <http://ex.org/Pizza> <" + TITLE + "> \"Pizza\" }");
        run(CitationRemoval.update("urn:citation:AB", BOTH));
        assertTrue(ask("<" + TITLE + "> a owl:AnnotationProperty"));
    }

    @Test
    void aPropertyTheOntologyDescribesIsKept() throws Exception {
        run(CitationSparql.insertData(citation("AB")));
        run("INSERT DATA { <" + TITLE + "> <http://www.w3.org/2000/01/rdf-schema#comment> \"Title\" }");
        run(CitationRemoval.update("urn:citation:AB", BOTH));
        assertTrue(ask("<" + TITLE + "> a owl:AnnotationProperty"));
    }

    @Test
    void aCitationInTheStandardShapeLeavesNothingBehindWhenItIsTheLastOne() throws Exception {
        Model model = Rio.parse(new StringReader("""
                @prefix dcterms: <http://purl.org/dc/terms/> .
                @prefix bibo: <http://purl.org/ontology/bibo/> .
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                <urn:citation:NEW1> a owl:NamedIndividual , bibo:Document ;
                    dcterms:title "A paper" ; dcterms:creator "A. Person" , "B. Other" ; bibo:doi "10.1/abc" .
                """), "", RDFFormat.TURTLE);
        run(CitationSparql.insertData(model));
        assertTrue(ask("<http://purl.org/ontology/bibo/Document> a owl:Class"));
        assertTrue(ask("<http://purl.org/dc/terms/creator> a owl:AnnotationProperty"));
        CitationRemoval.Declared declared = new CitationRemoval.Declared(List.of("http://purl.org/ontology/bibo/Document"),
                List.of("http://purl.org/dc/terms/title", "http://purl.org/dc/terms/creator", "http://purl.org/ontology/bibo/doi"));
        run(CitationRemoval.update("urn:citation:NEW1", declared));
        assertFalse(ask("<urn:citation:NEW1> ?p ?o"));
        assertFalse(ask("<http://purl.org/ontology/bibo/Document> a owl:Class"));
        assertFalse(ask("<http://purl.org/dc/terms/creator> a owl:AnnotationProperty"));
        assertFalse(ask("<http://purl.org/ontology/bibo/doi> a owl:AnnotationProperty"));
    }
}
