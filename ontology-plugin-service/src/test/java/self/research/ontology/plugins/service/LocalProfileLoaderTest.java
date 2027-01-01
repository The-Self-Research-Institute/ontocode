package self.research.ontology.plugins.service;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.profile.OwlProfileChecker;
import self.research.ontology.common.profile.OwlProfileLimits;
import self.research.ontology.common.profile.TripleBudgetInputStream;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class LocalProfileLoaderTest {

    private static final String ONE_CLASS =
            "<http://x/A> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Class> .\n";

    private HttpServer editor;
    private final List<String> requests = new CopyOnWriteArrayList<>();
    private final List<String> tokens = new CopyOnWriteArrayList<>();
    private volatile int status = 200;
    private volatile String body = ONE_CLASS;

    @BeforeEach
    void setUp() throws Exception {
        editor = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        editor.createContext("/internal/reasoning", exchange -> {
            requests.add(exchange.getRequestURI().getRawPath() + "?" + exchange.getRequestURI().getRawQuery());
            tokens.add(String.valueOf(exchange.getRequestHeaders().getFirst("X-Ontocode-Internal-Token")));
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, status == 200 ? bytes.length : -1);
            if (status == 200) {
                exchange.getResponseBody().write(bytes);
            }
            exchange.close();
        });
        editor.start();
    }

    @AfterEach
    void tearDown() {
        editor.stop(0);
    }

    private LocalProfileLoader loader(long maxTriples) {
        return new LocalProfileLoader("http://127.0.0.1:" + editor.getAddress().getPort(), "secret-token", maxTriples);
    }

    @Test
    void loadsExactlyTheNamedProjectForASavedCheck() {
        OWLOntology ontology = loader(100).load("P--child", null);

        assertEquals(1, ontology.getAxiomCount());
        assertEquals(List.of("/internal/reasoning/P--child/export.nt?null"), requests);
        assertEquals(List.of("secret-token"), tokens);
    }

    @Test
    void theProfileCheckLearnsFromTheExportWhetherTheHeaderIsThere() {
        assertEquals("violates", dlState());

        body = ONE_CLASS + "<http://x> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Ontology> .\n";
        assertEquals("conforms", dlState());
    }

    private Object dlState() {
        Map<String, Object> report = OwlProfileChecker.check(loader(100).load("P1", null), List.of("DL"),
                new OwlProfileLimits(50, 0, 0), List.of(), () -> false);
        return ((Map<?, ?>) ((List<?>) report.get("profiles")).get(0)).get("state");
    }

    @Test
    void aDraftIsAskedForByItsOwnerAndNeverFallsBackToAnotherProject() {
        loader(100).load("P--child", "owner-1");

        assertEquals(List.of("/internal/reasoning/P--child/export.nt?userId=owner-1"), requests);
    }

    @Test
    void aMissingProjectIsNotRetriedUnderTheParentId() {
        status = 404;

        assertThrows(LocalProfileLoader.NotFound.class, () -> loader(100).load("P--child", null));
        assertEquals(1, requests.size());
    }

    @Test
    void anOversizedDraftStopsWhileStreamingBeforeItIsFullyRead() {
        body = ONE_CLASS.repeat(50);

        TripleBudgetInputStream.Exceeded stop = assertThrows(TripleBudgetInputStream.Exceeded.class,
                () -> loader(10).load("P1", "owner-1"));

        assertEquals(10L, stop.limit());
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.NullAndEmptySource
    @org.junit.jupiter.params.provider.ValueSource(strings = {".", "..", "%2e%2e", "a/b", "a\\b", "../admin"})
    void aBadProjectIdIsRefusedAndNeverReachesTheEditor(String id) {
        assertThrows(IllegalArgumentException.class, () -> loader(100).load(id, null));
        assertEquals(List.of(), requests);
        assertEquals(List.of(), tokens);
    }
}
