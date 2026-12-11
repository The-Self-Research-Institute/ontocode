package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.model.OWLOntology;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class StableNamingEdgeCasesTest {

    private static final String HEAD = "<?xml version=\"1.0\"?><rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" "
            + "xmlns:rdfs=\"http://www.w3.org/2000/01/rdf-schema#\" xmlns:owl=\"http://www.w3.org/2002/07/owl#\" "
            + "xmlns:ex=\"http://ex.org/\"><owl:Ontology rdf:about=\"http://ex.org/o\"/>"
            + "<owl:ObjectProperty rdf:about=\"http://ex.org/has\"/>"
            + "<owl:DatatypeProperty rdf:about=\"http://ex.org/note\"/>"
            + "<owl:Class rdf:about=\"http://ex.org/Thing\"/>";
    private static final String TAIL = "</rdf:RDF>";

    private OntologyMergeService service;

    @BeforeEach
    void setUp() {
        service = new OntologyMergeService(mock(SparqlDatasetService.class), mock(ProjectImportService.class),
                mock(StorageManager.class), mock(ProjectMetadataService.class), mock(OntologyHistoryService.class));
    }

    private void loadedTwiceIsTheSame(String rdf) throws Exception {
        OWLOntology first = service.loadOntologyFromRdf(rdf);
        OWLOntology second = service.loadOntologyFromRdf(rdf);
        assertEquals(first.getAxioms(), second.getAxioms(), "the same text gave different axioms on two loads");
        assertEquals(java.util.Set.of(), service.collectTouchedIris(first, second));
    }

    @Test
    void anOntologyWithOnlyAHeaderLoadsTwiceTheSame() throws Exception {
        loadedTwiceIsTheSame("<?xml version=\"1.0\"?><rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" "
                + "xmlns:owl=\"http://www.w3.org/2002/07/owl#\"><owl:Ontology rdf:about=\"http://ex.org/o\"/></rdf:RDF>");
    }

    @Test
    void anOntologyWithNoUnnamedItemsLoadsTwiceTheSame() throws Exception {
        loadedTwiceIsTheSame(HEAD + "<owl:NamedIndividual rdf:about=\"http://ex.org/a\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/>"
                + "</owl:NamedIndividual>" + TAIL);
    }

    @Test
    void anUnnamedItemWithNoNamedOwnerLoadsTwiceTheSame() throws Exception {
        loadedTwiceIsTheSame(HEAD
                + "<rdf:Description rdf:nodeID=\"b1\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/>"
                + "<ex:has rdf:nodeID=\"b2\"/></rdf:Description>"
                + "<rdf:Description rdf:nodeID=\"b2\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/></rdf:Description>" + TAIL);
    }

    @Test
    void anUnnamedChainWithNoNamedOwnerIsNamedTheSameOnFortyLoads() throws Exception {
        String rdf = HEAD
                + "<rdf:Description rdf:nodeID=\"b1\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/><ex:has rdf:nodeID=\"b2\"/></rdf:Description>"
                + "<rdf:Description rdf:nodeID=\"b2\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/><ex:has rdf:nodeID=\"b3\"/></rdf:Description>"
                + "<rdf:Description rdf:nodeID=\"b3\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/><ex:note>end</ex:note></rdf:Description>" + TAIL;
        java.util.Set<org.semanticweb.owlapi.model.OWLAxiom> first = service.loadOntologyFromRdf(rdf).getAxioms();
        for (int i = 0; i < 40; i++) {
            assertEquals(first, service.loadOntologyFromRdf(rdf).getAxioms(), "load " + i + " named the items differently");
        }
    }

    @Test
    void aChainOfFiftyUnnamedItemsLoadsTwiceTheSameWithoutOverflow() throws Exception {
        StringBuilder body = new StringBuilder("<owl:NamedIndividual rdf:about=\"http://ex.org/root\"><ex:has rdf:nodeID=\"n0\"/></owl:NamedIndividual>");
        for (int i = 0; i < 50; i++) {
            body.append("<rdf:Description rdf:nodeID=\"n").append(i).append("\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/>");
            if (i < 49) {
                body.append("<ex:has rdf:nodeID=\"n").append(i + 1).append("\"/>");
            }
            body.append("</rdf:Description>");
        }
        loadedTwiceIsTheSame(HEAD + body + TAIL);
    }

    @Test
    void twoUnnamedItemsThatPointAtEachOtherLoadTwiceTheSameAndTerminate() throws Exception {
        String rdf = HEAD + "<owl:NamedIndividual rdf:about=\"http://ex.org/root\"><ex:has rdf:nodeID=\"a\"/></owl:NamedIndividual>"
                + "<rdf:Description rdf:nodeID=\"a\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/><ex:has rdf:nodeID=\"b\"/></rdf:Description>"
                + "<rdf:Description rdf:nodeID=\"b\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/><ex:has rdf:nodeID=\"a\"/></rdf:Description>" + TAIL;
        assertTimeoutPreemptively(java.time.Duration.ofSeconds(20), () -> loadedTwiceIsTheSame(rdf));
    }

    @Test
    void twoThousandUnnamedItemsUnderOneOwnerLoadTwiceTheSameInReasonableTime() throws Exception {
        StringBuilder body = new StringBuilder("<owl:NamedIndividual rdf:about=\"http://ex.org/root\">");
        for (int i = 0; i < 2000; i++) {
            body.append("<ex:has rdf:nodeID=\"k").append(i).append("\"/>");
        }
        body.append("</owl:NamedIndividual>");
        for (int i = 0; i < 2000; i++) {
            body.append("<rdf:Description rdf:nodeID=\"k").append(i).append("\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/>"
                    + "<ex:note>value ").append(i).append("</ex:note></rdf:Description>");
        }
        String rdf = HEAD + body + TAIL;
        assertTimeoutPreemptively(java.time.Duration.ofSeconds(60), () -> loadedTwiceIsTheSame(rdf));
    }

    @Test
    void quotesAccentsAndSymbolsInValuesOfUnnamedItemsLoadTwiceTheSame() throws Exception {
        loadedTwiceIsTheSame(HEAD + "<owl:NamedIndividual rdf:about=\"http://ex.org/a\"><ex:has rdf:nodeID=\"q\"/></owl:NamedIndividual>"
                + "<rdf:Description rdf:nodeID=\"q\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/>"
                + "<ex:note>say &quot;caf\u00e9&quot; &amp; \u4e2d\u6587 &lt;tag&gt;</ex:note></rdf:Description>" + TAIL);
    }

    @Test
    void aRealChangeToAValueOfAnUnnamedItemIsStillSeenAsATouchedOwner() throws Exception {
        String before = HEAD + "<owl:NamedIndividual rdf:about=\"http://ex.org/a\"><ex:has rdf:nodeID=\"q\"/></owl:NamedIndividual>"
                + "<rdf:Description rdf:nodeID=\"q\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/><ex:note>one</ex:note></rdf:Description>" + TAIL;
        String after = before.replace("<ex:note>one</ex:note>", "<ex:note>two</ex:note>");

        java.util.Set<String> touched = service.collectTouchedIris(service.loadOntologyFromRdf(before), service.loadOntologyFromRdf(after));

        assertTrue(touched.contains("http://ex.org/a"), String.valueOf(touched));
    }

    @Test
    void deletingAnUnnamedItemIsSeenAsATouchedOwner() throws Exception {
        String before = HEAD + "<owl:NamedIndividual rdf:about=\"http://ex.org/a\"><ex:has rdf:nodeID=\"q\"/></owl:NamedIndividual>"
                + "<rdf:Description rdf:nodeID=\"q\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/></rdf:Description>" + TAIL;
        String after = HEAD + "<owl:NamedIndividual rdf:about=\"http://ex.org/a\"/>" + TAIL;

        java.util.Set<String> touched = service.collectTouchedIris(service.loadOntologyFromRdf(before), service.loadOntologyFromRdf(after));

        assertTrue(touched.contains("http://ex.org/a"), String.valueOf(touched));
    }

    @Test
    void addingAnUnnamedItemIsSeenAsATouchedOwner() throws Exception {
        String before = HEAD + "<owl:NamedIndividual rdf:about=\"http://ex.org/a\"/>" + TAIL;
        String after = HEAD + "<owl:NamedIndividual rdf:about=\"http://ex.org/a\"><ex:has rdf:nodeID=\"q\"/></owl:NamedIndividual>"
                + "<rdf:Description rdf:nodeID=\"q\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/></rdf:Description>" + TAIL;

        java.util.Set<String> touched = service.collectTouchedIris(service.loadOntologyFromRdf(before), service.loadOntologyFromRdf(after));

        assertTrue(touched.contains("http://ex.org/a"), String.valueOf(touched));
    }

    @Test
    void theOrderOfTheUnnamedItemsInTheFileDoesNotChangeTheResult() throws Exception {
        String one = "<rdf:Description rdf:nodeID=\"x\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/><ex:note>first</ex:note></rdf:Description>";
        String two = "<rdf:Description rdf:nodeID=\"y\"><rdf:type rdf:resource=\"http://ex.org/Thing\"/><ex:note>second</ex:note></rdf:Description>";
        String owner = "<owl:NamedIndividual rdf:about=\"http://ex.org/a\"><ex:has rdf:nodeID=\"x\"/><ex:has rdf:nodeID=\"y\"/></owl:NamedIndividual>";

        OWLOntology forward = service.loadOntologyFromRdf(HEAD + owner + one + two + TAIL);
        OWLOntology reversed = service.loadOntologyFromRdf(HEAD + owner + two + one + TAIL);

        assertEquals(java.util.Set.of(), service.collectTouchedIris(forward, reversed));
    }
}
