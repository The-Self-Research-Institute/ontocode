package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLClass;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLOntology;

import java.io.StringReader;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CitationVisibilityTest {

    private static final String DATA = """
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix bibo: <http://purl.org/ontology/bibo/> .
            @prefix prov: <http://www.w3.org/ns/prov#> .
            @prefix ex: <http://example.org/> .
            bibo:Document a owl:Class .
            prov:Entity a owl:Class .
            ex:Real a owl:Class ; rdfs:label "Real" .
            <urn:citation:AB12> a owl:NamedIndividual , bibo:Document .
            ex:pizza1 a owl:NamedIndividual , ex:Real .
            """;

    private SailRepository repository;

    @BeforeEach
    void setUp() throws Exception {
        repository = new SailRepository(new MemoryStore());
        repository.init();
        try (RepositoryConnection c = repository.getConnection()) {
            c.add(new StringReader(DATA), "", RDFFormat.TURTLE);
        }
    }

    @AfterEach
    void tearDown() {
        repository.shutDown();
    }

    private List<String> select(String where) {
        List<String> found = new ArrayList<>();
        try (RepositoryConnection c = repository.getConnection();
             TupleQueryResult result = c.prepareTupleQuery("SELECT ?x WHERE { " + where + " }").evaluate()) {
            while (result.hasNext()) {
                found.add(result.next().getValue("x").stringValue());
            }
        }
        found.sort(String::compareTo);
        return found;
    }

    private String classes() {
        return "?x a <http://www.w3.org/2002/07/owl#Class> . " + CitationVisibility.notHiddenClass("?x");
    }

    private void add(String triples) {
        try (RepositoryConnection c = repository.getConnection()) {
            c.prepareUpdate("INSERT DATA { " + triples + " }").execute();
        }
    }

    @Test
    void aBareCitationClassIsHiddenAndARealClassIsNot() {
        assertEquals(List.of("http://example.org/Real"), select(classes()));
    }

    @Test
    void aLabelledCitationClassStaysVisible() {
        add("<http://purl.org/ontology/bibo/Document> <http://www.w3.org/2000/01/rdf-schema#label> \"Document\" .");
        assertEquals(List.of("http://example.org/Real", "http://purl.org/ontology/bibo/Document"), select(classes()));
    }

    @Test
    void aCitationClassWithASubclassOrASuperclassStaysVisible() {
        add("<http://example.org/Paper> <http://www.w3.org/2000/01/rdf-schema#subClassOf> <http://purl.org/ontology/bibo/Document> .");
        add("<http://www.w3.org/ns/prov#Entity> <http://www.w3.org/2000/01/rdf-schema#subClassOf> <http://example.org/Real> .");
        List<String> visible = select(classes());
        assertTrue(visible.contains("http://purl.org/ontology/bibo/Document"));
        assertTrue(visible.contains("http://www.w3.org/ns/prov#Entity"));
    }

    @Test
    void aCitationClassWithARealIndividualStaysVisible() {
        add("<http://example.org/pizza2> a <http://www.w3.org/2002/07/owl#NamedIndividual> , <http://purl.org/ontology/bibo/Document> .");
        assertTrue(select(classes()).contains("http://purl.org/ontology/bibo/Document"));
    }

    @Test
    void aCitationClassEquivalentToAnotherClassStaysVisible() {
        add("<http://example.org/Paper> <http://www.w3.org/2002/07/owl#equivalentClass> <http://www.w3.org/ns/prov#Entity> .");
        assertTrue(select(classes()).contains("http://www.w3.org/ns/prov#Entity"));
    }

    @Test
    void aSubclassOfThingOnlyIsStillBare() {
        add("<http://purl.org/ontology/bibo/Document> <http://www.w3.org/2000/01/rdf-schema#subClassOf> <http://www.w3.org/2002/07/owl#Thing> .");
        assertEquals(List.of("http://example.org/Real"), select(classes()));
    }

    @Test
    void citationRecordsAreHiddenFromIndividualsAndRealOnesAreNot() {
        assertEquals(List.of("http://example.org/pizza1"),
                select("?x a <http://www.w3.org/2002/07/owl#NamedIndividual> . " + CitationVisibility.notRecord("?x")));
    }

    @Test
    void theOwlApiRuleMatchesTheSparqlRule() throws Exception {
        var manager = OWLManager.createOWLOntologyManager();
        OWLDataFactory df = manager.getOWLDataFactory();
        OWLOntology ontology = manager.createOntology();
        OWLClass document = df.getOWLClass(IRI.create(CitationVisibility.BIBO_DOCUMENT));
        OWLClass entity = df.getOWLClass(IRI.create(CitationVisibility.PROV_ENTITY));
        OWLClass real = df.getOWLClass(IRI.create("http://example.org/Real"));
        ontology.add(df.getOWLDeclarationAxiom(document));
        ontology.add(df.getOWLDeclarationAxiom(entity));
        ontology.add(df.getOWLDeclarationAxiom(real));
        assertTrue(CitationVisibility.isHiddenClass(ontology, document));
        assertTrue(CitationVisibility.isHiddenClass(ontology, entity));
        assertFalse(CitationVisibility.isHiddenClass(ontology, real));
        var record = df.getOWLClassAssertionAxiom(document, df.getOWLNamedIndividual(IRI.create("urn:citation:ZZ")));
        ontology.add(record);
        assertTrue(CitationVisibility.isHiddenClass(ontology, document));
        var realInstance = df.getOWLClassAssertionAxiom(document, df.getOWLNamedIndividual(IRI.create("http://example.org/pizza2")));
        ontology.add(realInstance);
        assertFalse(CitationVisibility.isHiddenClass(ontology, document));
        ontology.remove(realInstance);
        var equivalent = df.getOWLEquivalentClassesAxiom(entity, df.getOWLClass(IRI.create("http://example.org/Paper")));
        ontology.add(equivalent);
        assertFalse(CitationVisibility.isHiddenClass(ontology, entity));
        ontology.remove(equivalent);
        ontology.add(df.getOWLSubClassOfAxiom(df.getOWLClass(IRI.create("http://example.org/Paper")), document));
        assertFalse(CitationVisibility.isHiddenClass(ontology, document));
        ontology.add(df.getOWLAnnotationAssertionAxiom(df.getRDFSLabel(), entity.getIRI(), df.getOWLLiteral("Entity")));
        assertFalse(CitationVisibility.isHiddenClass(ontology, entity));
        assertTrue(CitationVisibility.isHiddenIndividual(df.getOWLNamedIndividual(IRI.create("urn:citation:AB12"))));
        assertFalse(CitationVisibility.isHiddenIndividual(df.getOWLNamedIndividual(IRI.create("http://example.org/pizza1"))));
    }
}
