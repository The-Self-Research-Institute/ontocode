package self.research.ontology.common.owl;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

class OntologyImportsTest {

    private static final String UNREACHABLE = "http://www.semanticweb.org/pizzatutorial/ontologies/2026/PizzaImportTest";
    private static final String REACHABLE = "http://xmlns.com/foaf/test-import.owl";

    @TempDir
    Path dir;

    private static String importing(String... addresses) {
        String imports = java.util.Arrays.stream(addresses).map(a -> "owl:imports <" + a + ">")
                .collect(Collectors.joining(" ; "));
        return """
                @prefix : <http://ex.org/pizza#> .
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                <http://ex.org/pizza> a owl:Ontology ; %s .
                :Pizza a owl:Class .
                """.formatted(imports);
    }

    private OntologyImports.Policy policy(boolean allowLocalFiles) {
        return new OntologyImports.Policy(Set.of(), true, false, allowLocalFiles, dir.resolve("cache"),
                Duration.ofDays(7), 1_000_000, 10_000_000, 4);
    }

    private ImportFetcher fetcher(boolean allowLocalFiles, String body) {
        return new ImportFetcher(policy(allowLocalFiles), (address, maxBytes, allowInternal, limits) -> {
            if (address.contains("PizzaImportTest")) {
                throw new java.net.UnknownHostException("not found");
            }
            return Files.writeString(Files.createTempFile(dir, "dl-", ".owl"), body == null ? """
                    @prefix owl: <http://www.w3.org/2002/07/owl#> .
                    <%s> a owl:Ontology .
                    <http://ex.org/imported#Topping> a owl:Class .
                    """.formatted(address) : body.replace("ADDRESS", address));
        }, System::currentTimeMillis);
    }

    private static boolean closureHasClass(OWLOntology ontology, String iri) {
        return ontology.getImportsClosure().stream().anyMatch(o -> o.containsClassInSignature(IRI.create(iri)));
    }

    @Test
    void anUnreachableImportIsSkippedAtOnceAndReported() throws Exception {
        OWLOntologyManager manager = OntologyImports.manager(fetcher(false, null));
        long started = System.nanoTime();

        OWLOntology ontology = manager.loadOntologyFromOntologyDocument(new StringDocumentSource(importing(UNREACHABLE)));

        assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(2));
        assertThat(ontology.containsClassInSignature(IRI.create("http://ex.org/pizza#Pizza"))).isTrue();
        assertThat(OntologyImports.skipped(manager)).containsExactly(UNREACHABLE);
    }

    @Test
    void anImportFromAnyPublicSiteIsLoaded() throws Exception {
        OWLOntologyManager manager = OntologyImports.manager(fetcher(false, null));

        OWLOntology ontology = manager.loadOntologyFromOntologyDocument(new StringDocumentSource(importing(REACHABLE)));

        assertThat(closureHasClass(ontology, "http://ex.org/imported#Topping")).isTrue();
        assertThat(OntologyImports.skipped(manager)).isEmpty();
    }

    @Test
    void aLocalFileImportIsNeverReadOnTheServer() throws Exception {
        String local = localOntology();
        OWLOntologyManager manager = OntologyImports.manager(fetcher(false, null));

        OWLOntology ontology = manager.loadOntologyFromOntologyDocument(new StringDocumentSource(importing(local)));

        assertThat(closureHasClass(ontology, "http://ex.org/local#Secret")).isFalse();
        assertThat(OntologyImports.skipped(manager)).containsExactly(local);
    }

    @Test
    void theDesktopAppMayImportLocalFiles() throws Exception {
        String local = localOntology();
        OWLOntologyManager manager = OntologyImports.manager(fetcher(true, null));

        OWLOntology ontology = manager.loadOntologyFromOntologyDocument(new StringDocumentSource(importing(local)));

        assertThat(closureHasClass(ontology, "http://ex.org/local#Secret")).isTrue();
    }

    private String localOntology() throws IOException {
        Path file = Files.writeString(dir.resolve("local.ttl"), """
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                <http://ex.org/local> a owl:Ontology .
                <http://ex.org/local#Secret> a owl:Class .
                """);
        return file.toUri().toString();
    }

    @Test
    void oneLoadStopsDownloadingAfterFiftyImports() throws Exception {
        String[] addresses = IntStream.rangeClosed(1, OntologyImports.MAX_IMPORTS_PER_LOAD + 1)
                .mapToObj(i -> "http://example.org/onto/part" + i).toArray(String[]::new);
        OWLOntologyManager manager = OntologyImports.manager(fetcher(false, null));

        manager.loadOntologyFromOntologyDocument(new StringDocumentSource(importing(addresses)));

        assertThat(OntologyImports.skipped(manager)).hasSize(1);
    }

    @Test
    void anImportedFileCannotPullInFilesFromTheServer() throws Exception {
        Path secret = Files.writeString(dir.resolve("secret.txt"), "TOPSECRET-MARKER");
        String body = """
                <?xml version="1.0"?>
                <!DOCTYPE rdf:RDF [ <!ENTITY leak SYSTEM "%s"> ]>
                <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
                         xmlns:rdfs="http://www.w3.org/2000/01/rdf-schema#"
                         xmlns:owl="http://www.w3.org/2002/07/owl#">
                  <owl:Ontology rdf:about="ADDRESS"/>
                  <owl:Class rdf:about="http://ex.org/x#Leak"><rdfs:label>&leak;</rdfs:label></owl:Class>
                </rdf:RDF>
                """.formatted(secret.toUri());
        OWLOntologyManager manager = OntologyImports.manager(fetcher(false, body));

        OWLOntology ontology = manager.loadOntologyFromOntologyDocument(new StringDocumentSource(importing(REACHABLE)));

        String everything = ontology.getImportsClosure().stream()
                .flatMap(o -> o.axioms())
                .map(Object::toString)
                .collect(Collectors.joining(" "));
        assertThat(everything).doesNotContain("TOPSECRET");
    }

    @Test
    void inlineEntitiesThatProtegeWritesStillWork() throws Exception {
        String body = """
                <?xml version="1.0"?>
                <!DOCTYPE rdf:RDF [ <!ENTITY ex "http://ex.org/inline#"> ]>
                <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
                         xmlns:owl="http://www.w3.org/2002/07/owl#">
                  <owl:Ontology rdf:about="ADDRESS"/>
                  <owl:Class rdf:about="&ex;Thing"/>
                </rdf:RDF>
                """;
        OWLOntologyManager manager = OntologyImports.manager(fetcher(false, body));

        OWLOntology ontology = manager.loadOntologyFromOntologyDocument(new StringDocumentSource(importing(REACHABLE)));

        assertThat(closureHasClass(ontology, "http://ex.org/inline#Thing")).isTrue();
    }

    @Test
    void theNoticeNamesTheSkippedImports() {
        assertThat(OntologyImports.describeSkipped(Set.of(UNREACHABLE)))
                .isEqualTo("1 import couldn't be loaded and was skipped: PizzaImportTest");
        assertThat(OntologyImports.describeSkipped(Set.of(UNREACHABLE, "http://x.org/onto/Other#")))
                .isEqualTo("2 imports couldn't be loaded and were skipped: Other, PizzaImportTest");
        assertThat(OntologyImports.describeSkipped(Set.of())).isNull();
    }

    @Test
    void aReasonerWarningGetsTheSkippedImportNoteAppended() throws Exception {
        OWLOntologyManager manager = OntologyImports.manager(fetcher(false, null));
        manager.loadOntologyFromOntologyDocument(new StringDocumentSource(importing(UNREACHABLE)));

        assertThat(OntologyImports.withSkippedNote(null, manager))
                .isEqualTo("1 import couldn't be loaded and was skipped: PizzaImportTest");
        assertThat(OntologyImports.withSkippedNote("Large ontology.", manager))
                .isEqualTo("Large ontology. 1 import couldn't be loaded and was skipped: PizzaImportTest");
        assertThat(OntologyImports.withSkippedNote("Large ontology.", OntologyImports.manager(fetcher(false, null))))
                .isEqualTo("Large ontology.");
    }

    @Test
    void anAdminCanRestrictImportsToAListOfSites() {
        OntologyImports.Policy policy = OntologyImports.Policy.of(" Example.org , purl.org ", false, false, false, 2, dir);

        assertThat(policy.allowedHosts()).containsExactlyInAnyOrder("example.org", "purl.org");
        assertThat(policy.allows("EXAMPLE.ORG")).isTrue();
        assertThat(policy.allows("www.w3.org")).isFalse();
        assertThat(policy.maxConcurrentDownloads()).isEqualTo(2);
        assertThat(OntologyImports.Policy.of("", false, false, false, 0, dir).allows("www.w3.org")).isTrue();
    }

    @Test
    void privateImportsRequireExplicitRestrictedHosts() {
        assertThat(OntologyImports.Policy.of("", false, true, true, 2, null).allowInternal()).isFalse();
        var desktop = OntologyImports.Policy.of("wiki.corp", true, true, true, 2, null);
        assertThat(desktop.allows("www.w3.org")).isTrue();
        assertThat(desktop.allowsInternal("www.w3.org")).isFalse();
        assertThat(desktop.allowsInternal("WIKI.corp")).isTrue();
        var trusted = OntologyImports.Policy.of("example.org", false, true, true, 2, null);
        assertThat(trusted.allowInternal()).isTrue();
        assertThat(trusted.allows("example.org")).isTrue();
        assertThat(trusted.allows("other.example.org")).isFalse();
        assertThat(trusted.allowLocalFiles()).isTrue();
    }
}
