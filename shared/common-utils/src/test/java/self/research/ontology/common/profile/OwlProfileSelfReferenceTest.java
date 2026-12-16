package self.research.ontology.common.profile;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.formats.NTriplesDocumentFormat;
import org.semanticweb.owlapi.io.StreamDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.owl.OntologyImports;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OwlProfileSelfReferenceTest {

    private static final String RDF_TYPE = "<http://www.w3.org/1999/02/22-rdf-syntax-ns#type>";
    private static final String OWL = "<http://www.w3.org/2002/07/owl#";

    private static final String SELF_EQUIVALENT_RESTRICTION =
            "<http://e/o> " + RDF_TYPE + " " + OWL + "Ontology> .\n"
            + "<http://e/p> " + RDF_TYPE + " " + OWL + "ObjectProperty> .\n"
            + "_:n " + RDF_TYPE + " " + OWL + "Restriction> .\n"
            + "_:n " + OWL + "onProperty> <http://e/p> .\n"
            + "_:n " + OWL + "minCardinality> \"1\"^^<http://www.w3.org/2001/XMLSchema#int> .\n"
            + "_:n " + OWL + "equivalentClass> _:n .\n";

    @Test
    void aRestrictionThatIsEquivalentToItselfIsCheckedWithoutOverflowingTheStack() throws Exception {
        OWLOntology ontology = OntologyImports.manager().loadOntologyFromOntologyDocument(new StreamDocumentSource(
                new ByteArrayInputStream(SELF_EQUIVALENT_RESTRICTION.getBytes(StandardCharsets.UTF_8)),
                IRI.create("urn:test:self-reference"), new NTriplesDocumentFormat(), "application/n-triples"));

        Map<String, Object> report = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(5, 0, 0),
                OwlLoadGaps.of(ontology), () -> false);

        assertEquals(Boolean.TRUE, report.get("complete"));
        List<?> profiles = (List<?>) report.get("profiles");
        assertEquals(4, profiles.size());
        assertTrue(profiles.stream().allMatch(p -> "violates".equals(((Map<?, ?>) p).get("state"))));
    }
}
