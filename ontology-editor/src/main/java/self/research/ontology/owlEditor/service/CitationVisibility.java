package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.model.OWLAnnotationAssertionAxiom;
import org.semanticweb.owlapi.model.OWLClass;
import org.semanticweb.owlapi.model.OWLClassExpression;
import org.semanticweb.owlapi.model.OWLNamedIndividual;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLSubClassOfAxiom;
import org.semanticweb.owlapi.vocab.OWLRDFVocabulary;

import java.util.Set;

public final class CitationVisibility {

    public static final String RECORD_PREFIX = "urn:citation:";
    public static final String BIBO_DOCUMENT = "http://purl.org/ontology/bibo/Document";
    public static final String PROV_ENTITY = "http://www.w3.org/ns/prov#Entity";
    public static final Set<String> CITATION_CLASSES = Set.of(BIBO_DOCUMENT, PROV_ENTITY);

    private static final String LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
    private static final String SUBCLASS_OF = "http://www.w3.org/2000/01/rdf-schema#subClassOf";
    private static final String EQUIVALENT = "http://www.w3.org/2002/07/owl#equivalentClass";
    private static final String THING = "http://www.w3.org/2002/07/owl#Thing";

    private CitationVisibility() {
    }

    public static boolean isRecord(String iri) {
        return iri != null && iri.startsWith(RECORD_PREFIX);
    }

    public static boolean isCitationClassIri(String iri) {
        return iri != null && CITATION_CLASSES.contains(iri);
    }

    public static String notRecord(String var) {
        return "FILTER(!STRSTARTS(STR(" + var + "), \"" + RECORD_PREFIX + "\"))";
    }

    public static String notRecordExpr(String var) {
        return "!STRSTARTS(STR(" + var + "), \"" + RECORD_PREFIX + "\")";
    }

    public static String visibleClass(String var) {
        return notHiddenClass(var).substring("FILTER".length());
    }

    public static String notHiddenClass(String var) {
        return "FILTER(!(" + var + " IN (<" + BIBO_DOCUMENT + ">, <" + PROV_ENTITY + ">))"
                + " || EXISTS { " + var + " <" + LABEL + "> ?cvLabel }"
                + " || EXISTS { " + var + " <" + SUBCLASS_OF + "> ?cvParent . FILTER(?cvParent != <" + THING + ">) }"
                + " || EXISTS { ?cvChild <" + SUBCLASS_OF + "> " + var + " }"
                + " || EXISTS { " + var + " <" + EQUIVALENT + "> ?cvEq }"
                + " || EXISTS { ?cvEqOf <" + EQUIVALENT + "> " + var + " }"
                + " || EXISTS { ?cvInstance a " + var + " . " + notRecord("?cvInstance") + " })";
    }

    public static boolean isHiddenIndividual(OWLNamedIndividual individual) {
        return isRecord(individual.getIRI().toString());
    }

    private static boolean hasRealInstance(OWLOntology source, OWLClass cls) {
        return source.getClassAssertionAxioms(cls).stream()
                .anyMatch(axiom -> !axiom.getIndividual().isNamed()
                        || !isRecord(axiom.getIndividual().asOWLNamedIndividual().getIRI().toString()));
    }

    public static boolean isHiddenClass(OWLOntology ontology, OWLClass cls) {
        if (cls.isAnonymous() || !isCitationClassIri(cls.getIRI().toString())) {
            return false;
        }
        for (OWLOntology source : ontology.getImportsClosure()) {
            for (OWLAnnotationAssertionAxiom axiom : source.getAnnotationAssertionAxioms(cls.getIRI())) {
                if (axiom.getProperty().getIRI().equals(OWLRDFVocabulary.RDFS_LABEL.getIRI())) {
                    return false;
                }
            }
            for (OWLSubClassOfAxiom axiom : source.getSubClassAxiomsForSubClass(cls)) {
                OWLClassExpression parent = axiom.getSuperClass();
                if (!parent.isOWLThing()) {
                    return false;
                }
            }
            if (!source.getSubClassAxiomsForSuperClass(cls).isEmpty()
                    || !source.getEquivalentClassesAxioms(cls).isEmpty()
                    || hasRealInstance(source, cls)) {
                return false;
            }
        }
        return true;
    }
}
