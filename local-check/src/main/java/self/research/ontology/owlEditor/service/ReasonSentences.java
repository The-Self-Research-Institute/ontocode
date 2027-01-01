package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.manchestersyntax.renderer.ManchesterOWLSyntaxOWLObjectRendererImpl;
import org.semanticweb.owlapi.model.*;
import org.semanticweb.owlapi.model.parameters.Imports;
import org.semanticweb.owlapi.vocab.OWLRDFVocabulary;
import self.research.ontology.common.owl.ManchesterNames;

import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;

final class ReasonSentences {

    private final OWLOntology ontology;
    private final ManchesterOWLSyntaxOWLObjectRendererImpl renderer = new ManchesterOWLSyntaxOWLObjectRendererImpl();

    ReasonSentences(OWLOntology ontology) {
        this.ontology = ontology;
        renderer.setShortFormProvider(this::entityName);
    }

    String label(OWLEntity entity) {
        return ManchesterNames.preferredLabel(ontology, entity.getIRI(), Imports.INCLUDED).map(String::trim).orElse(null);
    }

    String name(OWLObject object) {
        if (object instanceof OWLAnonymousIndividual) return "an unnamed entry";
        return object instanceof OWLEntity entity ? entityName(entity) : formal(object);
    }

    String formal(OWLObject object) {
        return renderer.render(object).replaceAll("\\s+", " ");
    }

    String sentence(OWLAxiom axiom, String about) {
        return switch (axiom) {
            case OWLSubClassOfAxiom a -> kindOf(a, about);
            case OWLDisjointClassesAxiom a -> joined(a.classExpressions(), " and ") + " cannot overlap";
            case OWLEquivalentClassesAxiom a -> joined(a.classExpressions(), " is the same as ");
            case OWLClassAssertionAxiom a -> name(a.getIndividual()) + isA(a.getClassExpression());
            case OWLObjectPropertyDomainAxiom a ->
                    "anything that " + name(a.getProperty()) + " something" + isA(a.getDomain());
            case OWLObjectPropertyRangeAxiom a -> "anything reached by " + name(a.getProperty()) + isA(a.getRange());
            case OWLDataPropertyRangeAxiom a -> "every " + name(a.getProperty()) + " must be of type " + name(a.getRange());
            case OWLDataPropertyAssertionAxiom a -> name(a.getSubject()) + " has " + name(a.getProperty()) + " " + name(a.getObject());
            case OWLObjectPropertyAssertionAxiom a -> name(a.getSubject()) + " " + name(a.getProperty()) + " " + name(a.getObject());
            case OWLFunctionalObjectPropertyAxiom a -> name(a.getProperty()) + " allows only one value";
            case OWLFunctionalDataPropertyAxiom a -> name(a.getProperty()) + " allows only one value";
            case OWLInverseFunctionalObjectPropertyAxiom a -> "no two things share the same value of " + name(a.getProperty());
            case OWLTransitiveObjectPropertyAxiom a -> name(a.getProperty()) + " carries on step by step";
            case OWLSymmetricObjectPropertyAxiom a -> name(a.getProperty()) + " works in both directions";
            case OWLAsymmetricObjectPropertyAxiom a -> name(a.getProperty()) + " works in one direction only";
            case OWLIrreflexiveObjectPropertyAxiom a -> "nothing has " + name(a.getProperty()) + " to itself";
            case OWLInverseObjectPropertiesAxiom a -> name(a.getFirstProperty()) + " and " + name(a.getSecondProperty()) + " are the same link from two sides";
            case OWLSubObjectPropertyOfAxiom a -> name(a.getSubProperty()) + " is a kind of " + name(a.getSuperProperty());
            case OWLSubDataPropertyOfAxiom a -> name(a.getSubProperty()) + " is a kind of " + name(a.getSuperProperty());
            default -> name(axiom);
        };
    }

    static Optional<List<String>> asStatement(OWLAxiom axiom) {
        if (axiom instanceof OWLSubClassOfAxiom a && a.getSubClass().isNamed() && a.getSuperClass().isNamed()) {
            return Optional.of(statement(a.getSubClass().asOWLClass(), OWLRDFVocabulary.RDFS_SUBCLASS_OF, a.getSuperClass().asOWLClass()));
        }
        if (axiom instanceof OWLClassAssertionAxiom a && a.getIndividual().isNamed() && a.getClassExpression().isNamed()) {
            return Optional.of(statement(a.getIndividual().asOWLNamedIndividual(), OWLRDFVocabulary.RDF_TYPE, a.getClassExpression().asOWLClass()));
        }
        if (axiom instanceof OWLDisjointClassesAxiom a) {
            return pair(a.classExpressions(), OWLRDFVocabulary.OWL_DISJOINT_WITH);
        }
        if (axiom instanceof OWLEquivalentClassesAxiom a) {
            return pair(a.classExpressions(), OWLRDFVocabulary.OWL_EQUIVALENT_CLASS);
        }
        return Optional.empty();
    }

    private static Optional<List<String>> pair(Stream<OWLClassExpression> expressions, OWLRDFVocabulary predicate) {
        List<OWLClassExpression> classes = expressions.toList();
        if (classes.size() != 2 || !classes.stream().allMatch(OWLClassExpression::isNamed)) return Optional.empty();
        return Optional.of(statement(classes.get(0).asOWLClass(), predicate, classes.get(1).asOWLClass()));
    }

    private static List<String> statement(OWLEntity subject, OWLRDFVocabulary predicate, OWLEntity object) {
        return List.of(subject.getIRI().toString(), predicate.getIRI().toString(), object.getIRI().toString());
    }

    private String entityName(OWLEntity entity) {
        String label = label(entity);
        if (label != null) return label;
        String name = OntologyComparison.fragment(entity.getIRI());
        return name.startsWith("urn:") ? name.substring(name.lastIndexOf(':') + 1) : name;
    }

    private String kindOf(OWLSubClassOfAxiom axiom, String about) {
        boolean same = speaksOf(axiom, about);
        String subject = same ? "it" : name(axiom.getSubClass());
        if (axiom.getSuperClass().isNamed()) return subject + " is a kind of " + name(axiom.getSuperClass());
        return (same ? "it" : "every " + subject) + " must have: " + name(axiom.getSuperClass());
    }

    static boolean speaksOf(OWLAxiom axiom, String about) {
        return axiom instanceof OWLSubClassOfAxiom kind && kind.getSubClass() instanceof OWLClass named
                && named.getIRI().toString().equals(about);
    }

    private String joined(Stream<? extends OWLObject> objects, String separator) {
        return objects.map(this::name).collect(Collectors.joining(separator));
    }

    private String isA(OWLObject object) {
        String word = name(object);
        boolean vowel = !word.isEmpty() && "aeiouAEIOU".indexOf(word.charAt(0)) >= 0;
        return (vowel ? " is an " : " is a ") + word;
    }
}
