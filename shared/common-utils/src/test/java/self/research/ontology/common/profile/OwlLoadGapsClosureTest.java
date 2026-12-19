package self.research.ontology.common.profile;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import com.google.common.collect.ArrayListMultimap;
import org.semanticweb.owlapi.io.RDFOntologyHeaderStatus;
import org.semanticweb.owlapi.io.RDFParserMetaData;
import org.semanticweb.owlapi.io.RDFResourceIRI;
import org.semanticweb.owlapi.io.RDFTriple;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.MissingImportHandlingStrategy;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OwlLoadGapsClosureTest {

    private static final String PREFIXES = "@prefix owl: <http://www.w3.org/2002/07/owl#> .\n"
            + "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n";

    private static OWLOntologyManager manager() {
        OWLOntologyManager manager = OWLManager.createOWLOntologyManager();
        manager.getIRIMappers().add(iri -> IRI.create("file:///no-such-folder/" + Math.abs(iri.toString().hashCode()) + ".owl"));
        manager.setOntologyLoaderConfiguration(manager.getOntologyLoaderConfiguration()
                .setMissingImportHandlingStrategy(MissingImportHandlingStrategy.SILENT));
        return manager;
    }

    private static OWLOntology turtle(OWLOntologyManager manager, String iri, String imports, String body) throws Exception {
        StringBuilder doc = new StringBuilder(PREFIXES).append('<').append(iri).append("> a owl:Ontology");
        for (String imported : imports.isEmpty() ? new String[0] : imports.split(",")) {
            doc.append(" ;\n owl:imports <").append(imported).append('>');
        }
        doc.append(" .\n").append(body);
        return manager.loadOntologyFromOntologyDocument(new StringDocumentSource(doc.toString()));
    }

    @Test
    void aMissingImportTwoLevelsDownIsAGap() throws Exception {
        OWLOntologyManager manager = manager();
        turtle(manager, "http://example.org/b", "http://example.invalid/c", "");
        OWLOntology a = turtle(manager, "http://example.org/a", "http://example.org/b", "");

        List<String> gaps = OwlLoadGaps.of(a);

        assertTrue(gaps.stream().anyMatch(g -> g.contains("http://example.invalid/c")), gaps.toString());
    }

    @Test
    void unreadableTriplesInAnImportedOntologyAreAGapAndNameTheImport() throws Exception {
        OWLOntologyManager manager = manager();
        OWLOntology b = turtle(manager, "http://example.org/b", "", "");
        manager.getOntologyFormat(b).setOntologyLoaderMetaData(new RDFParserMetaData(RDFOntologyHeaderStatus.PARSED_ONE_HEADER, 3,
                Set.of(new RDFTriple(new RDFResourceIRI(IRI.create("urn:s")), new RDFResourceIRI(IRI.create("urn:p")), new RDFResourceIRI(IRI.create("urn:o")))), ArrayListMultimap.create()));
        OWLOntology a = turtle(manager, "http://example.org/a", "http://example.org/b", "");

        List<String> gaps = OwlLoadGaps.of(a);

        assertTrue(gaps.stream().anyMatch(g -> g.contains("http://example.org/b") && g.contains("triples")), gaps.toString());
    }

    @Test
    void theSameMissingImportReachedThroughTwoPathsIsListedOnce() throws Exception {
        OWLOntologyManager manager = manager();
        turtle(manager, "http://example.org/b", "http://example.invalid/d", "");
        turtle(manager, "http://example.org/c", "http://example.invalid/d", "");
        OWLOntology a = turtle(manager, "http://example.org/a", "http://example.org/b,http://example.org/c", "");

        List<String> gaps = OwlLoadGaps.of(a);

        assertEquals(1, gaps.stream().filter(g -> g.contains("http://example.invalid/d")).count(), gaps.toString());
    }

    @Test
    void circularImportsTerminateAndAreNotGaps() throws Exception {
        OWLOntologyManager manager = manager();
        turtle(manager, "http://example.org/b", "http://example.org/a", "");
        OWLOntology a = turtle(manager, "http://example.org/a", "http://example.org/b", "");
        manager.getImportedOntology(a.importsDeclarations().findFirst().orElseThrow());

        List<String> gaps = OwlLoadGaps.of(a);

        assertTrue(gaps.stream().noneMatch(g -> g.contains("http://example.org/a")), gaps.toString());
    }

    @Test
    void aFullyLoadedClosureHasNoGaps() throws Exception {
        OWLOntologyManager manager = manager();
        turtle(manager, "http://example.org/c", "", "<http://example.org/c#X> a owl:Class .\n");
        turtle(manager, "http://example.org/b", "http://example.org/c", "");
        OWLOntology a = turtle(manager, "http://example.org/a", "http://example.org/b", "");

        assertEquals(List.of(), OwlLoadGaps.of(a));
    }
}
