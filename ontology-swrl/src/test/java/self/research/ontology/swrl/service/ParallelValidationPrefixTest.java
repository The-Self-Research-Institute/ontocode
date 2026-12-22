package self.research.ontology.swrl.service;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.OWLOntology;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.swrl.model.ValidationResult;
import self.research.ontology.swrl.repository.SwrlRuleRepository;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.StringJoiner;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ParallelValidationPrefixTest {

    private static final int NAMESPACES = 30;

    @Test
    void manyValidationsOfOneProjectAtOnceGiveEveryNamespaceItsOwnPrefix() throws Exception {
        String document = document();
        String rule = rule();
        for (int round = 0; round < 3; round++) {
            SwrlEngineService service = service(document);
            ExecutorService pool = Executors.newFixedThreadPool(8);
            CountDownLatch start = new CountDownLatch(1);
            try {
                List<Future<ValidationResult>> results = new ArrayList<>();
                for (int i = 0; i < 8; i++) {
                    results.add(pool.submit(() -> {
                        start.await();
                        return service.validateRule("p1", rule);
                    }));
                }
                start.countDown();
                for (Future<ValidationResult> result : results) {
                    ValidationResult validation = result.get();
                    assertTrue(validation.isValid(), "round " + round + ": " + validation.getErrorMessage());
                }
            } finally {
                pool.shutdownNow();
            }
            Map<?, ?> prefixes = (Map<?, ?>) ReflectionTestUtils.getField(service, "projectNamespacePrefixes");
            Map<?, ?> assigned = (Map<?, ?>) prefixes.get("p1");
            assertEquals(NAMESPACES, assigned.size(), "round " + round);
            assertEquals(NAMESPACES, new HashSet<>(assigned.values()).size(), "round " + round + ": " + assigned);
        }
    }

    private static SwrlEngineService service(String document) throws Exception {
        OntologyClientService client = Mockito.mock(OntologyClientService.class);
        Mockito.when(client.fetchOntology(Mockito.anyString())).thenAnswer(i -> load(document));
        Mockito.when(client.fetchOntologyWithStamp(Mockito.anyString(), Mockito.any()))
                .thenAnswer(i -> new OntologyClientService.FetchedOntology(load(document), 1L, null));
        Mockito.when(client.maxAxioms()).thenReturn(1000000L);
        SwrlEngineService service = new SwrlEngineService();
        ReflectionTestUtils.setField(service, "ontologyClient", client);
        ReflectionTestUtils.setField(service, "ruleRepository", Mockito.mock(SwrlRuleRepository.class));
        ReflectionTestUtils.setField(service, "maxInferredAxioms", 1000);
        ReflectionTestUtils.setField(service, "executionTimeoutSeconds", 60);
        ReflectionTestUtils.setField(service, "validationWorkers", 8);
        ReflectionTestUtils.setField(service, "validationQueue", 100);
        ReflectionTestUtils.setField(service, "validationMaxWaitMs", 60000L);
        ReflectionTestUtils.setField(service, "perOwnerActive", 8);
        ReflectionTestUtils.setField(service, "perOwnerWaiting", 100);
        return service;
    }

    private static OWLOntology load(String document) throws Exception {
        return OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(new StringDocumentSource(document));
    }

    private static String document() {
        StringBuilder text = new StringBuilder("@prefix owl: <http://www.w3.org/2002/07/owl#> .\n");
        text.append("<http://example.org/main> a owl:Ontology .\n");
        text.append("<http://example.org/main#Hit> a owl:Class .\n");
        for (int i = 0; i < NAMESPACES; i++) {
            text.append("<http://example.org/n").append(i).append("#C").append(i).append("> a owl:Class .\n");
        }
        return text.toString();
    }

    private static String rule() {
        StringJoiner body = new StringJoiner(" ^ ");
        for (int i = 0; i < NAMESPACES; i++) {
            body.add("C" + i + "(?x)");
        }
        return body + " -> Hit(?x)";
    }
}
