package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.profile.OwlLoadGaps;
import self.research.ontology.common.profile.OwlProfileChecker;
import self.research.ontology.common.profile.OwlProfileLimits;

import java.io.StringWriter;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AddAnnotationDeclarationTest {

    private static final String HEAD = """
            @prefix : <http://ex/> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            <http://ex/o> a owl:Ontology .
            :A a owl:Class . :B a owl:Class .
            """;
    private static final String CREATOR = "http://purl.org/dc/terms/creator";
    private static final String CREATED = "http://purl.org/dc/terms/created";
    private static final String DATE_TIME = "http://www.w3.org/2001/XMLSchema#dateTime";

    private static OntologyMutationService.MutationOp annotation(String iri, String property, String value, String datatype) {
        return new OntologyMutationService.MutationOp("addAnnotation", iri, null, null, property, value, null, null,
                null, null, null, null, null, datatype, null);
    }

    private static long declarations(RealStoreHarness store, String iri) {
        return store.dump().stream()
                .filter(s -> s.getSubject().stringValue().equals(iri) && s.getObject().stringValue().endsWith("#AnnotationProperty"))
                .count();
    }

    @Test
    void addingCreatorAndDateDeclaresBothPropertiesAndEveryProfileStillFits() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD)) {
            store.apply(annotation("http://ex/A", CREATOR, "pranesh", null));
            store.apply(annotation("http://ex/A", CREATED, "2026-12-17T10:00:00Z", DATE_TIME));
            StringWriter turtle = new StringWriter();
            Rio.write(store.dump(), turtle, RDFFormat.TURTLE);
            OWLOntology ontology = OWLManager.createOWLOntologyManager()
                    .loadOntologyFromOntologyDocument(new StringDocumentSource(turtle.toString()));
            Map<String, Object> result = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(50, 0, 0),
                    OwlLoadGaps.of(ontology), () -> false);
            for (Object profile : (List<?>) result.get("profiles")) {
                Map<?, ?> p = (Map<?, ?>) profile;
                assertEquals("conforms", p.get("state"), p.get("profile") + ": " + p.get("violations"));
            }
        }
    }

    @Test
    void twoEntitiesShareOneDeclaration() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD)) {
            store.apply(annotation("http://ex/A", CREATOR, "pranesh", null));
            store.apply(annotation("http://ex/B", CREATOR, "pranesh", null));
            assertEquals(1, declarations(store, CREATOR));
        }
    }

    @Test
    void theCreatorAndTheDateAreDeclaredInTheSameUpdateAsTheCreation() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD)) {
            store.apply(annotation("http://ex/A", CREATOR, "pranesh", null), annotation("http://ex/A", CREATED, "2026-12-17T10:00:00Z", DATE_TIME));
            assertEquals(1, declarations(store, CREATOR));
            assertEquals(1, declarations(store, CREATED));
        }
    }

    @Test
    void builtInAnnotationPropertiesAreNeverDeclared() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD)) {
            store.apply(annotation("http://ex/A", "http://www.w3.org/2000/01/rdf-schema#label", "A", null));
            store.apply(annotation("http://ex/A", "http://www.w3.org/2000/01/rdf-schema#comment", "c", null));
            assertEquals(0, declarations(store, "http://www.w3.org/2000/01/rdf-schema#label"));
            assertEquals(0, declarations(store, "http://www.w3.org/2000/01/rdf-schema#comment"));
        }
    }

    @Test
    void aPropertyTheOntologyAlreadyDeclaresAsADataPropertyIsNotPunned() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD + ":title a owl:DatatypeProperty .\n")) {
            store.apply(annotation("http://ex/A", "http://ex/title", "x", null));
            assertEquals(0, declarations(store, "http://ex/title"));
        }
    }

    @Test
    void aPropertyAlreadyDeclaredAsAnAnnotationPropertyIsNotDeclaredTwice() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD + ":note a owl:AnnotationProperty .\n")) {
            store.apply(annotation("http://ex/A", "http://ex/note", "x", null));
            assertEquals(1, declarations(store, "http://ex/note"));
        }
    }

    @Test
    void anAnnotationWithAnIriValueDeclaresItsPropertyToo() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD)) {
            store.apply(new OntologyMutationService.MutationOp("addAnnotation", "http://ex/A", null, null, "http://ex/source",
                    null, "http://ex/doc", null, null, null, null, null, null, null, null));
            assertEquals(1, declarations(store, "http://ex/source"));
        }
    }

    @Test
    void deletingTheAnnotationKeepsTheDeclarationSoOtherEntitiesStayValid() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD)) {
            store.apply(annotation("http://ex/A", CREATOR, "pranesh", null));
            store.apply(annotation("http://ex/B", CREATOR, "pranesh", null));
            store.apply(new OntologyMutationService.MutationOp("deleteAnnotation", "http://ex/A", null, null, CREATOR,
                    "pranesh", null, null, null, null, null, null, null, null, null));
            assertEquals(1, declarations(store, CREATOR));
            assertTrue(store.ask("<http://ex/B> <" + CREATOR + "> 'pranesh'"));
            assertFalse(store.ask("<http://ex/A> <" + CREATOR + "> ?v"));
        }
    }

    @Test
    void theInMemoryCopyGetsTheSameDeclaration() throws Exception {
        OWLOntology ontology = OWLManager.createOWLOntologyManager().createOntology(IRI.create("http://ex/o"));
        OWLDataFactory df = OWLManager.getOWLDataFactory();
        Optional<OWLAxiom> declared = EntityDeclarations.cacheDeclaration(ontology, df, CREATOR);
        assertTrue(declared.isPresent());
        assertEquals(df.getOWLDeclarationAxiom(df.getOWLAnnotationProperty(IRI.create(CREATOR))), declared.get());
        assertTrue(EntityDeclarations.cacheDeclaration(ontology, df, "http://www.w3.org/2000/01/rdf-schema#label").isEmpty());
        ontology.add(df.getOWLDeclarationAxiom(df.getOWLDataProperty(IRI.create("http://ex/d"))));
        assertTrue(EntityDeclarations.cacheDeclaration(ontology, df, "http://ex/d").isEmpty());
    }
}
