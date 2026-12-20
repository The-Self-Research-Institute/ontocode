package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.profile.OwlLoadGaps;
import self.research.ontology.common.profile.OwlProfileChecker;
import self.research.ontology.common.profile.OwlProfileLimits;

import java.io.StringReader;
import java.io.StringWriter;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CitationDeclarationsTest {

    private static final String CITATION = """
            @prefix dc: <http://purl.org/dc/elements/1.1/> .
            @prefix bibo: <http://purl.org/ontology/bibo/> .
            @prefix prov: <http://www.w3.org/ns/prov#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            <urn:citation:VWPB8LXS> a owl:NamedIndividual , prov:Entity ;
                dc:title "A paper" ; dc:creator "A. Person" ; dc:subject "x" , "y" ;
                bibo:doi "10.1/abc" .
            """;
    private static final String ASK_PREFIXES = "PREFIX owl: <http://www.w3.org/2002/07/owl#> ";

    private static Model model() throws Exception {
        return Rio.parse(new StringReader(CITATION), "", RDFFormat.TURTLE);
    }

    private static void run(SailRepository repo, String sparql) {
        try (RepositoryConnection c = repo.getConnection()) {
            c.prepareUpdate(sparql).execute();
        }
    }

    private static boolean ask(SailRepository repo, String pattern) {
        try (RepositoryConnection c = repo.getConnection()) {
            return c.prepareBooleanQuery(ASK_PREFIXES + "ASK { " + pattern + " }").evaluate();
        }
    }

    @Test
    void everyPropertyAndClassTheCitationUsesIsDeclared() throws Exception {
        SailRepository repo = new SailRepository(new MemoryStore());
        repo.init();
        run(repo, CitationSparql.insertData(model()));
        assertTrue(ask(repo, "<http://purl.org/dc/elements/1.1/title> a owl:AnnotationProperty"));
        assertTrue(ask(repo, "<http://purl.org/dc/elements/1.1/subject> a owl:AnnotationProperty"));
        assertTrue(ask(repo, "<http://purl.org/ontology/bibo/doi> a owl:AnnotationProperty"));
        assertTrue(ask(repo, "<http://www.w3.org/ns/prov#Entity> a owl:Class"));
        assertFalse(ask(repo, "<http://www.w3.org/2002/07/owl#NamedIndividual> a owl:Class"));
        assertFalse(ask(repo, "<http://www.w3.org/1999/02/22-rdf-syntax-ns#type> a owl:AnnotationProperty"));
        repo.shutDown();
    }

    @Test
    void aPropertyTheOntologyAlreadyDeclaredDifferentlyIsNotDeclaredAgain() throws Exception {
        SailRepository repo = new SailRepository(new MemoryStore());
        repo.init();
        run(repo, "INSERT DATA { <http://purl.org/dc/elements/1.1/title> a <http://www.w3.org/2002/07/owl#DatatypeProperty> }");
        run(repo, CitationSparql.insertData(model()));
        assertFalse(ask(repo, "<http://purl.org/dc/elements/1.1/title> a owl:AnnotationProperty"));
        repo.shutDown();
    }

    @Test
    void theSeedsForUndoCoverTheDeclaredNames() throws Exception {
        List<String> declared = CitationSparql.declaredIris(model());
        assertTrue(declared.contains("http://purl.org/dc/elements/1.1/title"));
        assertTrue(declared.contains("http://www.w3.org/ns/prov#Entity"));
        assertFalse(declared.contains("http://www.w3.org/2002/07/owl#NamedIndividual"));
    }

    @Test
    void theOntologyAfterAnInsertHasNoUndeclaredAnnotationPropertyOrClassProblems() throws Exception {
        SailRepository repo = new SailRepository(new MemoryStore());
        repo.init();
        run(repo, CitationSparql.insertData(model()));
        StringWriter out = new StringWriter();
        try (RepositoryConnection c = repo.getConnection()) {
            Rio.write(c.getStatements(null, null, null), out, RDFFormat.TURTLE);
        }
        OWLOntology ontology = OWLManager.createOWLOntologyManager()
                .loadOntologyFromOntologyDocument(new StringDocumentSource(out.toString()));
        Map<String, Object> result = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(50, 0, 0), OwlLoadGaps.of(ontology), () -> false);
        for (Object profile : (List<?>) result.get("profiles")) {
            Map<?, ?> p = (Map<?, ?>) profile;
            assertEquals("conforms", p.get("state"), p.get("profile") + ": " + p.get("violations"));
        }
        repo.shutDown();
    }

    private static final String STANDARD_CITATION = """
            @prefix dcterms: <http://purl.org/dc/terms/> .
            @prefix bibo: <http://purl.org/ontology/bibo/> .
            @prefix foaf: <http://xmlns.com/foaf/0.1/> .
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            <urn:citation:AB12> a owl:NamedIndividual , bibo:Document ;
                dcterms:title "A paper" ; dcterms:creator "Ada Lovelace" , "Alan Turing" ;
                dcterms:issued "2021"^^xsd:gYear ; dcterms:subject "logic" , "proofs" ;
                bibo:doi "10.1/abc" ; foaf:homepage <https://example.org/paper> .
            """;

    @Test
    void aCitationInTheStandardShapeConformsToEveryOwl2ProfileThatTheOntologyOtherwiseConformsTo() throws Exception {
        SailRepository repo = new SailRepository(new MemoryStore());
        repo.init();
        run(repo, CitationSparql.insertData(Rio.parse(new StringReader(STANDARD_CITATION), "", RDFFormat.TURTLE)));
        StringWriter out = new StringWriter();
        try (RepositoryConnection c = repo.getConnection()) {
            Rio.write(c.getStatements(null, null, null), out, RDFFormat.TURTLE);
        }
        OWLOntology ontology = OWLManager.createOWLOntologyManager()
                .loadOntologyFromOntologyDocument(new StringDocumentSource(out.toString()));
        Map<String, Object> result = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(50, 0, 0), OwlLoadGaps.of(ontology), () -> false);
        for (Object profile : (List<?>) result.get("profiles")) {
            Map<?, ?> p = (Map<?, ?>) profile;
            assertEquals("conforms", p.get("state"), p.get("profile") + ": " + p.get("violations"));
        }
        repo.shutDown();
    }
}
