package self.research.ontology.reasoner.service;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.semanticweb.owlapi.formats.FunctionalSyntaxDocumentFormat;
import org.semanticweb.owlapi.formats.RDFXMLDocumentFormat;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAnnotationAssertionAxiom;
import org.semanticweb.owlapi.model.OWLAnnotationSubject;
import org.semanticweb.owlapi.model.OWLAnonymousIndividual;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLIndividual;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyCreationException;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.semanticweb.owlapi.model.parameters.Imports;
import self.research.ontology.common.owl.OntologyImports;
import self.research.ontology.common.profile.OntologyHeaderWatch;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.StringReader;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

final class W3cOwlLoader {

    private final Map<String, IRI> documents = new HashMap<>();
    private final IRI missing;

    W3cOwlLoader(W3cOwlSuite suite, Path directory) throws IOException {
        missing = IRI.create(directory.resolve("not-in-the-suite.rdf").toUri());
        for (W3cOwlSuite.Imported imported : suite.imported()) {
            String extension = imported.source().functional() ? ".ofn" : ".rdf";
            Path file = directory.resolve("import-" + documents.size() + extension);
            Files.writeString(file, imported.source().text());
            documents.put(imported.location(), IRI.create(file.toUri()));
        }
    }

    OWLOntology load(W3cOwlSuite.Case test, W3cOwlSuite.Source source) throws OWLOntologyCreationException {
        OWLOntologyManager manager = OntologyImports.manager();
        manager.getIRIMappers().clear();
        manager.getIRIMappers().add(iri -> documents.getOrDefault(iri.toString(), missing));
        OWLOntology ontology = manager.loadOntologyFromOntologyDocument(new StringDocumentSource(source.text(), IRI.create(test.iri()),
                source.functional() ? new FunctionalSyntaxDocumentFormat() : new RDFXMLDocumentFormat(), null));
        if (!source.functional()) {
            watchHeader(source.text(), test.iri(), ontology);
        }
        return ontology;
    }

    private static void watchHeader(String rdfXml, String base, OWLOntology ontology) {
        ByteArrayOutputStream triples = new ByteArrayOutputStream();
        try {
            Rio.write(Rio.parse(new StringReader(rdfXml), base, RDFFormat.RDFXML), triples, RDFFormat.NTRIPLES);
            OntologyHeaderWatch watched = new OntologyHeaderWatch(new ByteArrayInputStream(triples.toByteArray()));
            watched.transferTo(OutputStream.nullOutputStream());
            watched.recordOn(ontology);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    static Set<OWLAxiom> logicalAxioms(OWLOntology ontology, OWLOntology declarations) {
        Set<OWLAxiom> axioms = new LinkedHashSet<>();
        ontology.logicalAxioms(Imports.INCLUDED).forEach(axioms::add);
        ontology.axioms(Imports.INCLUDED).filter(OWLAnnotationAssertionAxiom.class::isInstance)
                .map(axiom -> asPropertyAssertion((OWLAnnotationAssertionAxiom) axiom, declarations))
                .filter(axiom -> axiom != null).forEach(axioms::add);
        return axioms;
    }

    private static OWLAxiom asPropertyAssertion(OWLAnnotationAssertionAxiom axiom, OWLOntology declarations) {
        OWLDataFactory factory = declarations.getOWLOntologyManager().getOWLDataFactory();
        IRI property = axiom.getProperty().getIRI();
        OWLIndividual subject = individual(axiom.getSubject(), factory);
        if (declarations.containsObjectPropertyInSignature(property, Imports.INCLUDED)
                && axiom.getValue() instanceof OWLAnnotationSubject value) {
            return factory.getOWLObjectPropertyAssertionAxiom(factory.getOWLObjectProperty(property), subject,
                    individual(value, factory));
        }
        if (declarations.containsDataPropertyInSignature(property, Imports.INCLUDED)
                && axiom.getValue() instanceof OWLLiteral value) {
            return factory.getOWLDataPropertyAssertionAxiom(factory.getOWLDataProperty(property), subject, value);
        }
        return null;
    }

    private static OWLIndividual individual(OWLAnnotationSubject term, OWLDataFactory factory) {
        return term instanceof OWLAnonymousIndividual anonymous ? anonymous : factory.getOWLNamedIndividual((IRI) term);
    }
}
