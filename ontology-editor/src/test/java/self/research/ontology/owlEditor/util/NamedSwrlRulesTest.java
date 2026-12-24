package self.research.ontology.owlEditor.util;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.formats.RDFXMLDocumentFormat;
import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.SWRLRule;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class NamedSwrlRulesTest {
    private static final String NS = "http://local.test/animals#";
    private static final String SOURCE = "http://ontocode.org/ns#sourceRuleIRI";
    private static final String ENABLED = "http://ontocode.org/ns#enabled";
    private static final String SWRLA = "http://swrl.stanford.edu/ontologies/3.3/swrla.owl#isRuleEnabled";
    private static final String BASE = """
            @prefix : <http://local.test/animals#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix swrl: <http://www.w3.org/2003/11/swrl#> .
            <http://local.test/animals> a owl:Ontology .
            :Parrot a owl:Class .
            :Winged a owl:Class .
            :Polly a owl:NamedIndividual, :Parrot .
            :x a swrl:Variable .
            """;
    private static final String RULE = """
            :WingRule a swrl:Imp ; rdfs:label "Wings" ;
                swrl:body ( [ a swrl:ClassAtom ; swrl:classPredicate :Parrot ; swrl:argument1 :x ] ) ;
                swrl:head ( [ a swrl:ClassAtom ; swrl:classPredicate :Winged ; swrl:argument1 :x ] ) .
            """;
    @TempDir Path dir;

    private OWLOntology load(String ttl) throws Exception {
        Path file = Files.writeString(dir.resolve("input.ttl"), BASE + ttl);
        var manager = OWLManager.createConcurrentOWLOntologyManager();
        var ontology = NamedSwrlRules.load(manager, file);
        assertEquals(BASE + ttl, Files.readString(file));
        assertEquals(IRI.create(file.toFile()), manager.getOntologyDocumentIRI(ontology));
        assertEquals("Turtle", manager.getOntologyFormat(ontology).getKey());
        return ontology;
    }

    private static SWRLRule onlyRule(OWLOntology ontology) {
        assertEquals(1, ontology.getAxiomCount(AxiomType.SWRL_RULE));
        var rule = ontology.axioms(AxiomType.SWRL_RULE).findFirst().orElseThrow();
        assertEquals(1, rule.getBody().size());
        assertEquals(1, rule.getHead().size());
        assertTrue(rule.getBody().toString().contains(NS + "Parrot"));
        assertTrue(rule.getHead().toString().contains(NS + "Winged"));
        return rule;
    }

    private static String annotation(SWRLRule rule, String property) {
        return rule.annotations().filter(a -> a.getProperty().getIRI().toString().equals(property))
                .map(a -> a.getValue().asLiteral().orElseThrow().getLiteral()).findFirst().orElseThrow();
    }

    @Test
    void namedRuleAndDisabledStateSurviveDesktopSaveAndReopen() throws Exception {
        var ontology = load(RULE.replace("a swrl:Imp", "a swrl:Imp ; <" + ENABLED + "> false ; <http://ontocode.org/ns#ruleId> \"w1\""));
        var rule = onlyRule(ontology);
        assertEquals(NS + "WingRule", annotation(rule, SOURCE));
        assertEquals("false", annotation(rule, ENABLED));
        assertEquals("w1", annotation(rule, "http://ontocode.org/ns#ruleId"));
        assertEquals("Wings", annotation(rule, "http://www.w3.org/2000/01/rdf-schema#label"));
        Path saved = dir.resolve("saved.owl");
        try (var out = Files.newOutputStream(saved)) {
            ontology.getOWLOntologyManager().saveOntology(ontology, new RDFXMLDocumentFormat(), out);
        }
        var reopened = NamedSwrlRules.load(OWLManager.createOWLOntologyManager(), saved);
        assertEquals(rule, onlyRule(reopened));
        assertTrue(reopened.containsIndividualInSignature(IRI.create(NS + "Polly")));
    }

    @Test
    void rdfXmlRetainsTheNameEvenIfTheParserRecognizesTheAtoms() throws Exception {
        var file = dir.resolve("named.owl");
        var model = org.eclipse.rdf4j.rio.Rio.parse(new java.io.StringReader(BASE + RULE),
                org.eclipse.rdf4j.rio.RDFFormat.TURTLE);
        try (var output = Files.newOutputStream(file)) {
            org.eclipse.rdf4j.rio.Rio.write(model, output, org.eclipse.rdf4j.rio.RDFFormat.RDFXML);
        }
        var rule = onlyRule(NamedSwrlRules.load(OWLManager.createOWLOntologyManager(), file));
        assertEquals(NS + "WingRule", annotation(rule, SOURCE));
        assertEquals("Wings", annotation(rule, "http://www.w3.org/2000/01/rdf-schema#label"));
    }

    @Test
    void nTriplesRetainsNamedRuleMetadata() throws Exception {
        var file = dir.resolve("named.nt");
        var model = org.eclipse.rdf4j.rio.Rio.parse(new java.io.StringReader(BASE + RULE),
                org.eclipse.rdf4j.rio.RDFFormat.TURTLE);
        try (var output = Files.newOutputStream(file)) {
            org.eclipse.rdf4j.rio.Rio.write(model, output, org.eclipse.rdf4j.rio.RDFFormat.NTRIPLES);
        }
        var rule = onlyRule(NamedSwrlRules.load(OWLManager.createOWLOntologyManager(), file));
        assertEquals(NS + "WingRule", annotation(rule, SOURCE));
        assertEquals("Wings", annotation(rule, "http://www.w3.org/2000/01/rdf-schema#label"));
    }

    @Test
    void ordinaryAndAnonymousFilesGetNoSourceProperty() throws Exception {
        assertFalse(load("").containsAnnotationPropertyInSignature(IRI.create(SOURCE)));
        var rule = onlyRule(load(RULE.replace(":WingRule", "[]")));
        assertEquals(1, rule.getAnnotations().size());
    }

    @Test
    void undeclaredProtegeDisabledFlagStaysOnAnonymousRule() throws Exception {
        var rule = onlyRule(load(RULE.replace(":WingRule", "_:r").replace("a swrl:Imp", "a swrl:Imp ; <" + SWRLA + "> false")));
        assertEquals("false", annotation(rule, SWRLA));
    }

    @Test
    void mixedNamedAndAnonymousRulesRemainDistinct() throws Exception {
        var ontology = load(RULE + RULE.replace(":WingRule", "[]").replace("Wings", "Other"));
        assertEquals(2, ontology.getAxiomCount(AxiomType.SWRL_RULE));
        assertTrue(ontology.axioms(AxiomType.SWRL_RULE).allMatch(r -> r.getBody().size() == 1 && r.getHead().size() == 1));
    }

    @Test
    void missingHeadIsRejectedWithoutWritingInput() throws Exception {
        String broken = RULE.substring(0, RULE.indexOf("swrl:head")) + ".";
        assertThrows(IOException.class, () -> load(broken));
        assertEquals(BASE + broken, Files.readString(dir.resolve("input.ttl")));
    }

    @Test
    void malformedNamedRuleIsRejectedWithoutChangingTheFile() throws Exception {
        String malformed = BASE + RULE.replace("swrl:head",
                "swrl:body ( [ a swrl:ClassAtom ; swrl:classPredicate :Parrot ; swrl:argument1 :x ] ) ; swrl:head");
        Path file = Files.writeString(dir.resolve("malformed-rule.ttl"), malformed);

        var manager = OWLManager.createConcurrentOWLOntologyManager();
        assertThrows(IllegalArgumentException.class,
                () -> NamedSwrlRules.load(manager, file));

        assertEquals(malformed, Files.readString(file));
    }
}
