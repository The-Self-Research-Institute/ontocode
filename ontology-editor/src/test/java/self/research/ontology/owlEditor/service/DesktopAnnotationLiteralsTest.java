package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.OWLOntology;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DesktopAnnotationLiteralsTest {

    private static final String NS = "http://example.org/t#";
    private static final String LABEL = "http://www.w3.org/2000/01/rdf-schema#label";

    private static final String ONTOLOGY = """
            Prefix(:=<http://example.org/t#>)
            Prefix(owl:=<http://www.w3.org/2002/07/owl#>)
            Prefix(rdfs:=<http://www.w3.org/2000/01/rdf-schema#>)
            Prefix(xsd:=<http://www.w3.org/2001/XMLSchema#>)
            Ontology(<http://example.org/t>
            Declaration(Class(:Paper))
            AnnotationAssertion(rdfs:label :Paper "Paper"@en)
            AnnotationAssertion(rdfs:label :Paper "Papier"@fr)
            AnnotationAssertion(rdfs:comment :Paper "plain note")
            )
            """;

    private OWLOntology ontology() throws Exception {
        return OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(new StringDocumentSource(ONTOLOGY));
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, String>> literalsOf(Map<String, Object> reply) {
        return (List<Map<String, String>>) reply.get("annotationLiterals");
    }

    private static boolean has(List<Map<String, String>> literals, String property, String value, String language) {
        return literals.stream().anyMatch(l -> property.equals(l.get("property")) && value.equals(l.get("value"))
                && language.equals(l.get("language")));
    }

    @Test
    void theAnnotationsOnlyAnswerCarriesTheLanguageOfEachLabel() throws Exception {
        List<Map<String, String>> literals = literalsOf(new DesktopHierarchyService().buildClassAnnotations(ontology(), NS + "Paper"));

        assertTrue(has(literals, LABEL, "Paper", "en"), literals.toString());
        assertTrue(has(literals, LABEL, "Papier", "fr"), literals.toString());
        assertTrue(has(literals, "http://www.w3.org/2000/01/rdf-schema#comment", "plain note", ""), literals.toString());
        assertEquals(3, literals.size());
    }

    @Test
    void theFullDetailsAnswerCarriesThemToo() throws Exception {
        List<Map<String, String>> literals = literalsOf(new DesktopHierarchyService().buildClassDetails(ontology(), null, NS + "Paper"));

        assertTrue(has(literals, LABEL, "Paper", "en"), literals.toString());
    }
}
