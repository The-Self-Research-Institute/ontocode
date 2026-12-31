package self.research.ontology.plugins.controller;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.client.RestTemplate;
import self.research.ontology.plugins.service.ReasonerService;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ReasonerControllerImportsTest {

    enum Source {
        PROJECT(Map.of()),
        DRAFT(Map.of("userId", "owner-1")),
        WHAT_IF_EXPORT(Map.of("whatIfKey", "k1")),
        WHAT_IF_CONTENT(Map.of("whatIfKey", "k1"));

        private final Map<String, String> request;

        Source(Map<String, String> request) {
            this.request = request;
        }
    }

    @TempDir
    Path dir;

    private final List<String> reached = new CopyOnWriteArrayList<>();
    private final AtomicReference<OWLOntology> reasonedOver = new AtomicReference<>();
    private final ReasonerService reasonerService = mock(ReasonerService.class);
    private final RestTemplate restTemplate = mock(RestTemplate.class);
    private ReasonerController controller;
    private HttpServer inside;

    @BeforeEach
    void setUp() throws Exception {
        inside = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        inside.createContext("/", exchange -> {
            reached.add(exchange.getRequestURI().getPath());
            byte[] body = "<urn:inside> a <http://www.w3.org/2002/07/owl#Class> .".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "text/turtle");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        inside.start();
        controller = new ReasonerController();
        ReflectionTestUtils.setField(controller, "reasonerService", reasonerService);
        ReflectionTestUtils.setField(controller, "restTemplate", restTemplate);
        ReflectionTestUtils.setField(controller, "editorServiceUrl", "http://owl-editor:8083");
        ReflectionTestUtils.setField(controller, "internalToken", "ontocode-internal");
        ReflectionTestUtils.setField(controller, "classifyTimeoutMs", 600_000L);
        when(reasonerService.isConsistent(any(), any())).thenAnswer(call -> {
            reasonedOver.set(call.getArgument(0));
            return true;
        });
    }

    @AfterEach
    void tearDown() {
        inside.stop(0);
    }

    private String insideAddress(String path) {
        return "http://127.0.0.1:" + inside.getAddress().getPort() + path;
    }

    private String serverFile() throws Exception {
        return Files.writeString(dir.resolve("server.ttl"),
                "<urn:server-file> a <http://www.w3.org/2002/07/owl#Class> .").toUri().toString();
    }

    private static String ontology(String... imports) {
        String lines = Arrays.stream(imports)
                .map(address -> "<http://ex.org/onto> owl:imports <" + address + "> .")
                .collect(Collectors.joining("\n"));
        return """
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                <http://ex.org/onto> a owl:Ontology .
                <http://ex.org/onto#Mine> a owl:Class .
                """ + lines;
    }

    private void editorAnswers(String document) {
        when(restTemplate.exchange(anyString(), eq(HttpMethod.GET), any(), eq(byte[].class)))
                .thenReturn(ResponseEntity.ok(document.getBytes(StandardCharsets.UTF_8)));
    }

    private Map<String, Object> consistency(Source source, String document) {
        editorAnswers(document);
        Map<String, String> request = new HashMap<>(source.request);
        if (source == Source.WHAT_IF_CONTENT) {
            request.put("ontologyContent", document);
        }
        ResponseEntity<Map<String, Object>> response = controller.checkConsistency("proj-1", request);
        assertEquals(200, response.getStatusCode().value(), String.valueOf(response.getBody()));
        return response.getBody();
    }

    private boolean reasonedOverClass(String iri) {
        return reasonedOver.get().getImportsClosure().stream()
                .anyMatch(loaded -> loaded.containsClassInSignature(IRI.create(iri)));
    }

    @ParameterizedTest
    @EnumSource(Source.class)
    void internalAddressesAndServerFilesAreNeverOpenedAndTheUserIsTold(Source source) throws Exception {
        Map<String, Object> result = consistency(source, ontology(insideAddress("/inside.ttl"), serverFile()));

        assertEquals(List.of(), reached);
        assertFalse(reasonedOverClass("urn:inside"));
        assertFalse(reasonedOverClass("urn:server-file"));
        assertTrue(reasonedOverClass("http://ex.org/onto#Mine"));
        assertEquals("2 imports couldn't be loaded and were skipped: inside.ttl, server.ttl", result.get("downgradedWarning"));
    }

    @ParameterizedTest
    @EnumSource(Source.class)
    void anOntologyWithoutImportsHasNoNote(Source source) {
        Map<String, Object> result = consistency(source, ontology());

        assertEquals(true, result.get("consistent"));
        assertFalse(result.containsKey("downgradedWarning"));
        assertTrue(reasonedOverClass("http://ex.org/onto#Mine"));
    }

    @Test
    void anXmlEntityCannotOpenAnInternalAddressOrAServerFile() throws Exception {
        String document = """
                <?xml version="1.0"?>
                <!DOCTYPE rdf:RDF SYSTEM "%s" [ <!ENTITY web SYSTEM "%s"> <!ENTITY file SYSTEM "%s"> ]>
                <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
                         xmlns:rdfs="http://www.w3.org/2000/01/rdf-schema#"
                         xmlns:owl="http://www.w3.org/2002/07/owl#">
                  <owl:Class rdf:about="http://ex.org/x#A"><rdfs:label>&web;&file;</rdfs:label></owl:Class>
                </rdf:RDF>
                """.formatted(insideAddress("/dtd"), insideAddress("/entity"), serverFile());

        controller.checkConsistency("proj-1", Map.of("whatIfKey", "k1", "ontologyContent", document));

        assertEquals(List.of(), reached);
        if (reasonedOver.get() != null) {
            assertFalse(reasonedOver.get().axioms().anyMatch(axiom -> axiom.toString().contains("server-file")));
        }
    }

    @Test
    void theOtherReasonerResultsAlsoNameTheSkippedImport() throws Exception {
        editorAnswers(ontology(insideAddress("/inside.ttl")));
        when(reasonerService.getRealizationResults(any(), any())).thenReturn(Map.of());
        when(reasonerService.getClassificationResults(any(), any())).thenReturn(Map.of());
        when(reasonerService.getReasonerStats(any(), any())).thenReturn(new HashMap<>());
        when(reasonerService.explainInconsistency(any(), any(), anyInt(), any())).thenReturn(Map.of("isConsistent", true));
        String note = "1 import couldn't be loaded and was skipped: inside.ttl";

        assertEquals(note, controller.realize("proj-1", Map.of()).getBody().get("downgradedWarning"));
        assertEquals(note, controller.getReasonerStats("proj-1", "HERMIT", null).getBody().get("downgradedWarning"));

        assertEquals(note, controller.explainInconsistency("proj-1", Map.of()).getBody().get("downgradedWarning"));

        String taskId = (String) controller.classify("proj-1", Map.of()).getBody().get("taskId");
        Map<?, ?> tasks = (Map<?, ?>) ReflectionTestUtils.getField(controller, "classifyTasks");
        Map<?, ?> task = (Map<?, ?>) tasks.get(taskId);
        long deadline = System.nanoTime() + 10_000_000_000L;
        while ("RUNNING".equals(task.get("status")) && System.nanoTime() < deadline) {
            Thread.sleep(20);
        }
        assertEquals("COMPLETED", task.get("status"));
        assertEquals(note, task.get("downgradedWarning"));
        assertEquals(List.of(), reached);
    }
}
