package self.research.ontology.common.profile;

import org.semanticweb.owlapi.io.RDFLiteral;
import org.semanticweb.owlapi.io.RDFNode;
import org.semanticweb.owlapi.io.RDFParserMetaData;
import org.semanticweb.owlapi.io.RDFTriple;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAnnotation;
import org.semanticweb.owlapi.model.OWLAnnotationValue;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.vocab.OWLRDFVocabulary;

import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

final class NestedAnnotationTriples {

    private static final IRI SOURCE = OWLRDFVocabulary.OWL_ANNOTATED_SOURCE.getIRI();
    private static final IRI PROPERTY = OWLRDFVocabulary.OWL_ANNOTATED_PROPERTY.getIRI();
    private static final IRI TARGET = OWLRDFVocabulary.OWL_ANNOTATED_TARGET.getIRI();
    private static final Set<IRI> PARTS = Set.of(SOURCE, PROPERTY, TARGET);

    private record Note(boolean onOntology, IRI property, String value) {
    }

    private NestedAnnotationTriples() {
    }

    static long alreadyRead(OWLOntology ontology, RDFParserMetaData metaData) {
        Map<RDFNode, List<RDFTriple>> bySubject = metaData.getUnparsedTriples()
                .filter(triple -> PARTS.contains(triple.getPredicate().getIRI()))
                .collect(Collectors.groupingBy(RDFTriple::getSubject));
        bySubject.values().removeIf(triples -> triples.size() != PARTS.size()
                || triples.stream().map(triple -> triple.getPredicate().getIRI()).distinct().count() != PARTS.size());
        if (bySubject.isEmpty()) {
            return 0;
        }
        Set<Note> read = notesWithNotes(ontology);
        return bySubject.values().stream().filter(triples -> read.contains(noteOf(ontology, triples)))
                .count() * PARTS.size();
    }

    private static Note noteOf(OWLOntology ontology, List<RDFTriple> triples) {
        Map<IRI, RDFNode> parts = triples.stream()
                .collect(Collectors.toMap(triple -> triple.getPredicate().getIRI(), RDFTriple::getObject));
        RDFNode source = parts.get(SOURCE);
        boolean onOntology = !source.isAnonymous() && !source.isLiteral()
                && ontology.getOntologyID().getOntologyIRI().filter(source.getIRI()::equals).isPresent();
        if (!onOntology && !source.isAnonymous() || parts.get(PROPERTY).isLiteral()) {
            return null;
        }
        return new Note(onOntology, parts.get(PROPERTY).getIRI(), text(parts.get(TARGET)));
    }

    private static Set<Note> notesWithNotes(OWLOntology ontology) {
        Set<Note> notes = new HashSet<>();
        collect(ontology.annotationsAsList(), true, notes);
        ontology.axioms().filter(axiom -> !axiom.annotationsAsList().isEmpty())
                .forEach(axiom -> collect(axiom.annotationsAsList(), false, notes));
        return notes;
    }

    private static void collect(Collection<OWLAnnotation> annotations, boolean onOntology, Set<Note> notes) {
        for (OWLAnnotation annotation : annotations) {
            if (!annotation.annotationsAsList().isEmpty()) {
                notes.add(new Note(onOntology, annotation.getProperty().getIRI(), text(annotation.getValue())));
                collect(annotation.annotationsAsList(), false, notes);
            }
        }
    }

    private static String text(RDFNode node) {
        return node instanceof RDFLiteral literal
                ? literal(literal.getLexicalValue(), literal.getLang(), literal.getDatatype())
                : node.getIRI().toString();
    }

    private static String text(OWLAnnotationValue value) {
        return value instanceof OWLLiteral literal
                ? literal(literal.getLiteral(), literal.getLang(), literal.getDatatype().getIRI())
                : value.toString();
    }

    private static String literal(String text, String language, IRI datatype) {
        return '"' + text + '"' + (language.isEmpty() ? "^^" + datatype : "@" + language);
    }
}
