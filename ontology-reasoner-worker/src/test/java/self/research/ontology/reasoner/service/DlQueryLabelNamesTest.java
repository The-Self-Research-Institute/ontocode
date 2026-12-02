package self.research.ontology.reasoner.service;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.formats.NTriplesDocumentFormat;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import self.research.ontology.reasoner.model.ReasoningJob;

import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;

class DlQueryLabelNamesTest {

    private static final String PROJECT = "labels";
    private static final String TURTLE = """
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            @prefix obo: <http://purl.obolibrary.org/obo/> .
            @prefix cvs: <https://w3id.org/sda/cvs#> .
            <https://w3id.org/sda/cvs> a owl:Ontology .
            obo:OBI_0001937 a owl:DatatypeProperty ; rdfs:label "has specified numeric value"@en .
            cvs:Reading a owl:Class ; rdfs:label "Blood Pressure Reading"@en .
            cvs:r1 a owl:NamedIndividual , cvs:Reading ; obo:OBI_0001937 "120.0"^^xsd:decimal .
            cvs:r2 a owl:NamedIndividual , cvs:Reading .
            """;

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> instances(Map<String, Object> result) {
        return (List<Map<String, Object>>) ((Map<String, Object>) result.get("results")).get("instances");
    }

    @Test
    void aDlQueryAcceptsQuotedLabels() throws Exception {
        SnapshotTestSupport.FakeEditor editor = new SnapshotTestSupport.FakeEditor();
        OWLOntologyManager manager = OWLManager.createOWLOntologyManager();
        OWLOntology source = manager.loadOntologyFromOntologyDocument(new StringDocumentSource(TURTLE));
        ByteArrayOutputStream nTriples = new ByteArrayOutputStream();
        manager.saveOntology(source, new NTriplesDocumentFormat(), nTriples);
        editor.published.put(PROJECT, nTriples.toByteArray());
        OntologySessionService sessions = SnapshotTestSupport.sessions(editor);
        sessions.useRuleStage((ontology, rules) -> Optional.of(Set.of()));
        ReasoningJob job = ReasoningJob.builder()
                .jobId("dl")
                .jobType(ReasoningJob.JobType.DL_QUERY)
                .projectId(PROJECT)
                .reasonerType("HERMIT")
                .expression("'Blood Pressure Reading' and 'has specified numeric value' some xsd:decimal")
                .queryTypes(List.of("instances"))
                .build();

        Map<String, Object> result = new ReasoningJobExecutor(sessions, SnapshotTestSupport.snapshots(sessions)).execute(job);

        assertEquals(true, result.get("success"), String.valueOf(result));
        assertEquals(List.of("https://w3id.org/sda/cvs#r1"),
                instances(result).stream().map(item -> item.get("iri")).toList(), String.valueOf(result));
    }
}
