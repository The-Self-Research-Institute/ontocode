package self.research.ontology.common.owl;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Duration;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;

class ImportFetcherTest {

    private static final String BFO = "http://purl.obolibrary.org/obo/bfo.owl";

    @TempDir
    Path dir;

    private final AtomicInteger downloads = new AtomicInteger();
    private final AtomicLong now = new AtomicLong(1_000_000);

    private OntologyImports.Policy policy(boolean anyHost, long maxCacheBytes) {
        return new OntologyImports.Policy(OntologyImports.DEFAULT_HOSTS, anyHost, false, dir.resolve("cache"),
                Duration.ofDays(7), 1024, maxCacheBytes);
    }

    private ImportFetcher fetcher(OntologyImports.Policy policy, boolean fail) {
        return new ImportFetcher(policy, (address, maxBytes, allowInternal, limits) -> {
            downloads.incrementAndGet();
            if (fail) {
                throw new IOException("Connect timed out");
            }
            return Files.writeString(Files.createTempFile(dir, "dl-", ".owl"), "<rdf/>" + address);
        }, now::get);
    }

    @Test
    void anAllowedImportIsDownloadedOnceAndThenServedFromTheCache() {
        ImportFetcher fetcher = fetcher(policy(false, 1_000_000), false);

        Optional<Path> first = fetcher.fetch(BFO);
        Optional<Path> second = fetcher.fetch(BFO);

        assertThat(first).isPresent();
        assertThat(second).contains(first.get());
        assertThat(downloads.get()).isEqualTo(1);
    }

    @Test
    void anImportFromAnUnlistedHostIsSkippedWithoutAnyRequest() {
        ImportFetcher fetcher = fetcher(policy(false, 1_000_000), false);

        assertThat(fetcher.fetch("http://www.semanticweb.org/pizzatutorial/ontologies/2026/PizzaImportTest")).isEmpty();
        assertThat(fetcher.fetch("http://editor:8083/internal/secret")).isEmpty();
        assertThat(downloads.get()).isZero();
    }

    @Test
    void anyHostCanBeAllowedForTheDesktopApp() {
        ImportFetcher fetcher = fetcher(policy(true, 1_000_000), false);

        assertThat(fetcher.fetch("http://www.semanticweb.org/x.owl")).isPresent();
    }

    @Test
    void aFailedDownloadIsRememberedForTenMinutes() {
        ImportFetcher fetcher = fetcher(policy(false, 1_000_000), true);

        assertThat(fetcher.fetch(BFO)).isEmpty();
        assertThat(fetcher.fetch(BFO)).isEmpty();
        assertThat(downloads.get()).isEqualTo(1);

        now.addAndGet(ImportFetcher.FAILURE_MEMORY_MS + 1);
        assertThat(fetcher.fetch(BFO)).isEmpty();
        assertThat(downloads.get()).isEqualTo(2);
    }

    @Test
    void anExpiredCopyIsDownloadedAgain() throws IOException {
        ImportFetcher fetcher = fetcher(policy(false, 1_000_000), false);
        Path cached = fetcher.fetch(BFO).orElseThrow();
        Files.setLastModifiedTime(cached, FileTime.fromMillis(now.get()));

        now.addAndGet(Duration.ofDays(8).toMillis());
        assertThat(fetcher.fetch(BFO)).isPresent();

        assertThat(downloads.get()).isEqualTo(2);
    }

    @Test
    void theCacheDropsTheOldestCopiesWhenItGrowsTooLarge() throws IOException {
        ImportFetcher fetcher = fetcher(policy(false, 120), false);
        Path old = fetcher.fetch("http://purl.obolibrary.org/obo/a-very-long-name-one.owl").orElseThrow();
        Files.setLastModifiedTime(old, FileTime.fromMillis(1));

        fetcher.fetch("http://purl.obolibrary.org/obo/a-very-long-name-two.owl");
        fetcher.fetch("http://purl.obolibrary.org/obo/a-very-long-name-three.owl");

        assertThat(old).doesNotExist();
    }

    @Test
    void onlyWebAddressesHaveAHost() {
        assertThat(ImportFetcher.hostOf("HTTP://PURL.OBOLIBRARY.ORG/obo/x.owl")).isEqualTo("purl.obolibrary.org");
        assertThat(ImportFetcher.hostOf("file:///tmp/x.owl")).isNull();
        assertThat(ImportFetcher.hostOf("urn:x")).isNull();
        assertThat(Set.of(ImportFetcher.fileName(BFO)).iterator().next()).endsWith(".owl");
    }
}
