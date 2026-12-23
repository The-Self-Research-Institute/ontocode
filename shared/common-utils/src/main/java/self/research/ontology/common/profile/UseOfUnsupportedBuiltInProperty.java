package self.research.ontology.common.profile;

import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLEntity;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.profiles.OWLProfileViolation;
import org.semanticweb.owlapi.profiles.OWLProfileViolationVisitor;
import org.semanticweb.owlapi.profiles.OWLProfileViolationVisitorEx;

import java.util.Optional;
import java.util.stream.Stream;

final class UseOfUnsupportedBuiltInProperty extends OWLProfileViolation {

    private UseOfUnsupportedBuiltInProperty(OWLOntology ontology, OWLAxiom axiom, OWLEntity property) {
        super(ontology, axiom, property);
    }

    static Stream<OWLProfileViolation> in(String profile, OWLOntology ontology) {
        if (!"RL".equals(profile)) {
            return Stream.empty();
        }
        OWLDataFactory factory = ontology.getOWLOntologyManager().getOWLDataFactory();
        return ontology.importsClosure().flatMap(member -> Stream.<OWLEntity>of(
                        factory.getOWLTopObjectProperty(), factory.getOWLBottomObjectProperty(),
                        factory.getOWLTopDataProperty(), factory.getOWLBottomDataProperty())
                .flatMap(property -> member.referencingAxioms(property)
                        .filter(axiom -> !axiom.isOfType(AxiomType.DECLARATION))
                        .map(axiom -> new UseOfUnsupportedBuiltInProperty(member, axiom, property))));
    }

    @Override
    public void accept(OWLProfileViolationVisitor visitor) {
        visitor.doDefault(this);
    }

    @Override
    public <O> Optional<O> accept(OWLProfileViolationVisitorEx<O> visitor) {
        return visitor.doDefault(this);
    }

    @Override
    public String toString() {
        return toString("Use of a built-in property that OWL 2 RL does not support: %s", getExpression());
    }
}
