package self.research.ontology.common.owl;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class OntologyImportsTest {

    private static final String UNREACHABLE = "http://www.semanticweb.org/pizzatutorial/ontologies/2026/PizzaImportTest";
    private static final String ALLOWED = "http://purl.obolibrary.org/obo/test-import.owl";

    @TempDir
    Path dir;

    private static String importing(String address) {
        return """
                @prefix : <http://ex.org/pizza#> .
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                <http://ex.org/pizza> a owl:Ontology ; owl:imports <%s> .
                :Pizza a owl:Class .
                """.formatted(address);
    }

    private ImportFetcher fetcher() {
        OntologyImports.Policy policy = new OntologyImports.Policy(OntologyImports.DEFAULT_HOSTS, false, false,
                dir.resolve("cache"), Duration.ofDays(7), 1_000_000, 10_000_000);
        return new ImportFetcher(policy, (address, maxBytes, allowInternal, limits) -> Files.writeString(
                Files.createTempFile(dir, "dl-", ".ttl"), """
                        @prefix owl: <http://www.w3.org/2002/07/owl#> .
                        <%s> a owl:Ontology .
                        <http://ex.org/imported#Topping> a owl:Class .
                        """.formatted(address)), System::currentTimeMillis);
    }

    @Test
    void anUnreachableImportIsSkippedAtOnceAndReported() throws Exception {
        OWLOntologyManager manager = OntologyImports.manager(fetcher());
        long started = System.nanoTime();

        OWLOntology ontology = manager.loadOntologyFromOntologyDocument(new StringDocumentSource(importing(UNREACHABLE)));

        assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(2));
        assertThat(ontology.containsClassInSignature(IRI.create("http://ex.org/pizza#Pizza"))).isTrue();
        assertThat(OntologyImports.skipped(manager)).containsExactly(UNREACHABLE);
    }

    @Test
    void anAllowedImportIsLoadedFromTheDownloadedCopy() throws Exception {
        OWLOntologyManager manager = OntologyImports.manager(fetcher());

        OWLOntology ontology = manager.loadOntologyFromOntologyDocument(new StringDocumentSource(importing(ALLOWED)));

        assertThat(ontology.getImportsClosure().stream()
                .anyMatch(o -> o.containsClassInSignature(IRI.create("http://ex.org/imported#Topping")))).isTrue();
        assertThat(OntologyImports.skipped(manager)).isEmpty();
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
        OWLOntologyManager manager = OntologyImports.manager(fetcher());
        manager.loadOntologyFromOntologyDocument(new StringDocumentSource(importing(UNREACHABLE)));

        assertThat(OntologyImports.withSkippedNote(null, manager))
                .isEqualTo("1 import couldn't be loaded and was skipped: PizzaImportTest");
        assertThat(OntologyImports.withSkippedNote("Large ontology.", manager))
                .isEqualTo("Large ontology. 1 import couldn't be loaded and was skipped: PizzaImportTest");
        assertThat(OntologyImports.withSkippedNote("Large ontology.", OntologyImports.manager(fetcher())))
                .isEqualTo("Large ontology.");
    }

    @Test
    void theHostListComesFromConfiguration() {
        OntologyImports.Policy policy = OntologyImports.Policy.of(" Example.org , purl.org ", false, false, dir);

        assertThat(policy.allowedHosts()).containsExactlyInAnyOrder("example.org", "purl.org");
        assertThat(policy.allows("EXAMPLE.ORG")).isTrue();
        assertThat(policy.allows("www.w3.org")).isFalse();
        assertThat(OntologyImports.Policy.of("", false, false, dir).allowedHosts()).isEqualTo(OntologyImports.DEFAULT_HOSTS);
    }
}
