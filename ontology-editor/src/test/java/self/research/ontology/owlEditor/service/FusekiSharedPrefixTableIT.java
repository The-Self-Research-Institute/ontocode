package self.research.ontology.owlEditor.service;

import static org.junit.jupiter.api.Assertions.*;

import java.io.IOException;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sparql.SPARQLRepository;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

@Tag("fuseki-local")
@EnabledIfSystemProperty(named = "fuseki.jar", matches = ".+")
class FusekiSharedPrefixTableIT {

    static Process server;
    static int port;
    static Path work;
    static final HttpClient http = HttpClient.newHttpClient();
    static SPARQLRepository repo;

    @BeforeAll
    static void start() throws Exception {
        work = Files.createTempDirectory("fuseki-prefix-work");
        Files.writeString(work.resolve("config.ttl"), """
                PREFIX fuseki: <http://jena.apache.org/fuseki#>
                PREFIX ja: <http://jena.hpl.hp.com/2005/11/Assembler#>
                PREFIX : <#>
                :service a fuseki:Service ;
                  fuseki:name "ds" ;
                  fuseki:endpoint [ fuseki:operation fuseki:gsp-rw ; fuseki:name "data" ] ;
                  fuseki:endpoint [ fuseki:operation fuseki:query ; fuseki:name "sparql" ] ;
                  fuseki:dataset :dataset .
                :dataset a ja:MemoryDataset .
                """);
        try (ServerSocket s = new ServerSocket(0)) {
            port = s.getLocalPort();
        }
        ProcessBuilder pb = new ProcessBuilder(
                Path.of(System.getProperty("java.home"), "bin", "java").toString(),
                "-jar", Path.of(System.getProperty("fuseki.jar")).toAbsolutePath().toString(),
                "--config=" + work.resolve("config.ttl"), "--port=" + port);
        pb.directory(work.toFile());
        pb.redirectErrorStream(true);
        pb.redirectOutput(work.resolve("server.log").toFile());
        server = pb.start();
        long deadline = System.currentTimeMillis() + 90_000;
        while (System.currentTimeMillis() < deadline) {
            try {
                if (http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/$/ping"))
                        .timeout(Duration.ofSeconds(2)).build(), HttpResponse.BodyHandlers.ofString()).statusCode() == 200) {
                    break;
                }
            } catch (IOException e) {
                Thread.sleep(300);
            }
        }
        repo = new PrefixTolerantSparqlRepository("http://localhost:" + port + "/ds/sparql");
        repo.init();
    }

    @AfterAll
    static void stop() {
        if (repo != null) {
            repo.shutDown();
        }
        if (server != null) {
            server.destroyForcibly();
        }
    }

    static void put(String graph, String contentType, String body) throws Exception {
        HttpResponse<String> r = http.send(HttpRequest.newBuilder(
                        URI.create("http://localhost:" + port + "/ds/data?graph=" + graph))
                .header("Content-Type", contentType)
                .PUT(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(2, r.statusCode() / 100, r.body());
    }

    static List<Statement> exportGraph(SPARQLRepository repo, String graph) {
        List<Statement> out = new ArrayList<>();
        AbstractRDFHandler collect = new AbstractRDFHandler() {
            @Override
            public void handleStatement(Statement st) {
                out.add(st);
            }
        };
        try (RepositoryConnection conn = repo.getConnection()) {
            var ctx = conn.getValueFactory().createIRI(graph);
            conn.export(collect, ctx);
        }
        return out;
    }

    @Test
    void badPrefixUploadedForOneGraphDoesNotBreakExportOfAnotherGraph() throws Exception {
        put("http://g/A", "text/turtle",
                "@prefix oboInOwl: <http://www.geneontology.org/formats/oboInOwl#%3> .\n<http://a/x> <http://a/p> <http://a/y> .\n");
        put("http://g/B", "application/n-triples", "<http://b/x> <http://b/p> <http://b/y> .\n");

        SPARQLRepository plain = new SPARQLRepository("http://localhost:" + port + "/ds/sparql");
        plain.init();
        try {
            assertThrows(RuntimeException.class, () -> exportGraph(plain, "http://g/B"),
                    "precondition: a plain repository fails on a poisoned prefix table (this is the bug)");
        } finally {
            plain.shutDown();
        }

        List<Statement> b = exportGraph(repo, "http://g/B");
        assertEquals(1, b.size());
        assertEquals("http://b/x", b.get(0).getSubject().stringValue());
    }

    @Test
    void cleanStoreStillExportsNormally() throws Exception {
        put("http://g/clean", "text/turtle", "@prefix ex: <http://example.org/> .\nex:s ex:p ex:o .\n");
        assertEquals(1, exportGraph(repo, "http://g/clean").size());
    }

    static String bulk(int count, String lateDeclaration) {
        StringBuilder sb = new StringBuilder("@prefix ex: <http://example.org/> .\n");
        for (int i = 0; i < count; i++) {
            sb.append("ex:s").append(i).append(" ex:p \"value ").append(i).append("\" .\n");
        }
        return sb.append(lateDeclaration).toString();
    }

    @Test
    void largeValidFileWithInternationalAndLatePrefixesIsStoredAndExportedInFull() throws Exception {
        String late = "@prefix \u00e9: <http://m\u00fcnchen.example/ns#> .\n\u00e9:a ex:p \"late\" .\n";
        put("http://g/large-valid", "text/turtle", bulk(60000, late));
        assertEquals(60001, exportGraph(repo, "http://g/large-valid").size());
    }

    @Test
    void invalidPrefixLateInLargeFileIsCaughtByTheScanAndStillExportsWithTheTolerantRepository() throws Exception {
        String late = "@prefix bad: <http://www.geneontology.org/formats/oboInOwl#%3rdf> .\nex:z ex:p \"x\" .\n";
        Path file = Files.createTempFile(work, "late", ".ttl");
        Files.writeString(file, bulk(60000, late));
        assertTrue(self.research.ontology.owlEditor.util.NamespaceValidator.headDeclaresInvalidNamespace(file));
        put("http://g/large-late-bad", "text/turtle", Files.readString(file));
        assertEquals(60001, exportGraph(repo, "http://g/large-late-bad").size());
    }
}
