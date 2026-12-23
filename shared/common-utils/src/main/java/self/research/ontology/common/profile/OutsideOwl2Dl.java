package self.research.ontology.common.profile;

import org.semanticweb.owlapi.io.RDFNode;
import org.semanticweb.owlapi.io.RDFParserMetaData;
import org.semanticweb.owlapi.io.RDFTriple;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLDocumentFormat;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.profiles.OWLProfileViolation;
import org.semanticweb.owlapi.profiles.OWLProfileViolationVisitor;
import org.semanticweb.owlapi.profiles.OWLProfileViolationVisitorEx;
import org.semanticweb.owlapi.vocab.OWLRDFVocabulary;
import self.research.ontology.common.owl.OntologyImports;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

final class OutsideOwl2Dl extends OWLProfileViolation {

    private static final String NO_HEADER = "The ontology header is missing: An OWL 2 file must contain one owl:Ontology "
            + "entry that says which ontology it is, and this one has none";
    private static final Set<IRI> BETWEEN_CLASSES = Set.of(
            OWLRDFVocabulary.OWL_EQUIVALENT_CLASS.getIRI(), OWLRDFVocabulary.OWL_DISJOINT_WITH.getIRI());
    private static final Set<IRI> BETWEEN_PROPERTIES = Set.of(
            OWLRDFVocabulary.OWL_EQUIVALENT_PROPERTY.getIRI(), OWLRDFVocabulary.OWL_PROPERTY_DISJOINT_WITH.getIRI());

    private final String text;

    private OutsideOwl2Dl(OWLOntology ontology, String text) {
        super(ontology, null, null);
        this.text = text;
    }

    static List<OWLProfileViolation> in(OWLOntology ontology, List<String> reasonsItWasNotReadCompletely) {
        List<OWLProfileViolation> found = new ArrayList<>();
        if (OntologyHeaderWatch.missingFrom(ontology)) {
            found.add(new OutsideOwl2Dl(ontology, NO_HEADER));
        }
        found.addAll(untypedNames(ontology));
        return found.isEmpty() || OwlLoadGaps.of(ontology).containsAll(reasonsItWasNotReadCompletely) ? found : List.of();
    }

    private static List<OWLProfileViolation> untypedNames(OWLOntology ontology) {
        OWLDocumentFormat format = ontology.getOWLOntologyManager().getOntologyFormat(ontology);
        if (format == null || ontology.importsDeclarations().findAny().isPresent()
                || !OntologyImports.skipped(ontology.getOWLOntologyManager()).isEmpty()
                || !(format.getOntologyLoaderMetaData().orElse(null) instanceof RDFParserMetaData rdf)) {
            return List.of();
        }
        List<RDFTriple> left = rdf.getUnparsedTriples().toList();
        Set<RDFNode> typeNotRead = left.stream()
                .filter(triple -> triple.getPredicate().getIRI().equals(OWLRDFVocabulary.RDF_TYPE.getIRI()))
                .map(RDFTriple::getSubject).collect(Collectors.toSet());
        List<OWLProfileViolation> found = new ArrayList<>();
        for (RDFTriple triple : left) {
            IRI relation = triple.getPredicate().getIRI();
            boolean classes = BETWEEN_CLASSES.contains(relation);
            if (!classes && !BETWEEN_PROPERTIES.contains(relation)) {
                continue;
            }
            Stream.of(triple.getSubject(), triple.getObject())
                    .filter(node -> !node.isLiteral() && !node.isAnonymous() && !typeNotRead.contains(node))
                    .map(RDFNode::getIRI)
                    .filter(name -> !name.isReservedVocabulary() && !isTyped(ontology, name, classes))
                    .findFirst()
                    .ifPresent(name -> found.add(new OutsideOwl2Dl(ontology, "A name is used without saying what it is: "
                            + name + " is used with owl:" + relation.getFragment() + " but is not declared as "
                            + (classes ? "a class or datatype" : "an object or data property"))));
        }
        return found;
    }

    private static boolean isTyped(OWLOntology ontology, IRI name, boolean classes) {
        return classes
                ? ontology.containsClassInSignature(name) || ontology.containsDatatypeInSignature(name)
                : ontology.containsObjectPropertyInSignature(name) || ontology.containsDataPropertyInSignature(name);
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
        return text;
    }
}
