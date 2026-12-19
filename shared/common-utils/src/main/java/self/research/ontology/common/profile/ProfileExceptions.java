package self.research.ontology.common.profile;

import org.semanticweb.owlapi.formats.RDFDocumentFormat;
import org.semanticweb.owlapi.model.OWLAnnotationProperty;
import org.semanticweb.owlapi.model.OWLDatatype;
import org.semanticweb.owlapi.model.OWLObjectIntersectionOf;
import org.semanticweb.owlapi.profiles.OWLProfileViolation;
import org.semanticweb.owlapi.profiles.violations.InsufficientOperands;
import org.semanticweb.owlapi.profiles.violations.UseOfNonSubClassExpression;
import org.semanticweb.owlapi.profiles.violations.UseOfIllegalDataRange;
import org.semanticweb.owlapi.profiles.violations.UseOfUndeclaredAnnotationProperty;
import org.semanticweb.owlapi.vocab.OWL2Datatype;

final class ProfileExceptions {
    private ProfileExceptions() {}

    static boolean applies(String profile, OWLProfileViolation violation) {
        if (violation instanceof UseOfUndeclaredAnnotationProperty
                && violation.getExpression() instanceof OWLAnnotationProperty property) {
            return property.getIRI().toString().equals("urn:ontocode:health:shacl-shapes");
        }
        if ("RL".equals(profile) && violation instanceof UseOfIllegalDataRange
                && violation.getExpression() instanceof OWLDatatype datatype) {
            return OWL2Datatype.XSD_UNSIGNED_INT.getIRI().equals(datatype.getIRI());
        }
        if ((violation instanceof InsufficientOperands
                || ("QL".equals(profile) && violation instanceof UseOfNonSubClassExpression))
                && violation.getExpression() instanceof OWLObjectIntersectionOf intersection
                && intersection.getOperands().size() == 1 && !intersection.getOperands().iterator().next().isAnonymous()) {
            var ontology = violation.getOntology();
            return ontology.getOWLOntologyManager().getOntologyFormat(ontology) instanceof RDFDocumentFormat;
        }
        return false;
    }
}
