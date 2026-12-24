package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class EntityDeclarationsTest {

    private static final String PRE = "PREFIX owl: <http://www.w3.org/2002/07/owl#> PREFIX dcterms: <http://purl.org/dc/terms/> PREFIX ex: <http://ex/> ";
    private SailRepository repository;

    @BeforeEach
    void setUp() {
        repository = new SailRepository(new MemoryStore());
        repository.init();
    }

    @AfterEach
    void tearDown() {
        repository.shutDown();
    }

    private void update(String sparql) {
        try (RepositoryConnection c = repository.getConnection()) {
            c.prepareUpdate(PRE + sparql).execute();
        }
    }

    private boolean ask(String pattern) {
        try (RepositoryConnection c = repository.getConnection()) {
            return c.prepareBooleanQuery(PRE + "ASK { " + pattern + " }").evaluate();
        }
    }

    private long count(String pattern) {
        try (RepositoryConnection c = repository.getConnection()) {
            return c.prepareTupleQuery(PRE + "SELECT * WHERE { " + pattern + " }").evaluate().stream().count();
        }
    }

    @Test
    void anUndeclaredAnnotationPropertyIsDeclaredOnceAndNeverTwice() {
        String creator = "http://purl.org/dc/terms/creator";
        update(EntityDeclarations.declareAnnotationProperty(creator));
        update(EntityDeclarations.declareAnnotationProperty(creator));
        assertTrue(ask("dcterms:creator a owl:AnnotationProperty"));
        assertEquals(1, count("dcterms:creator a ?t"));
    }

    @Test
    void aPropertyAlreadyDeclaredAsAnotherKindIsLeftAlone() {
        update("INSERT DATA { ex:title a owl:DatatypeProperty }");
        update(EntityDeclarations.declareAnnotationProperty("http://ex/title"));
        assertFalse(ask("ex:title a owl:AnnotationProperty"));
        assertTrue(ask("ex:title a owl:DatatypeProperty"));
    }

    @Test
    void aClassIsDeclaredOnlyWhenMissing() {
        update(EntityDeclarations.declareClass("http://www.w3.org/ns/prov#Entity"));
        update(EntityDeclarations.declareClass("http://www.w3.org/ns/prov#Entity"));
        assertEquals(1, count("<http://www.w3.org/ns/prov#Entity> a ?t"));
    }

    @Test
    void builtInVocabularyNeedsNoDeclaration() {
        assertFalse(EntityDeclarations.annotationPropertyNeedsDeclaration("http://www.w3.org/2000/01/rdf-schema#label"));
        assertFalse(EntityDeclarations.annotationPropertyNeedsDeclaration("http://www.w3.org/2002/07/owl#versionInfo"));
        assertFalse(EntityDeclarations.classNeedsDeclaration("http://www.w3.org/2002/07/owl#NamedIndividual"));
        assertTrue(EntityDeclarations.annotationPropertyNeedsDeclaration("http://purl.org/dc/terms/created"));
        assertTrue(EntityDeclarations.classNeedsDeclaration("http://www.w3.org/ns/prov#Entity"));
    }
}
