package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.common.owl.ImportCheck;

import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class ImportAddressCheckTest {

    private static ImportAddressCheck answering(ImportCheck result, boolean localFilesAllowed) {
        return new ImportAddressCheck(new AssistantProviderRateLimiter(20, Duration.ofMinutes(1), 1_000,
                Clock.systemUTC()), address -> result, () -> Set.of("purl.org", "example.org"), localFilesAllowed);
    }

    private static Map<String, Object> answer(ImportCheck.Status status, String detail) {
        return answering(new ImportCheck(status, detail, -1, false, null, 0), false).check("x");
    }

    @Test
    void aFoundOntologyIsGreenWithItsCounts() {
        Map<String, Object> answer = answering(new ImportCheck(ImportCheck.Status.FOUND, null, 1240, false,
                "http://ex.org/onto", 2), false).check("http://ex.org/onto");

        assertThat(answer).containsEntry("status", "found").containsEntry("tone", "ok")
                .containsEntry("message", "Found: 1,240 triples, and it imports 2 more ontologies.")
                .containsEntry("tripleCount", 1240L).containsEntry("importCount", 2);
    }

    @Test
    void aHugeOntologyIsStillGreenButSaysItIsLoadedWhenReasoning() {
        Map<String, Object> answer = answering(new ImportCheck(ImportCheck.Status.FOUND, null, 5_000_000, true,
                null, 0), false).check("x");

        assertThat(answer.get("message").toString()).startsWith("Found: more than 5,000,000 triples.")
                .contains("loaded when reasoning");
    }

    @Test
    void problemsThatCanStillBeAddedAreYellow() {
        assertThat(answer(ImportCheck.Status.UNREACHABLE, "The site answered HTTP 404"))
                .containsEntry("tone", "warn")
                .containsEntry("message", "Couldn't reach this address: The site answered HTTP 404.");
        assertThat(answer(ImportCheck.Status.NAME_ONLY, null)).containsEntry("tone", "warn");
        assertThat(answer(ImportCheck.Status.NOT_ONTOLOGY, "The address returned a web page"))
                .containsEntry("message", "This address didn't return an ontology: The address returned a web page.");
        assertThat(answer(ImportCheck.Status.BUSY, null)).containsEntry("tone", "warn");
        assertThat(answer(ImportCheck.Status.TOO_LARGE, null)).containsEntry("tone", "warn");
    }

    @Test
    void addressesThatMustNotBeAddedAreRed() {
        assertThat(answer(ImportCheck.Status.INVALID, null)).containsEntry("tone", "error");
        assertThat(answer(ImportCheck.Status.BLOCKED, null)).containsEntry("tone", "error")
                .containsEntry("message", "Addresses inside private networks aren't allowed.");
        assertThat(answer(ImportCheck.Status.NOT_ALLOWED, null)).containsEntry("tone", "error")
                .containsEntry("message", "Your admin only allows imports from: example.org, purl.org.");
    }

    @Test
    void localFilesAreNeutralOnTheDesktopAndAWarningOnTheServer() {
        ImportCheck local = new ImportCheck(ImportCheck.Status.LOCAL_FILE, null, -1, false, null, 0);

        assertThat(answering(local, true).check("C:\\x.owl")).containsEntry("tone", "neutral");
        assertThat(answering(local, false).check("file:///x.owl")).containsEntry("tone", "warn");
    }

    @Test
    void eachCallerGetsTwentyChecksAMinute() {
        ImportAddressCheck checks = answering(new ImportCheck(ImportCheck.Status.FOUND, null, 1, false, null, 0), false);

        for (int i = 0; i < 20; i++) {
            assertThat(checks.admit("user:a").allowed()).isTrue();
        }
        assertThat(checks.admit("user:a").allowed()).isFalse();
        assertThat(checks.admit("user:b").allowed()).isTrue();
    }
}
