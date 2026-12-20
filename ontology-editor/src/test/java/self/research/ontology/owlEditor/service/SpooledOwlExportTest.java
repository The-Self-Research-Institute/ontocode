package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.formats.NTriplesDocumentFormat;
import org.semanticweb.owlapi.formats.TurtleDocumentFormat;
import org.semanticweb.owlapi.io.StreamDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.semanticweb.owlapi.model.OWLOntologyStorageException;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import self.research.ontology.common.owl.OntologyImports;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class SpooledOwlExportTest {

    private static final String PREFIX = "<http://ex/";

    private static OWLOntology load(String ntriples) throws Exception {
        OWLOntologyManager manager = OntologyImports.manager();
        return manager.loadOntologyFromOntologyDocument(new StreamDocumentSource(
                new java.io.ByteArrayInputStream(ntriples.getBytes(StandardCharsets.UTF_8)), IRI.create("urn:t:" + System.nanoTime()),
                new NTriplesDocumentFormat(), "application/n-triples"));
    }

    private static String run(StreamingResponseBody body) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        body.writeTo(out);
        return out.toString(StandardCharsets.UTF_8);
    }

    private static String namedCycle() {
        return PREFIX + "A> <http://www.w3.org/2000/01/rdf-schema#subClassOf> " + PREFIX + "B> .\n"
                + PREFIX + "B> <http://www.w3.org/2000/01/rdf-schema#subClassOf> " + PREFIX + "A> .\n"
                + PREFIX + "A> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Class> .\n"
                + PREFIX + "B> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Class> .\n";
    }

    private static String selfEquivalent() {
        String owl = "<http://www.w3.org/2002/07/owl#";
        return "_:n <http://www.w3.org/2002/07/owl#equivalentClass> _:n .\n"
                + "_:n <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> " + owl + "Restriction> .\n"
                + "_:n " + owl + "onProperty> " + PREFIX + "p> .\n"
                + "_:n " + owl + "minCardinality> \"1\"^^<http://www.w3.org/2001/XMLSchema#nonNegativeInteger> .\n"
                + PREFIX + "p> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> " + owl + "ObjectProperty> .\n";
    }

    private static String nestedAnonymous(int depth) {
        String owl = "<http://www.w3.org/2002/07/owl#";
        StringBuilder b = new StringBuilder();
        b.append(PREFIX).append("C> <http://www.w3.org/2000/01/rdf-schema#subClassOf> _:r0 .\n");
        for (int i = 0; i < depth; i++) {
            b.append("_:r").append(i).append(" <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> ").append(owl).append("Restriction> .\n");
            b.append("_:r").append(i).append(' ').append(owl).append("onProperty> ").append(PREFIX).append("p> .\n");
            b.append("_:r").append(i).append(' ').append(owl).append("someValuesFrom> _:r").append(i + 1).append(" .\n");
        }
        b.append("_:r").append(depth).append(" <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> ").append(owl).append("Class> .\n");
        b.append(PREFIX).append("C> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> ").append(owl).append("Class> .\n");
        b.append(PREFIX).append("p> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> ").append(owl).append("ObjectProperty> .\n");
        return b.toString();
    }

    @Test
    void aCyclicHierarchyIsExportedCompletely() throws Exception {
        OWLOntology ontology = load(namedCycle());

        String text = run(SpooledOwlExport.of(ontology, new NTriplesDocumentFormat()).orElseThrow());

        assertTrue(text.contains("subClassOf"), text);
        OWLOntology back = load(text);
        assertEquals(ontology.getAxiomCount(), back.getAxiomCount());
    }

    @Test
    void deeplyNestedAnonymousExpressionsAreExportedCompletely() throws Exception {
        OWLOntology ontology = load(nestedAnonymous(40));

        String text = run(SpooledOwlExport.of(ontology, new TurtleDocumentFormat()).orElseThrow());

        assertTrue(text.contains("someValuesFrom"));
    }

    @Test
    void aClassThatIsEquivalentToItselfGivesNoExportInsteadOfATruncatedSuccess() throws Exception {
        OWLOntology ontology = load(selfEquivalent());

        assertTrue(SpooledOwlExport.of(ontology, new NTriplesDocumentFormat()).isEmpty());
    }

    @Test
    void aWriterFailureGivesNoExportAtAll() throws Exception {
        OWLOntology ontology = mock(OWLOntology.class);
        OWLOntologyManager manager = mock(OWLOntologyManager.class);
        when(ontology.getOWLOntologyManager()).thenReturn(manager);
        doThrow(new OWLOntologyStorageException("disk is full")).when(manager)
                .saveOntology(any(OWLOntology.class), any(org.semanticweb.owlapi.model.OWLDocumentFormat.class),
                        any(java.io.OutputStream.class));

        assertTrue(SpooledOwlExport.of(ontology, new NTriplesDocumentFormat()).isEmpty());
    }

    @Test
    void aStackOverflowInTheWriterGivesNoExportAtAll() throws Exception {
        OWLOntology ontology = mock(OWLOntology.class);
        OWLOntologyManager manager = mock(OWLOntologyManager.class);
        when(ontology.getOWLOntologyManager()).thenReturn(manager);
        doThrow(new StackOverflowError()).when(manager)
                .saveOntology(any(OWLOntology.class), any(org.semanticweb.owlapi.model.OWLDocumentFormat.class),
                        any(java.io.OutputStream.class));

        assertTrue(SpooledOwlExport.of(ontology, new NTriplesDocumentFormat()).isEmpty());
    }
}
