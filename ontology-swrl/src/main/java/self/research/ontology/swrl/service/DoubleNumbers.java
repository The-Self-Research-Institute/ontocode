package self.research.ontology.swrl.service;

import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLDataPropertyAssertionAxiom;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.semanticweb.owlapi.vocab.OWL2Datatype;

import java.util.regex.Pattern;
import java.util.HashSet;
import java.util.Set;

final class DoubleNumbers {

    private static final Pattern DOUBLE_ONLY_AGGREGATE = Pattern.compile("sqwrl:(sum|avg|median)\\s*\\(");
    private static final Set<OWL2Datatype> EXACT_NUMBERS = Set.of(OWL2Datatype.XSD_INTEGER, OWL2Datatype.XSD_INT,
            OWL2Datatype.XSD_LONG, OWL2Datatype.XSD_SHORT, OWL2Datatype.XSD_BYTE, OWL2Datatype.XSD_DECIMAL,
            OWL2Datatype.XSD_FLOAT, OWL2Datatype.XSD_NON_NEGATIVE_INTEGER, OWL2Datatype.XSD_POSITIVE_INTEGER,
            OWL2Datatype.XSD_NON_POSITIVE_INTEGER, OWL2Datatype.XSD_NEGATIVE_INTEGER, OWL2Datatype.XSD_UNSIGNED_INT,
            OWL2Datatype.XSD_UNSIGNED_LONG, OWL2Datatype.XSD_UNSIGNED_SHORT, OWL2Datatype.XSD_UNSIGNED_BYTE);

    private DoubleNumbers() {
    }

    static boolean neededFor(String queryText) {
        return queryText != null && DOUBLE_ONLY_AGGREGATE.matcher(queryText).find();
    }

    static int apply(OWLOntology ontology) {
        OWLOntologyManager manager = ontology.getOWLOntologyManager();
        OWLDataFactory df = manager.getOWLDataFactory();
        Set<OWLAxiom> stale = new HashSet<>();
        Set<OWLAxiom> converted = new HashSet<>();
        for (OWLDataPropertyAssertionAxiom axiom : ontology.getAxioms(AxiomType.DATA_PROPERTY_ASSERTION)) {
            OWLLiteral literal = axiom.getObject();
            if (!literal.getDatatype().isBuiltIn() || !EXACT_NUMBERS.contains(literal.getDatatype().getBuiltInDatatype())) {
                continue;
            }
            try {
                double value = Double.parseDouble(literal.getLiteral().trim());
                stale.add(axiom);
                converted.add(df.getOWLDataPropertyAssertionAxiom(axiom.getProperty(), axiom.getSubject(),
                        df.getOWLLiteral(value), axiom.getAnnotations()));
            } catch (NumberFormatException ignored) {
            }
        }
        if (!stale.isEmpty()) {
            manager.removeAxioms(ontology, stale);
            manager.addAxioms(ontology, converted);
        }
        return stale.size();
    }
}
