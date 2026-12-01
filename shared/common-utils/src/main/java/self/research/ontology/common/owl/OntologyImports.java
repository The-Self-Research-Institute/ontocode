package self.research.ontology.common.owl;

import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.MissingImportHandlingStrategy;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.nio.file.Path;
import java.time.Duration;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.WeakHashMap;
import java.util.stream.Collectors;

public final class OntologyImports {

    private static final Logger log = LoggerFactory.getLogger(OntologyImports.class);

    public static final Set<String> DEFAULT_HOSTS = Set.of(
            "purl.obolibrary.org", "www.w3.org", "purl.org", "w3id.org", "raw.githubusercontent.com");

    public record Policy(Set<String> allowedHosts, boolean anyHost, boolean allowInternal, Path cacheDir,
                         Duration cacheTtl, long maxDocumentBytes, long maxCacheBytes) {

        public static Policy defaults() {
            return new Policy(DEFAULT_HOSTS, false, false,
                    Path.of(System.getProperty("java.io.tmpdir"), "ontocode-import-cache"),
                    Duration.ofDays(7), 100L * 1024 * 1024, 1024L * 1024 * 1024);
        }

        public static Policy of(String allowedHostsCsv, boolean anyHost, boolean allowInternal, Path cacheDir) {
            Set<String> hosts = allowedHostsCsv == null || allowedHostsCsv.isBlank() ? DEFAULT_HOSTS
                    : Arrays.stream(allowedHostsCsv.split(","))
                    .map(host -> host.trim().toLowerCase(Locale.ROOT))
                    .filter(host -> !host.isEmpty())
                    .collect(Collectors.toUnmodifiableSet());
            Policy base = defaults();
            return new Policy(hosts, anyHost, allowInternal, cacheDir == null ? base.cacheDir() : cacheDir,
                    base.cacheTtl(), base.maxDocumentBytes(), base.maxCacheBytes());
        }

        boolean allows(String host) {
            return host != null && (anyHost || allowedHosts.contains(host.toLowerCase(Locale.ROOT)));
        }
    }

    private static volatile ImportFetcher fetcher = new ImportFetcher(Policy.defaults());
    private static final Map<OWLOntologyManager, Set<String>> SKIPPED =
            Collections.synchronizedMap(new WeakHashMap<>());

    private OntologyImports() {
    }

    public static void configure(Policy policy) {
        fetcher = new ImportFetcher(policy);
        log.info("Ontology imports: {} hosts allowed{}, cache {}", policy.anyHost() ? "all" : policy.allowedHosts(),
                policy.allowInternal() ? " including internal addresses" : "", policy.cacheDir());
    }

    public static OWLOntologyManager manager() {
        return manager(fetcher);
    }

    static OWLOntologyManager manager(ImportFetcher importFetcher) {
        OWLOntologyManager manager = OWLManager.createOWLOntologyManager();
        Set<String> skipped = Collections.synchronizedSet(new LinkedHashSet<>());
        SKIPPED.put(manager, skipped);
        manager.getIRIMappers().clear();
        manager.getIRIMappers().add(iri -> resolve(iri, importFetcher));
        manager.setOntologyLoaderConfiguration(manager.getOntologyLoaderConfiguration()
                .setMissingImportHandlingStrategy(MissingImportHandlingStrategy.SILENT)
                .setConnectionTimeout(ImportFetcher.CONNECT_TIMEOUT_MS)
                .setRetriesToAttempt(1));
        manager.addMissingImportListener(event -> {
            String address = String.valueOf(event.getImportedOntologyURI());
            skipped.add(address);
            Throwable cause = event.getCreationException();
            log.info("Skipped import {}: {}", address, cause == null ? "not available" : cause.getMessage());
        });
        return manager;
    }

    public static Set<String> skipped(OWLOntologyManager manager) {
        Set<String> skipped = manager == null ? null : SKIPPED.get(manager);
        if (skipped == null) {
            return Set.of();
        }
        synchronized (skipped) {
            return Set.copyOf(skipped);
        }
    }

    public static String describeSkipped(Set<String> skipped) {
        if (skipped == null || skipped.isEmpty()) {
            return null;
        }
        String names = skipped.stream().map(OntologyImports::shortName).sorted().collect(Collectors.joining(", "));
        return skipped.size() == 1
                ? "1 import couldn't be loaded and was skipped: " + names
                : skipped.size() + " imports couldn't be loaded and were skipped: " + names;
    }

    public static String withSkippedNote(String existing, OWLOntologyManager manager) {
        String note = describeSkipped(skipped(manager));
        if (note == null) {
            return existing;
        }
        return existing == null || existing.isBlank() ? note : existing + " " + note;
    }

    static String shortName(String address) {
        String trimmed = address.replaceAll("[#/]+$", "");
        int cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('#'));
        return cut >= 0 && cut < trimmed.length() - 1 ? trimmed.substring(cut + 1) : trimmed;
    }

    private static IRI resolve(IRI iri, ImportFetcher importFetcher) {
        String address = iri.toString();
        if (ImportFetcher.hostOf(address) == null) {
            return null;
        }
        return importFetcher.fetch(address)
                .map(path -> IRI.create(path.toUri()))
                .orElseGet(() -> IRI.create("file:///ontocode-missing-import-" + Integer.toHexString(address.hashCode())));
    }
}
