package self.research.ontology.common.owl;

import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.MissingImportHandlingStrategy;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.WeakHashMap;
import java.util.stream.Collectors;

public final class OntologyImports {

    private static final Logger log = LoggerFactory.getLogger(OntologyImports.class);

    static final int MAX_IMPORTS_PER_LOAD = 50;
    static final long MAX_BYTES_PER_LOAD = 300L * 1024 * 1024;

    public record Policy(Set<String> allowedHosts, boolean anyHost, boolean allowInternal, boolean allowLocalFiles,
                         Path cacheDir, Duration cacheTtl, long maxDocumentBytes, long maxCacheBytes,
                         int maxConcurrentDownloads) {

        public static Policy defaults() {
            return new Policy(Set.of(), true, false, false,
                    Path.of(System.getProperty("java.io.tmpdir"), "ontocode-import-cache"),
                    Duration.ofDays(7), 100L * 1024 * 1024, 1024L * 1024 * 1024, 4);
        }

        public static Policy of(String allowedHostsCsv, boolean anyHost, boolean allowInternal, boolean allowLocalFiles,
                                int maxConcurrentDownloads, Path cacheDir) {
            Set<String> hosts = allowedHostsCsv == null || allowedHostsCsv.isBlank() ? Set.of()
                    : Arrays.stream(allowedHostsCsv.split(","))
                    .map(host -> host.trim().toLowerCase(Locale.ROOT))
                    .filter(host -> !host.isEmpty())
                    .collect(Collectors.toUnmodifiableSet());
            Policy base = defaults();
            return new Policy(hosts, anyHost || hosts.isEmpty(), allowInternal && !hosts.isEmpty(), allowLocalFiles,
                    cacheDir == null ? base.cacheDir() : cacheDir, base.cacheTtl(), base.maxDocumentBytes(),
                    base.maxCacheBytes(), maxConcurrentDownloads > 0 ? maxConcurrentDownloads : 4);
        }

        boolean allows(String host) {
            return host != null && (anyHost || allowedHosts.contains(host.toLowerCase(Locale.ROOT)));
        }

        boolean allowsInternal(String host) {
            return allowInternal && host != null && allowedHosts.contains(host.toLowerCase(Locale.ROOT));
        }
    }

    private static final class LoadBudget {
        private final Map<String, Boolean> decided = new HashMap<>();
        private long bytes;

        synchronized Boolean decided(String address) {
            return decided.get(address);
        }

        synchronized boolean admit(String address) {
            Boolean known = decided.get(address);
            if (known != null) {
                return known;
            }
            boolean allowed = decided.values().stream().filter(Boolean::booleanValue).count() < MAX_IMPORTS_PER_LOAD;
            if (!allowed) {
                decided.put(address, false);
            }
            return allowed;
        }

        synchronized boolean charge(String address, long size) {
            Boolean known = decided.get(address);
            if (known != null) {
                return known;
            }
            boolean allowed = bytes + size <= MAX_BYTES_PER_LOAD;
            if (allowed) {
                bytes += size;
            }
            decided.put(address, allowed);
            return allowed;
        }
    }

    private static volatile ImportFetcher fetcher = new ImportFetcher(Policy.defaults());
    private static final Map<OWLOntologyManager, Set<String>> SKIPPED =
            Collections.synchronizedMap(new WeakHashMap<>());

    private OntologyImports() {
    }

    public static void configure(Policy policy) {
        fetcher = new ImportFetcher(policy);
        log.info("Ontology imports: {} hosts allowed{}{}, {} downloads at once, cache {}",
                policy.anyHost() ? "all public" : policy.allowedHosts(),
                policy.allowInternal() ? " including internal addresses of " + policy.allowedHosts() : "",
                policy.allowLocalFiles() ? " plus local files" : "",
                policy.maxConcurrentDownloads(), policy.cacheDir());
    }

    public static OWLOntologyManager manager() {
        return manager(fetcher);
    }

    public static ImportCheck check(String address) {
        return ImportProbe.check(fetcher, address);
    }

    public static Optional<Path> download(String address) {
        return fetcher.fetch(address);
    }

    public static Set<String> restrictedToHosts() {
        Policy policy = fetcher.policy();
        return policy.anyHost() ? Set.of() : policy.allowedHosts();
    }

    static OWLOntologyManager manager(ImportFetcher importFetcher) {
        OWLOntologyManager manager = OWLManager.createOWLOntologyManager();
        Set<String> skipped = Collections.synchronizedSet(new LinkedHashSet<>());
        SKIPPED.put(manager, skipped);
        LoadBudget budget = new LoadBudget();
        manager.getIRIMappers().clear();
        manager.getIRIMappers().add(iri -> resolve(iri, importFetcher, budget));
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

    private static IRI resolve(IRI iri, ImportFetcher importFetcher, LoadBudget budget) {
        String address = iri.toString();
        if (ImportFetcher.hostOf(address) == null) {
            return importFetcher.policy().allowLocalFiles() ? null : missing(address);
        }
        if (Boolean.FALSE.equals(budget.decided(address)) || !budget.admit(address)) {
            return missing(address);
        }
        Optional<Path> file = importFetcher.fetch(address);
        if (file.isEmpty() || !budget.charge(address, sizeOf(file.get()))) {
            return missing(address);
        }
        return IRI.create(file.get().toUri());
    }

    private static long sizeOf(Path file) {
        try {
            return Files.size(file);
        } catch (IOException e) {
            return 0;
        }
    }

    private static IRI missing(String address) {
        return IRI.create("file:///ontocode-missing-import-" + Integer.toHexString(address.hashCode()));
    }
}
