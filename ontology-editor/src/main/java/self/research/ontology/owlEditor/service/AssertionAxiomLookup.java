package self.research.ontology.owlEditor.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.semanticweb.owlapi.model.OWLNamedIndividual;
import org.semanticweb.owlapi.model.OWLOntology;

import java.util.ArrayList;
import java.util.List;

final class AssertionAxiomLookup {

    static final String CLASS_ASSERTION = "classassertion";
    static final String OBJECT_ASSERTION = "objectpropertyassertion";
    static final String DATA_ASSERTION = "datapropertyassertion";

    private static final ObjectMapper JSON = new ObjectMapper();

    private AssertionAxiomLookup() {
    }

    static boolean handles(String section) {
        return CLASS_ASSERTION.equals(section) || OBJECT_ASSERTION.equals(section) || DATA_ASSERTION.equals(section);
    }

    static List<OWLAxiom> find(OWLOntology ontology, OWLDataFactory df, IRI individualIri, String related,
                               String section, String detail) {
        OWLNamedIndividual individual = df.getOWLNamedIndividual(individualIri);
        IRI relatedIri = IRI.create(related);
        List<OWLAxiom> found = new ArrayList<>();
        if (CLASS_ASSERTION.equals(section)) {
            ontology.getClassAssertionAxioms(individual).stream()
                    .filter(ax -> !ax.getClassExpression().isAnonymous()
                            && ax.getClassExpression().asOWLClass().getIRI().equals(relatedIri))
                    .forEach(found::add);
        } else if (OBJECT_ASSERTION.equals(section)) {
            ontology.getObjectPropertyAssertionAxioms(individual).stream()
                    .filter(ax -> !ax.getProperty().isAnonymous()
                            && ax.getProperty().asOWLObjectProperty().getIRI().equals(relatedIri))
                    .filter(ax -> detail == null || detail.isBlank()
                            || (ax.getObject().isNamed() && ax.getObject().asOWLNamedIndividual().getIRI().toString().equals(detail)))
                    .forEach(found::add);
        } else {
            OWLLiteral wanted = literalOf(df, detail);
            ontology.getDataPropertyAssertionAxioms(individual).stream()
                    .filter(ax -> !ax.getProperty().isAnonymous()
                            && ax.getProperty().asOWLDataProperty().getIRI().equals(relatedIri))
                    .filter(ax -> wanted == null || ax.getObject().equals(wanted))
                    .forEach(found::add);
        }
        return found;
    }

    private static OWLLiteral literalOf(OWLDataFactory df, String detail) {
        if (detail == null || detail.isBlank()) {
            return null;
        }
        try {
            JsonNode node = JSON.readTree(detail);
            String value = node.path("v").asText("");
            String language = node.path("l").asText("");
            String datatype = node.path("d").asText("");
            if (!language.isBlank()) {
                return df.getOWLLiteral(value, language);
            }
            if (!datatype.isBlank() && !"http://www.w3.org/2001/XMLSchema#string".equals(datatype)) {
                return df.getOWLLiteral(value, df.getOWLDatatype(IRI.create(datatype)));
            }
            return df.getOWLLiteral(value);
        } catch (Exception e) {
            throw new IllegalArgumentException("detail must be a JSON object with v and optionally l or d");
        }
    }
}
