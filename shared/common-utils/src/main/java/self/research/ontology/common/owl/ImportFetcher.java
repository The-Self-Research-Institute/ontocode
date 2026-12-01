package self.research.ontology.common.owl;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import self.research.ontology.common.net.SafeUrlFetch;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;
import java.util.stream.Stream;

final class ImportFetcher {

    private static final Logger log = LoggerFactory.getLogger(ImportFetcher.class);
    static final long FAILURE_MEMORY_MS = 10 * 60 * 1000L;
    static final int CONNECT_TIMEOUT_MS = 5_000;
    static final int READ_TIMEOUT_MS = 30_000;

    @FunctionalInterface
    interface Downloader {
        Path download(String address, long maxBytes, boolean allowInternal, SafeUrlFetch.Limits limits) throws IOException;
    }

    private final OntologyImports.Policy policy;
    private final Downloader downloader;
    private final LongSupplier clock;
    private final Map<String, Long> failedUntil = new ConcurrentHashMap<>();
    private final Map<String, Object> locks = new ConcurrentHashMap<>();

    ImportFetcher(OntologyImports.Policy policy) {
        this(policy, SafeUrlFetch::downloadToTemp, System::currentTimeMillis);
    }

    ImportFetcher(OntologyImports.Policy policy, Downloader downloader, LongSupplier clock) {
        this.policy = policy;
        this.downloader = downloader;
        this.clock = clock;
    }

    Optional<Path> fetch(String address) {
        String host = hostOf(address);
        if (host == null || !policy.allows(host)) {
            return Optional.empty();
        }
        Long until = failedUntil.get(address);
        if (until != null && until > clock.getAsLong()) {
            return Optional.empty();
        }
        Path cached = policy.cacheDir().resolve(fileName(address));
        if (fresh(cached)) {
            return Optional.of(cached);
        }
        synchronized (locks.computeIfAbsent(address, key -> new Object())) {
            if (fresh(cached)) {
                return Optional.of(cached);
            }
            try {
                SafeUrlFetch.Limits limits = new SafeUrlFetch.Limits(CONNECT_TIMEOUT_MS, READ_TIMEOUT_MS, policy::allows);
                Path downloaded = downloader.download(address, policy.maxDocumentBytes(), policy.allowInternal(), limits);
                Files.createDirectories(policy.cacheDir());
                Files.move(downloaded, cached, StandardCopyOption.REPLACE_EXISTING);
                failedUntil.remove(address);
                trimCache();
                return Optional.of(cached);
            } catch (IOException | RuntimeException e) {
                failedUntil.put(address, clock.getAsLong() + FAILURE_MEMORY_MS);
                log.info("Import {} could not be downloaded and is skipped: {}", address, e.getMessage());
                return Optional.empty();
            }
        }
    }

    private boolean fresh(Path cached) {
        try {
            return Files.isRegularFile(cached)
                    && clock.getAsLong() - Files.getLastModifiedTime(cached).toMillis() < policy.cacheTtl().toMillis();
        } catch (IOException e) {
            return false;
        }
    }

    private void trimCache() {
        try (Stream<Path> files = Files.list(policy.cacheDir())) {
            List<Path> entries = new ArrayList<>(files.filter(Files::isRegularFile).toList());
            long total = 0;
            for (Path entry : entries) {
                total += Files.size(entry);
            }
            entries.sort(Comparator.comparingLong(ImportFetcher::modified));
            for (Path entry : entries) {
                if (total <= policy.maxCacheBytes()) {
                    break;
                }
                long size = Files.size(entry);
                Files.deleteIfExists(entry);
                total -= size;
            }
        } catch (IOException e) {
            log.debug("Could not trim the import cache: {}", e.getMessage());
        }
    }

    private static long modified(Path file) {
        try {
            return Files.getLastModifiedTime(file).toMillis();
        } catch (IOException e) {
            return 0;
        }
    }

    static String hostOf(String address) {
        try {
            URI uri = URI.create(address.trim());
            String scheme = uri.getScheme();
            if (scheme == null || !(scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"))) {
                return null;
            }
            return uri.getHost() == null ? null : uri.getHost().toLowerCase(Locale.ROOT);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    static String fileName(String address) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(address.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash) + ".owl";
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
