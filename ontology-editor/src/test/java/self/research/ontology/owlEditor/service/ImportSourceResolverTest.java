package self.research.ontology.owlEditor.service;

import com.sun.net.httpserver.HttpServer;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import self.research.ontology.common.owl.ImportCheck;
import self.research.ontology.common.owl.OntologyImports;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ImportSourceResolverTest {

    @TempDir
    Path dir;

    private HttpServer server;
    private final AtomicInteger hits = new AtomicInteger();
    private ImportSourceResolver resolver;

    @BeforeEach
    void setUp() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/onto.ttl", exchange -> {
            hits.incrementAndGet();
            byte[] body = """
                    @prefix owl: <http://www.w3.org/2002/07/owl#> .
                    <http://ex.org/imported> a owl:Ontology .
                    <http://ex.org/imported#A> a owl:Class .
                    <http://ex.org/imported#B> a owl:Class .
                    """.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.createContext("/missing.owl", exchange -> {
            hits.incrementAndGet();
            exchange.sendResponseHeaders(404, -1);
            exchange.close();
        });
        server.start();
        OntologyImports.configure(OntologyImports.Policy.of("127.0.0.1", true, true, false, 4, dir.resolve("cache")));
        StorageManager storage = mock(StorageManager.class);
        when(storage.projectDir("proj-1")).thenReturn(dir.resolve("proj-1"));
        resolver = new ImportSourceResolver(storage, file -> RDFFormat.TURTLE);
    }

    @AfterEach
    void tearDown() {
        server.stop(0);
        OntologyImports.configure(OntologyImports.Policy.defaults());
    }

    private String url(String path) {
        return "http://127.0.0.1:" + server.getAddress().getPort() + path;
    }

    @Test
    void aReachableImportIsMergedWithoutItsOntologyHeader() {
        ProjectImportService.ImportFetchResult result = resolver.fetchImportContent("proj-1", url("/onto.ttl"));

        assertThat(result.status()).isEqualTo(ProjectImportService.ImportFetchStatus.LOADED);
        assertThat(result.tripleCount()).isEqualTo(2);
    }

    @Test
    void anUnreachableImportIsStillDeclaredAndExplained() {
        ProjectImportService.ImportFetchResult result = resolver.fetchImportContent("proj-1", url("/missing.owl"));

        assertThat(result.status()).isEqualTo(ProjectImportService.ImportFetchStatus.DECLARED_ONLY);
        assertThat(result.detail()).isNotBlank();
    }

    @Test
    void checkingAnAddressThenAddingItDownloadsItOnce() {
        ImportCheck check = OntologyImports.check(url("/onto.ttl"));
        ProjectImportService.ImportFetchResult added = resolver.fetchImportContent("proj-1", url("/onto.ttl"));

        assertThat(check.status()).isEqualTo(ImportCheck.Status.FOUND);
        assertThat(added.status()).isEqualTo(ProjectImportService.ImportFetchStatus.LOADED);
        assertThat(hits.get()).isEqualTo(1);
    }

    @Test
    void aServerFileOutsideTheProjectIsNeverRead() {
        ProjectImportService.ImportFetchResult result = resolver.fetchImportContent("proj-1", "file:///etc/passwd");

        assertThat(result.status()).isEqualTo(ProjectImportService.ImportFetchStatus.DECLARED_ONLY);
    }

    @Test
    void aProjectCatalogPointsAtTheRightFileButNeverOutsideTheProject() throws IOException {
        Path project = Files.createDirectories(dir.resolve("proj-1/parts")).getParent();
        Files.writeString(dir.resolve("secret.ttl"), "<urn:s> a <urn:S> .");
        Path wanted = Files.writeString(project.resolve("parts/toppings.ttl"), "<urn:t> a <urn:T> .");
        Files.writeString(project.resolve("catalog-v001.xml"), """
                <catalog xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog">
                    <uri name="toppings" uri="../secret.ttl"/>
                    <uri name="toppings" uri="parts/toppings.ttl"/>
                    <uri name="secret" uri="../secret.ttl"/>
                </catalog>
                """);

        assertThat(resolver.resolveImportToTemp("proj-1", "toppings", project)).hasSameTextualContentAs(wanted);
        assertThat(resolver.resolveImportToTemp("proj-1", "secret", project)).isNull();
    }
}
