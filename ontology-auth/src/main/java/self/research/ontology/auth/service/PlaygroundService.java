package self.research.ontology.auth.service;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.Refill;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import self.research.ontology.auth.repository.PlaygroundRepository;
import self.research.ontology.auth.repository.PlaygroundRepository.InterestResult;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

@Service
public class PlaygroundService {

    public enum Status { SAVED, ALREADY_SUBMITTED, IGNORED, CONSENT_REQUIRED, INVALID_EMAIL, INVALID_NOTE,
        RATE_LIMITED, LIST_FULL }

    public record InterestRequest(String email, String note, Boolean consent, String website) {
    }

    public record Submission(Status status, boolean canAddEmail, String newCookieId) {
    }

    static final String CONSENT_VERSION = "2026-12-v1";
    static final int MAX_NOTE_CODE_POINTS = 280;
    static final int MAX_EMAIL_LENGTH = 254;
    private static final int MAX_USER_AGENT = 256;
    private static final int MAX_TRACKED_IPS = 10_000;
    private static final Pattern COOKIE_ID = Pattern.compile("[0-9a-f]{32}");
    private static final Pattern EMAIL = Pattern.compile(
            "^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,63}$");
    private static final Logger log = LoggerFactory.getLogger(PlaygroundService.class);

    private final PlaygroundRepository repository;
    private final byte[] secret;
    private final int interestPerIpPerDay;
    private final int visitsPerIpPerHour;
    private final int maxInterestRows;
    private final int retentionDays;
    private final Clock clock;
    private final Map<String, Bucket> interestBuckets = boundedMap();
    private final Map<String, Bucket> visitBuckets = boundedMap();

    @Autowired
    public PlaygroundService(PlaygroundRepository repository,
                             @Value("${ontocode.playground.hash-secret:}") String hashSecret,
                             @Value("${jwt.secret:}") String fallbackSecret,
                             @Value("${ontocode.playground.interest-per-ip-per-day:5}") int interestPerIpPerDay,
                             @Value("${ontocode.playground.visits-per-ip-per-hour:60}") int visitsPerIpPerHour,
                             @Value("${ontocode.playground.max-interest-rows:5000}") int maxInterestRows,
                             @Value("${ontocode.playground.retention-days:180}") int retentionDays) {
        this(repository, hashSecret, fallbackSecret, interestPerIpPerDay, visitsPerIpPerHour, maxInterestRows,
                retentionDays, Clock.systemUTC());
    }

    PlaygroundService(PlaygroundRepository repository, String hashSecret, String fallbackSecret,
                      int interestPerIpPerDay, int visitsPerIpPerHour, int maxInterestRows, int retentionDays,
                      Clock clock) {
        this.repository = repository;
        this.secret = resolveSecret(hashSecret, fallbackSecret);
        this.interestPerIpPerDay = interestPerIpPerDay;
        this.visitsPerIpPerHour = visitsPerIpPerHour;
        this.maxInterestRows = maxInterestRows;
        this.retentionDays = retentionDays;
        this.clock = clock;
    }

    public int cookieMaxAgeSeconds() {
        return (int) Duration.ofDays(retentionDays).toSeconds();
    }

    public boolean recordVisit(String clientIp, String userAgent) {
        String ipKey = hmac("ip|" + clientIp);
        if (!bucketFor(visitBuckets, ipKey, visitsPerIpPerHour, Duration.ofHours(1)).tryConsume(1)) {
            return false;
        }
        Instant now = clock.instant();
        LocalDate day = now.atZone(ZoneOffset.UTC).toLocalDate();
        String agent = userAgent == null ? "" : truncate(userAgent, MAX_USER_AGENT);
        repository.recordVisit(day, hmac("visit|" + day + "|" + clientIp + "|" + agent), now);
        return true;
    }

    public Submission submitInterest(InterestRequest request, String clientIp, String cookieId) {
        if (request.website() != null && !request.website().isBlank()) {
            return new Submission(Status.IGNORED, false, null);
        }
        if (!Boolean.TRUE.equals(request.consent())) {
            return rejected(Status.CONSENT_REQUIRED);
        }
        String email = normalizeEmail(request.email());
        if (email != null && (email.length() > MAX_EMAIL_LENGTH || !EMAIL.matcher(email).matches())) {
            return rejected(Status.INVALID_EMAIL);
        }
        String note = normalizeNote(request.note());
        if (note != null && note.codePointCount(0, note.length()) > MAX_NOTE_CODE_POINTS) {
            return rejected(Status.INVALID_NOTE);
        }
        String ipKey = hmac("ip|" + clientIp);
        if (!bucketFor(interestBuckets, ipKey, interestPerIpPerDay, Duration.ofDays(1)).tryConsume(1)) {
            return rejected(Status.RATE_LIMITED);
        }
        boolean issued = cookieId == null || !COOKIE_ID.matcher(cookieId).matches();
        String id = issued ? newCookieId() : cookieId;
        InterestResult result = repository.recordInterest(hmac("interest|" + id), email, note, CONSENT_VERSION,
                maxInterestRows, clock.instant());
        return switch (result.status()) {
            case SAVED -> new Submission(Status.SAVED, result.emailMissing(), id);
            case ALREADY_SUBMITTED -> new Submission(Status.ALREADY_SUBMITTED, result.emailMissing(), null);
            case LIST_FULL -> rejected(Status.LIST_FULL);
        };
    }

    String hmac(String value) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("HMAC unavailable", e);
        }
    }

    private static Submission rejected(Status status) {
        return new Submission(status, false, null);
    }

    private static String normalizeEmail(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return raw.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizeNote(String raw) {
        if (raw == null) {
            return null;
        }
        String note = raw.replaceAll("[\\p{Cc}\\p{Cf}]", " ").trim();
        return note.isEmpty() ? null : note;
    }

    private static String truncate(String value, int max) {
        return value.length() <= max ? value : value.substring(0, max);
    }

    private static String newCookieId() {
        byte[] bytes = new byte[16];
        new SecureRandom().nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    private static Bucket bucketFor(Map<String, Bucket> buckets, String key, int capacity, Duration period) {
        return buckets.computeIfAbsent(key, k -> Bucket.builder()
                .addLimit(Bandwidth.classic(capacity, Refill.intervally(capacity, period)))
                .build());
    }

    private static Map<String, Bucket> boundedMap() {
        return Collections.synchronizedMap(new LinkedHashMap<>(256, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Bucket> eldest) {
                return size() > MAX_TRACKED_IPS;
            }
        });
    }

    private static byte[] resolveSecret(String configured, String fallback) {
        if (configured != null && !configured.isBlank()) {
            return configured.getBytes(StandardCharsets.UTF_8);
        }
        if (fallback != null && !fallback.isBlank()) {
            return derive(fallback);
        }
        log.warn("No Playground hash secret and no JWT secret available; using a random per-start secret, so "
                + "Playground interest cookies stop matching after a restart");
        byte[] random = new byte[32];
        new SecureRandom().nextBytes(random);
        return random;
    }

    private static byte[] derive(String base) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(base.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return mac.doFinal("ontocode-playground-v1".getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            throw new IllegalStateException("HMAC unavailable", e);
        }
    }
}
