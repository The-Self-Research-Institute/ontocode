package self.research.ontology.auth.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import self.research.ontology.auth.repository.JdbcPlaygroundRepository;
import self.research.ontology.auth.repository.PlaygroundRepository;
import self.research.ontology.auth.service.PlaygroundService.InterestRequest;
import self.research.ontology.auth.service.PlaygroundService.Status;
import self.research.ontology.auth.service.PlaygroundService.Submission;
import self.research.ontology.common.db.testing.EmbeddedTestDatabase;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PlaygroundServiceTest {

    private static final String IP = "203.0.113.9";
    private static final String SECRET = "test-secret";

    private final JdbcTemplate jdbc = EmbeddedTestDatabase.jdbc();
    private final JdbcPlaygroundRepository repository =
            new JdbcPlaygroundRepository(jdbc, EmbeddedTestDatabase.transactions());
    private PlaygroundService service;

    @BeforeEach
    void setUp() {
        jdbc.update("delete from playground_interest");
        jdbc.update("delete from playground_visit_day");
        service = serviceAt("2026-12-10T10:00:00Z", 5, 60, 1000);
    }

    private PlaygroundService serviceAt(String instant, int perDay, int visitsPerHour, int maxRows) {
        return new PlaygroundService(repository, SECRET, "", perDay, visitsPerHour, maxRows, 180,
                Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
    }

    private static InterestRequest request(String email, String note, Boolean consent, String website) {
        return new InterestRequest(email, note, consent, website);
    }

    private static InterestRequest valid(String email) {
        return request(email, null, true, null);
    }

    private long count(String table) {
        return jdbc.queryForObject("select count(*) from " + table, Long.class);
    }

    @Test
    void validEmailIsSavedNormalisedAndASecretCookieIdIsIssued() {
        Submission result = service.submitInterest(valid("  Alice@Example.ORG "), IP, null);

        assertEquals(Status.SAVED, result.status());
        assertNotNull(result.newCookieId());
        assertTrue(result.newCookieId().matches("[0-9a-f]{32}"));
        assertEquals("alice@example.org", jdbc.queryForObject("select email from playground_interest", String.class));
    }

    @Test
    void thePlainCookieIdIsNeverStored() {
        Submission result = service.submitInterest(valid("a@x.org"), IP, null);

        String stored = jdbc.queryForObject("select id_hash from playground_interest", String.class);
        assertNotEquals(result.newCookieId(), stored);
        assertFalse(stored.contains(result.newCookieId()));
    }

    @Test
    void submissionWithoutEmailIsAccepted() {
        Submission result = service.submitInterest(request(null, "try swrl", true, null), IP, null);

        assertEquals(Status.SAVED, result.status());
        assertTrue(result.canAddEmail());
    }

    @Test
    void secondSubmissionWithTheSameCookieIsAlreadySubmitted() {
        Submission first = service.submitInterest(valid("a@x.org"), IP, null);

        Submission second = service.submitInterest(valid("a@x.org"), IP, first.newCookieId());

        assertEquals(Status.ALREADY_SUBMITTED, second.status());
        assertNull(second.newCookieId());
        assertEquals(1, count("playground_interest"));
    }

    @Test
    void addingAnEmailLaterWithTheSameCookieKeepsOneRow() {
        Submission first = service.submitInterest(request(null, null, true, null), IP, null);

        Submission second = service.submitInterest(valid("late@x.org"), IP, first.newCookieId());

        assertEquals(Status.ALREADY_SUBMITTED, second.status());
        assertFalse(second.canAddEmail());
        assertEquals(1, count("playground_interest"));
    }

    @Test
    void sameEmailFromANewBrowserGivesTheSameAnswerAsAFirstSubmission() {
        Submission first = service.submitInterest(valid("same@x.org"), IP, null);

        Submission other = service.submitInterest(valid("SAME@x.org"), "198.51.100.4", null);

        assertEquals(first.status(), other.status());
        assertNotNull(other.newCookieId());
        assertEquals(1, jdbc.queryForObject("select count(*) from playground_interest where email='same@x.org'", Long.class));
    }

    @Test
    void malformedCookieValueIsReplacedWithAFreshOne() {
        Submission result = service.submitInterest(valid("a@x.org"), IP, "../../etc/passwd");

        assertEquals(Status.SAVED, result.status());
        assertTrue(result.newCookieId().matches("[0-9a-f]{32}"));
    }

    @Test
    void invalidEmailsAreRefusedAndNothingIsStored() {
        for (String bad : new String[]{"alice@", "@x.org", "alice", "a b@x.org", "a@x", "a@@x.org", "<a>@x.org",
                "a@x.org\nbcc:evil@x.org", "a".repeat(65) + "@x.org", "a@" + "b".repeat(250) + ".org"}) {
            assertEquals(Status.INVALID_EMAIL, service.submitInterest(valid(bad), IP, null).status(), bad);
        }
        assertEquals(0, count("playground_interest"));
    }

    @Test
    void consentIsRequiredEvenWithoutAnEmail() {
        assertEquals(Status.CONSENT_REQUIRED, service.submitInterest(request(null, null, false, null), IP, null).status());
        assertEquals(Status.CONSENT_REQUIRED, service.submitInterest(request(null, null, null, null), IP, null).status());
        assertEquals(0, count("playground_interest"));
    }

    @Test
    void noteOverTwoHundredEightyCharactersIsRefusedButExactlyTwoHundredEightyIsKept() {
        assertEquals(Status.INVALID_NOTE,
                service.submitInterest(request(null, "x".repeat(281), true, null), IP, null).status());
        assertEquals(Status.SAVED,
                service.submitInterest(request(null, "é".repeat(280), true, null), IP, null).status());
    }

    @Test
    void noteControlCharactersAreStripped() {
        service.submitInterest(request(null, "line1\nline2‮evil", true, null), IP, null);

        assertEquals("line1 line2 evil", jdbc.queryForObject("select note from playground_interest", String.class));
    }

    @Test
    void filledHoneypotStoresNothingAndIssuesNoCookie() {
        Submission result = service.submitInterest(request("bot@x.org", null, true, "http://spam"), IP, null);

        assertEquals(Status.IGNORED, result.status());
        assertNull(result.newCookieId());
        assertEquals(0, count("playground_interest"));
    }

    @Test
    void sixthNewSubmissionFromOneIpInADayIsRateLimited() {
        for (int i = 0; i < 5; i++) {
            assertEquals(Status.SAVED, service.submitInterest(valid("u" + i + "@x.org"), IP, null).status());
        }

        assertEquals(Status.RATE_LIMITED, service.submitInterest(valid("u6@x.org"), IP, null).status());
        assertEquals(Status.SAVED, service.submitInterest(valid("other@x.org"), "198.51.100.77", null).status());
    }

    @Test
    void refusedInputDoesNotUseUpTheRateLimit() {
        for (int i = 0; i < 20; i++) {
            service.submitInterest(valid("bad"), IP, null);
        }

        assertEquals(Status.SAVED, service.submitInterest(valid("good@x.org"), IP, null).status());
    }

    @Test
    void fullListIsReported() {
        PlaygroundService tiny = serviceAt("2026-12-10T10:00:00Z", 5, 60, 1);
        tiny.submitInterest(valid("a@x.org"), IP, null);

        assertEquals(Status.LIST_FULL, tiny.submitInterest(valid("b@x.org"), "198.51.100.1", null).status());
    }

    @Test
    void visitIsCountedOncePerPersonPerDay() {
        assertTrue(service.recordVisit(IP, "Mozilla/5.0"));
        assertTrue(service.recordVisit(IP, "Mozilla/5.0"));
        assertTrue(service.recordVisit("198.51.100.2", "Mozilla/5.0"));

        assertEquals(2, count("playground_visit_day"));
    }

    @Test
    void samePersonOnTheNextDayGetsADifferentHash() {
        service.recordVisit(IP, "Mozilla/5.0");
        serviceAt("2026-12-11T10:00:00Z", 5, 60, 1000).recordVisit(IP, "Mozilla/5.0");

        assertEquals(2, jdbc.queryForObject("select count(distinct visitor_hash) from playground_visit_day", Long.class));
    }

    @Test
    void visitStoresNeitherTheIpNorTheUserAgent() {
        service.recordVisit(IP, "Mozilla/5.0 UniqueAgent");

        String hash = jdbc.queryForObject("select visitor_hash from playground_visit_day", String.class);
        assertFalse(hash.contains("203.0.113"));
        assertFalse(hash.contains("UniqueAgent"));
        assertEquals(64, hash.length());
    }

    @Test
    void visitPingsAreRateLimitedPerIp() {
        PlaygroundService strict = serviceAt("2026-12-10T10:00:00Z", 5, 3, 1000);
        for (int i = 0; i < 3; i++) {
            assertTrue(strict.recordVisit(IP, "ua"));
        }

        assertFalse(strict.recordVisit(IP, "ua"));
        assertTrue(strict.recordVisit("198.51.100.5", "ua"));
    }

    @Test
    void differentSecretsGiveDifferentHashes() {
        PlaygroundService other = new PlaygroundService(repository, "another-secret", "", 5, 60, 1000, 180, Clock.systemUTC());

        assertNotEquals(service.hmac("x"), other.hmac("x"));
    }

    @Test
    void databaseFailureSurfacesSoTheControllerCanAnswerPlainly() {
        PlaygroundRepository broken = mock(PlaygroundRepository.class);
        when(broken.recordInterest(any(), any(), any(), any(), anyInt(), any()))
                .thenThrow(new DataAccessResourceFailureException("down"));
        PlaygroundService failing = new PlaygroundService(broken, SECRET, "", 5, 60, 1000, 180, Clock.systemUTC());

        assertThrows(DataAccessResourceFailureException.class, () -> failing.submitInterest(valid("a@x.org"), IP, null));
    }

    @Test
    void withoutADedicatedSecretTheHashIsDerivedFromTheJwtSecretAndStaysStableAcrossRestarts() {
        PlaygroundService first = new PlaygroundService(repository, "", "jwt-base", 5, 60, 1000, 180, Clock.systemUTC());
        PlaygroundService restarted = new PlaygroundService(repository, "", "jwt-base", 5, 60, 1000, 180, Clock.systemUTC());
        PlaygroundService otherBase = new PlaygroundService(repository, "", "jwt-other", 5, 60, 1000, 180, Clock.systemUTC());

        assertEquals(first.hmac("x"), restarted.hmac("x"));
        assertNotEquals(first.hmac("x"), otherBase.hmac("x"));
        assertNotEquals("jwt-base", first.hmac("jwt-base"));
    }

    @Test
    void withNoSecretAtAllEachStartUsesADifferentRandomKey() {
        PlaygroundService first = new PlaygroundService(repository, "", "", 5, 60, 1000, 180, Clock.systemUTC());
        PlaygroundService second = new PlaygroundService(repository, "", "", 5, 60, 1000, 180, Clock.systemUTC());

        assertNotEquals(first.hmac("x"), second.hmac("x"));
    }

    @Test
    void cookieLivesAsLongAsTheRetentionPeriod() {
        assertEquals(180 * 24 * 3600, service.cookieMaxAgeSeconds());
    }
}
