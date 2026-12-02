package self.research.ontology.swrl.service;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.owl.OntologyImports;
import self.research.ontology.swrl.model.ExecutionResult;

import java.time.Duration;
import java.util.Collections;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class SkippedImportNotesTest {

    private static final String ONTOLOGY = """
            @prefix : <http://ex.org/pizza#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            <http://ex.org/pizza> a owl:Ontology ;
                owl:imports <http://www.semanticweb.org/pizzatutorial/ontologies/2026/PizzaImportTest> .
            :Pizza a owl:Class .
            """;

    @BeforeEach
    void onlyOneSiteIsAllowedSoNothingLeavesThisMachine() {
        OntologyImports.configure(OntologyImports.Policy.of("purl.obolibrary.org", false, false, false, 4, null));
    }

    @AfterEach
    void restoreTheDefaultImportRules() {
        OntologyImports.configure(OntologyImports.Policy.defaults());
    }

    @Test
    void anOntologyWithAnUnreachableImportLoadsQuicklyAndTheRunSaysTheImportWasSkipped() throws Exception {
        long started = System.nanoTime();
        OWLOntology ontology = TolerantOntologyLoading.manager().loadOntologyFromOntologyDocument(new StringDocumentSource(ONTOLOGY));
        Duration took = Duration.ofNanos(System.nanoTime() - started);

        ExecutionResult result = new ExecutionResult(true, 1, 0, Collections.emptyList(), null);
        result.setLimitations(List.of("Property-chain facts were made available to the rules."));
        result.setCompletion("completed");
        TolerantOntologyLoading.noteSkippedImports(result, ontology);

        assertThat(took).isLessThan(Duration.ofSeconds(3));
        assertThat(result.getLimitations()).containsExactly("Property-chain facts were made available to the rules.",
                "1 import couldn't be loaded and was skipped: PizzaImportTest");
        assertThat(result.getCompletion()).isEqualTo("completed_with_warnings");
    }

    @Test
    void aRunWithoutSkippedImportsIsLeftAsItIs() throws Exception {
        OWLOntology ontology = TolerantOntologyLoading.manager().loadOntologyFromOntologyDocument(
                new StringDocumentSource(ONTOLOGY.replace(
                        "owl:imports <http://www.semanticweb.org/pizzatutorial/ontologies/2026/PizzaImportTest>", "a owl:Ontology")));
        ExecutionResult result = new ExecutionResult(true, 1, 0, Collections.emptyList(), null);
        result.setCompletion("completed");

        TolerantOntologyLoading.noteSkippedImports(result, ontology);

        assertThat(result.getLimitations()).isNullOrEmpty();
        assertThat(result.getCompletion()).isEqualTo("completed");
    }
}
