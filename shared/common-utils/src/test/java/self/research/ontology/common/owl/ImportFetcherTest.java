package self.research.ontology.common.owl;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import self.research.ontology.common.net.SafeUrlFetch;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Duration;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;

class ImportFetcherTest {

    private static final String BFO = "http://purl.obolibrary.org/obo/bfo.owl";

    @TempDir
    Path dir;

    private final AtomicInteger downloads = new AtomicInteger();
    private final AtomicLong now = new AtomicLong(1_000_000);

    private OntologyImports.Policy policy(Set<String> hosts, long maxCacheBytes, int slots) {
        return new OntologyImports.Policy(hosts, hosts.isEmpty(), false, false, dir.resolve("cache"),
                Duration.ofDays(7), 1024, maxCacheBytes, slots);
    }

    private ImportFetcher fetcher(OntologyImports.Policy policy, IOException failure) {
        return new ImportFetcher(policy, (address, maxBytes, allowInternal, limits) -> {
            downloads.incrementAndGet();
            if (failure != null) {
                throw failure;
            }
            return Files.writeString(Files.createTempFile(dir, "dl-", ".owl"), "<rdf/>" + address);
        }, now::get);
    }

    @Test
    void anImportIsDownloadedOnceAndThenServedFromTheCache() {
        ImportFetcher fetcher = fetcher(policy(Set.of(), 1_000_000, 4), null);

        Optional<Path> first = fetcher.fetch(BFO);
        Optional<Path> second = fetcher.fetch(BFO);

        assertThat(first).isPresent();
        assertThat(second).contains(first.get());
        assertThat(downloads.get()).isEqualTo(1);
    }

    @Test
    void anyPublicSiteIsAllowedByDefault() {
        OntologyImports.Policy policy = OntologyImports.Policy.of("", false, false, false, 4, dir);

        assertThat(policy.anyHost()).isTrue();
        assertThat(fetcher(policy, null).fetch("http://xmlns.com/foaf/0.1/")).isPresent();
    }

    @Test
    void anAdminSiteListStillRestrictsWithoutAnyRequest() {
        ImportFetcher fetcher = fetcher(policy(Set.of("purl.obolibrary.org"), 1_000_000, 4), null);

        ImportFetcher.Outcome outcome = fetcher.fetch("http://www.semanticweb.org/x.owl", 1_000);

        assertThat(outcome.failure()).isEqualTo(ImportFetcher.Failure.NOT_ALLOWED);
        assertThat(fetcher.fetch(BFO)).isPresent();
        assertThat(downloads.get()).isEqualTo(1);
    }

    @Test
    void addressesThatAreNotWebAddressesAreNeverFetched() {
        ImportFetcher fetcher = fetcher(policy(Set.of(), 1_000_000, 4), null);

        assertThat(fetcher.fetch("file:///etc/passwd", 1_000).failure()).isEqualTo(ImportFetcher.Failure.NOT_WEB);
        assertThat(fetcher.fetch("urn:x", 1_000).failure()).isEqualTo(ImportFetcher.Failure.NOT_WEB);
        assertThat(downloads.get()).isZero();
    }

    @Test
    void anUnreachableSiteIsRememberedForTenMinutesWithItsReason() {
        ImportFetcher fetcher = fetcher(policy(Set.of(), 1_000_000, 4), new SafeUrlFetch.HttpStatusException(404));

        ImportFetcher.Outcome first = fetcher.fetch(BFO, 1_000);
        ImportFetcher.Outcome second = fetcher.fetch(BFO, 1_000);

        assertThat(first.failure()).isEqualTo(ImportFetcher.Failure.UNREACHABLE);
        assertThat(first.detail()).isEqualTo("The site answered HTTP 404");
        assertThat(second).isEqualTo(first);
        assertThat(downloads.get()).isEqualTo(1);

        now.addAndGet(ImportFetcher.FAILURE_MEMORY_MS + 1);
        fetcher.fetch(BFO, 1_000);
        assertThat(downloads.get()).isEqualTo(2);
    }

    @Test
    void aBlockedAddressIsReportedAndNotRemembered() {
        ImportFetcher fetcher = fetcher(policy(Set.of(), 1_000_000, 4), new SafeUrlFetch.BlockedAddressException());

        assertThat(fetcher.fetch(BFO, 1_000).failure()).isEqualTo(ImportFetcher.Failure.BLOCKED);
        assertThat(fetcher.fetch(BFO, 1_000).failure()).isEqualTo(ImportFetcher.Failure.BLOCKED);
        assertThat(downloads.get()).isEqualTo(2);
    }

    @Test
    void whenAllDownloadSlotsAreTakenTheNextOneReportsBusyAndIsNotRemembered() throws Exception {
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ImportFetcher fetcher = new ImportFetcher(policy(Set.of(), 1_000_000, 1), (address, maxBytes, internal, limits) -> {
            downloads.incrementAndGet();
            if (address.endsWith("slow.owl")) {
                started.countDown();
                try {
                    release.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
            return Files.writeString(Files.createTempFile(dir, "dl-", ".owl"), "<rdf/>");
        }, now::get);
        String slow = "http://a.example/slow.owl";
        String other = otherStripe(slow);
        CompletableFuture<ImportFetcher.Outcome> first = CompletableFuture.supplyAsync(() -> fetcher.fetch(slow, 5_000));
        assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();

        ImportFetcher.Outcome busy = fetcher.fetch(other, 200);
        release.countDown();

        assertThat(busy.failure()).isEqualTo(ImportFetcher.Failure.BUSY);
        assertThat(first.get(5, TimeUnit.SECONDS).file()).isNotNull();
        assertThat(fetcher.fetch(other, 1_000).file()).isNotNull();
        assertThat(downloads.get()).isEqualTo(2);
    }

    private static String otherStripe(String address) {
        for (int i = 0; ; i++) {
            String candidate = "http://b.example/other-" + i + ".owl";
            if (Math.floorMod(candidate.hashCode(), 64) != Math.floorMod(address.hashCode(), 64)) {
                return candidate;
            }
        }
    }

    @Test
    void anExpiredCopyIsDownloadedAgain() throws IOException {
        ImportFetcher fetcher = fetcher(policy(Set.of(), 1_000_000, 4), null);
        Path cached = fetcher.fetch(BFO).orElseThrow();
        Files.setLastModifiedTime(cached, FileTime.fromMillis(now.get()));

        now.addAndGet(Duration.ofDays(8).toMillis());
        assertThat(fetcher.fetch(BFO)).isPresent();

        assertThat(downloads.get()).isEqualTo(2);
    }

    @Test
    void theCacheDropsTheOldestCopiesWhenItGrowsTooLarge() throws IOException {
        ImportFetcher fetcher = fetcher(policy(Set.of(), 120, 4), null);
        Path old = fetcher.fetch("http://purl.obolibrary.org/obo/a-very-long-name-one.owl").orElseThrow();
        Files.setLastModifiedTime(old, FileTime.fromMillis(1));

        fetcher.fetch("http://purl.obolibrary.org/obo/a-very-long-name-two.owl");
        fetcher.fetch("http://purl.obolibrary.org/obo/a-very-long-name-three.owl");

        assertThat(old).doesNotExist();
    }

    @Test
    void copiesWrittenInTheLastFewMinutesAreNeverTrimmed() {
        now.set(System.currentTimeMillis());
        ImportFetcher fetcher = fetcher(policy(Set.of(), 60, 4), null);

        Path first = fetcher.fetch("http://purl.obolibrary.org/obo/a-very-long-name-one.owl").orElseThrow();
        Path second = fetcher.fetch("http://purl.obolibrary.org/obo/a-very-long-name-two.owl").orElseThrow();

        assertThat(first).exists();
        assertThat(second).exists();
    }

    @Test
    void onlyWebAddressesHaveAHost() {
        assertThat(ImportFetcher.hostOf("HTTP://PURL.OBOLIBRARY.ORG/obo/x.owl")).isEqualTo("purl.obolibrary.org");
        assertThat(ImportFetcher.hostOf("file:///tmp/x.owl")).isNull();
        assertThat(ImportFetcher.hostOf("urn:x")).isNull();
        assertThat(ImportFetcher.fileName(BFO)).endsWith(".owl");
    }

    @Test
    void importsDownloadedBeforeAnUpgradeAreStillFound() throws IOException {
        var policy = OntologyImports.Policy.of("", true, true, true, 1, dir.resolve("cache"));
        java.nio.file.Files.createDirectories(policy.cacheDir());
        java.nio.file.Files.writeString(policy.cacheDir().resolve(ImportFetcher.fileName(BFO)), "earlier");
        assertThat(fetcher(policy, new IOException("offline")).fetch(BFO)).isPresent();
        assertThat(downloads.get()).isZero();
    }

    @Test
    void cacheIsSeparatedWhenPrivateHostPermissionChanges() {
        var trusted = OntologyImports.Policy.of("purl.obolibrary.org", false, true, false, 1, dir.resolve("cache"));
        var restricted = OntologyImports.Policy.of("purl.obolibrary.org", false, false, false, 1, dir.resolve("cache"));
        assertThat(fetcher(trusted, null).fetch(BFO)).isPresent();
        assertThat(fetcher(restricted, new IOException("blocked")).fetch(BFO)).isEmpty();
        assertThat(downloads.get()).isEqualTo(2);
    }
}
