package self.research.ontology.common.owl;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.StatementCollector;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import self.research.ontology.common.net.SafeUrlFetch;

import java.io.IOException;
import java.io.StringReader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class ImportProbeTest {

    @TempDir
    Path dir;

    private final AtomicInteger downloads = new AtomicInteger();

    private ImportFetcher serving(String body, IOException failure) {
        OntologyImports.Policy policy = new OntologyImports.Policy(Set.of(), true, false, false, dir.resolve("cache"),
                Duration.ofDays(7), 1_000_000, 10_000_000, 4);
        return new ImportFetcher(policy, (address, maxBytes, allowInternal, limits) -> {
            downloads.incrementAndGet();
            if (failure != null) {
                throw failure;
            }
            return Files.writeString(Files.createTempFile(dir, "dl-", ".owl"), body);
        }, System::currentTimeMillis);
    }

    @ParameterizedTest
    @CsvSource({
            "'', INVALID",
            "'http://ex.org/has space.owl', INVALID",
            "'http://user:pw@ex.org/x.owl', INVALID",
            "'http:///no-host', INVALID",
            "'urn:x:y', NAME_ONLY",
            "'ftp://ex.org/x.owl', NAME_ONLY",
            "'jar:file:///tmp/x.jar!/a.owl', NAME_ONLY",
            "'file:///etc/passwd', LOCAL_FILE",
            "'C:\\data\\x.owl', LOCAL_FILE",
            "'PizzaImportTest.owl', LOCAL_FILE"
    })
    void addressesThatAreNotDownloadedAreClassifiedWithoutAnyRequest(String address, ImportCheck.Status expected) {
        ImportCheck check = ImportProbe.check(serving("<rdf/>", null), address);

        assertThat(check.status()).isEqualTo(expected);
        assertThat(downloads.get()).isZero();
    }

    @Test
    void aReachableOntologyIsCountedWithoutSendingItsContentBack() {
        ImportCheck check = ImportProbe.check(serving("""
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                <http://ex.org/onto> a owl:Ontology ; owl:imports <http://ex.org/a>, <http://ex.org/b> .
                <http://ex.org/onto#A> a owl:Class .
                """, null), "https://xmlns.com/foaf/0.1/");

        assertThat(check.status()).isEqualTo(ImportCheck.Status.FOUND);
        assertThat(check.tripleCount()).isEqualTo(4);
        assertThat(check.ontologyIri()).isEqualTo("http://ex.org/onto");
        assertThat(check.importCount()).isEqualTo(2);
        assertThat(check.detail()).isNull();
    }

    @Test
    void downloadProblemsBecomeClearStatuses() {
        assertThat(ImportProbe.check(serving(null, new SafeUrlFetch.BlockedAddressException()),
                "http://internal.example/x.owl").status()).isEqualTo(ImportCheck.Status.BLOCKED);
        ImportCheck missing = ImportProbe.check(serving(null, new SafeUrlFetch.HttpStatusException(404)),
                "http://ex.org/missing.owl");
        assertThat(missing.status()).isEqualTo(ImportCheck.Status.UNREACHABLE);
        assertThat(missing.detail()).isEqualTo("The site answered HTTP 404");
        assertThat(ImportProbe.check(serving(null, new SafeUrlFetch.TooLargeException(10)),
                "http://ex.org/huge.owl").status()).isEqualTo(ImportCheck.Status.TOO_LARGE);
    }

    @Test
    void aWebPageIsNotAnOntology() throws IOException {
        Path page = Files.writeString(dir.resolve("page.html"), "<!DOCTYPE html><html><body>Hi</body></html>");

        ImportCheck check = ImportProbe.inspect(page);

        assertThat(check.status()).isEqualTo(ImportCheck.Status.NOT_ONTOLOGY);
        assertThat(check.detail()).isEqualTo("The address returned a web page");
    }

    @Test
    void brokenRdfIsReportedWithALineNumberButNoContent() throws IOException {
        Path broken = Files.writeString(dir.resolve("broken.ttl"), "@prefix x: <http://x/> .\nx:a x:b TOPSECRET-MARKER\n");

        ImportCheck check = ImportProbe.inspect(broken);

        assertThat(check.status()).isEqualTo(ImportCheck.Status.NOT_ONTOLOGY);
        assertThat(check.detail()).startsWith("The file isn't valid RDF").doesNotContain("TOPSECRET");
    }

    @Test
    void owlXmlAndFunctionalSyntaxAreRecognisedAsOntologies() throws IOException {
        Path owlXml = Files.writeString(dir.resolve("a.owx"),
                "<?xml version=\"1.0\"?>\n<Ontology xmlns=\"http://www.w3.org/2002/07/owl#\" ontologyIRI=\"http://x\"/>");
        Path functional = Files.writeString(dir.resolve("a.ofn"), "Prefix(:=<http://x#>)\nOntology(<http://x>)");

        assertThat(ImportProbe.inspect(owlXml).status()).isEqualTo(ImportCheck.Status.FOUND);
        assertThat(ImportProbe.inspect(functional).status()).isEqualTo(ImportCheck.Status.FOUND);
    }

    @Test
    void theRdfParserNeverPullsInOutsideFiles() throws IOException {
        Path secret = Files.writeString(dir.resolve("secret.txt"), "TOPSECRET-MARKER");
        String xml = """
                <?xml version="1.0"?>
                <!DOCTYPE rdf:RDF [ <!ENTITY leak SYSTEM "%s"> ]>
                <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
                         xmlns:rdfs="http://www.w3.org/2000/01/rdf-schema#">
                  <rdf:Description rdf:about="http://ex.org/x"><rdfs:label>&leak;</rdfs:label></rdf:Description>
                </rdf:RDF>
                """.formatted(secret.toUri());
        Model model = new LinkedHashModel();
        RDFParser parser = SafeRdfParsing.secure(Rio.createParser(RDFFormat.RDFXML));
        parser.setRDFHandler(new StatementCollector(model));

        try {
            parser.parse(new StringReader(xml), "http://ex.org/");
        } catch (RuntimeException | IOException ignored) {
        }

        assertThat(model.toString()).doesNotContain("TOPSECRET");
    }

    @Test
    void inlineEntitiesStillParseSafely() throws IOException {
        String xml = """
                <?xml version="1.0"?>
                <!DOCTYPE rdf:RDF [ <!ENTITY ex "http://ex.org/inline#"> ]>
                <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
                         xmlns:owl="http://www.w3.org/2002/07/owl#">
                  <owl:Class rdf:about="&ex;Thing"/>
                </rdf:RDF>
                """;
        Path file = Files.writeString(dir.resolve("inline.owl"), xml);

        ImportCheck check = ImportProbe.inspect(file);

        assertThat(check.status()).isEqualTo(ImportCheck.Status.FOUND);
        assertThat(check.tripleCount()).isEqualTo(1);
    }
}
