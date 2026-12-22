package self.research.ontology.common.owl;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import self.research.ontology.common.net.SafeUrlFetch;

import java.io.IOException;
import java.io.InterruptedIOException;
import java.net.ConnectException;
import java.net.URI;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.LongSupplier;
import java.util.stream.Stream;

final class ImportFetcher {

    private static final Logger log = LoggerFactory.getLogger(ImportFetcher.class);
    static final long FAILURE_MEMORY_MS = 10 * 60 * 1000L;
    static final int CONNECT_TIMEOUT_MS = 5_000;
    static final int READ_TIMEOUT_MS = 30_000;
    static final long TOTAL_TIMEOUT_MS = 60_000;
    static final long LOAD_WAIT_MS = 10_000;
    static final long RECENT_FILE_MS = 5 * 60 * 1000L;
    static final int MAX_REMEMBERED = 1_000;
    private static final int STRIPES = 64;

    enum Failure { NOT_WEB, NOT_ALLOWED, BLOCKED, UNREACHABLE, TOO_LARGE, BUSY }

    record Outcome(Path file, Failure failure, String detail) {
        static Outcome ok(Path file) {
            return new Outcome(file, null, null);
        }

        static Outcome failed(Failure failure, String detail) {
            return new Outcome(null, failure, detail);
        }
    }

    private record Remembered(long until, Failure failure, String detail) {
    }

    @FunctionalInterface
    interface Downloader {
        Path download(String address, long maxBytes, boolean allowInternal, SafeUrlFetch.Limits limits) throws IOException;
    }

    private final OntologyImports.Policy policy;
    private final Downloader downloader;
    private final LongSupplier clock;
    private final Semaphore slots;
    private final ReentrantLock[] stripes = new ReentrantLock[STRIPES];
    private final Map<String, Remembered> failed = Collections.synchronizedMap(new LinkedHashMap<>() {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Remembered> eldest) {
            return size() > MAX_REMEMBERED;
        }
    });

    ImportFetcher(OntologyImports.Policy policy) {
        this(policy, SafeUrlFetch::downloadToTemp, System::currentTimeMillis);
    }

    ImportFetcher(OntologyImports.Policy policy, Downloader downloader, LongSupplier clock) {
        this.policy = policy;
        this.downloader = downloader;
        this.clock = clock;
        this.slots = new Semaphore(Math.max(1, policy.maxConcurrentDownloads()), true);
        for (int i = 0; i < STRIPES; i++) {
            stripes[i] = new ReentrantLock();
        }
    }

    OntologyImports.Policy policy() {
        return policy;
    }

    Optional<Path> fetch(String address) {
        return Optional.ofNullable(fetch(address, LOAD_WAIT_MS).file());
    }

    Outcome fetch(String address, long waitMs) {
        String host = hostOf(address);
        if (host == null) {
            return Outcome.failed(Failure.NOT_WEB, null);
        }
        if (!policy.allows(host)) {
            return Outcome.failed(Failure.NOT_ALLOWED, null);
        }
        Outcome known = remembered(address);
        if (known != null) {
            return known;
        }
        Path cached = policy.cacheDir().resolve(fileName(policy.allowsInternal(host) ? "internal:" + address : address));
        if (fresh(cached)) {
            return Outcome.ok(cached);
        }
        long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(waitMs);
        ReentrantLock lock = stripes[Math.floorMod(address.hashCode(), STRIPES)];
        if (!tryLock(lock, deadline)) {
            return Outcome.failed(Failure.BUSY, null);
        }
        try {
            Outcome again = remembered(address);
            if (again != null) {
                return again;
            }
            if (fresh(cached)) {
                return Outcome.ok(cached);
            }
            if (!tryAcquire(deadline)) {
                return Outcome.failed(Failure.BUSY, null);
            }
            try {
                return download(address, cached);
            } finally {
                slots.release();
            }
        } finally {
            lock.unlock();
        }
    }

    private Outcome download(String address, Path cached) {
        try {
            SafeUrlFetch.Limits limits = new SafeUrlFetch.Limits(CONNECT_TIMEOUT_MS, READ_TIMEOUT_MS, policy::allows,
                    TOTAL_TIMEOUT_MS, policy::allowsInternal);
            Path downloaded = downloader.download(address, policy.maxDocumentBytes(), policy.allowInternal(), limits);
            Files.createDirectories(policy.cacheDir());
            Files.move(downloaded, cached, StandardCopyOption.REPLACE_EXISTING);
            failed.remove(address);
            trimCache();
            return Outcome.ok(cached);
        } catch (IOException | RuntimeException e) {
            Outcome outcome = classify(e);
            if (outcome.failure() == Failure.UNREACHABLE || outcome.failure() == Failure.TOO_LARGE) {
                failed.put(address, new Remembered(clock.getAsLong() + FAILURE_MEMORY_MS, outcome.failure(),
                        outcome.detail()));
            }
            log.info("Import download skipped: {}", outcome.failure());
            return outcome;
        }
    }

    static Outcome classify(Exception e) {
        if (e instanceof SafeUrlFetch.BlockedAddressException) {
            return Outcome.failed(Failure.BLOCKED, null);
        }
        if (e instanceof SafeUrlFetch.HostNotAllowedException) {
            return Outcome.failed(Failure.NOT_ALLOWED, null);
        }
        if (e instanceof SafeUrlFetch.TooLargeException) {
            return Outcome.failed(Failure.TOO_LARGE, null);
        }
        if (e instanceof SafeUrlFetch.HttpStatusException status) {
            return Outcome.failed(Failure.UNREACHABLE, "The site answered HTTP " + status.status());
        }
        if (e instanceof UnknownHostException) {
            return Outcome.failed(Failure.UNREACHABLE, "The site could not be found");
        }
        if (e instanceof InterruptedIOException) {
            return Outcome.failed(Failure.UNREACHABLE, "The site took too long to answer");
        }
        if (e instanceof ConnectException) {
            return Outcome.failed(Failure.UNREACHABLE, "The site refused the connection");
        }
        return Outcome.failed(Failure.UNREACHABLE, "The download failed");
    }

    private Outcome remembered(String address) {
        Remembered known = failed.get(address);
        if (known == null || known.until() <= clock.getAsLong()) {
            return null;
        }
        return Outcome.failed(known.failure(), known.detail());
    }

    private static boolean tryLock(ReentrantLock lock, long deadline) {
        try {
            return lock.tryLock(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private boolean tryAcquire(long deadline) {
        try {
            return slots.tryAcquire(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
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
            long now = clock.getAsLong();
            for (Path entry : entries) {
                if (total <= policy.maxCacheBytes()) {
                    break;
                }
                if (now - modified(entry) < RECENT_FILE_MS) {
                    continue;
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
