package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class HealthCurrentEditsScenarioTest {
    private static final String PROJECT = "vitals";
    private static final String WITHOUT_PLACEHOLDER_RULE = "shp:UnitPresent , shp:ValueIsNumber .";
    private static final String WITH_PLACEHOLDER_RULE = "shp:UnitPresent , shp:UnitNotPlaceholder , shp:ValueIsNumber .";

    @TempDir
    Path dir;

    private final StorageManager storage = mock(StorageManager.class);
    private final DesktopEditJournal journal = mock(DesktopEditJournal.class);
    private final DesktopDraftSaver saver = mock(DesktopDraftSaver.class);
    private final DesktopEditsSnapshot edits = new DesktopEditsSnapshot(storage, journal, saver);
    private final HealthShaclTrial trial = new HealthShaclTrial(true);
    private Path saved;
    private Path draft;
    private String savedText;

    @BeforeEach
    void aSavedFileAndADraftWhereOnlyOneRuleWasChanged() throws IOException {
        try (var stream = HealthCurrentEditsScenarioTest.class.getResourceAsStream("/shacl/vitals-unit-rules.owl")) {
            savedText = new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        }
        assertTrue(savedText.contains(WITH_PLACEHOLDER_RULE));
        saved = dir.resolve("ontology.current.owl");
        draft = dir.resolve("ontology.draft.owl");
        Files.writeString(saved, savedText, StandardCharsets.UTF_8);
        Files.writeString(draft, savedText.replace(WITH_PLACEHOLDER_RULE, WITHOUT_PLACEHOLDER_RULE), StandardCharsets.UTF_8);
        when(storage.draftOntologyPath(PROJECT)).thenReturn(draft);
        when(storage.hasDraft(PROJECT)).thenReturn(true);
        when(journal.hasPending(PROJECT)).thenReturn(false);
        when(journal.lastSeq(PROJECT)).thenReturn(3L);
        when(saver.failure(PROJECT)).thenReturn(Optional.empty());
    }

    @Test
    void changingOnlyARuleChangesTheCurrentEditsResultAndLeavesTheSavedResultAlone() throws Exception {
        String savedHash = hash(saved);
        String draftHash = hash(draft);

        var savedBefore = trial.inspect(null, saved, options());
        var key = edits.key(PROJECT, false);
        HealthShaclTrial.TrialResult current;
        try (var copy = edits.copy(PROJECT, key.file())) {
            current = trial.inspect(null, copy.file().path(), options());
        }
        var savedAfter = trial.inspect(null, saved, options());

        assertEquals("COMPLETE", savedBefore.check().status());
        assertEquals("COMPLETE", current.check().status());
        assertEquals(11, savedBefore.findings().size());
        assertEquals(10, current.findings().size());
        assertEquals(ids(savedBefore), ids(savedAfter));
        assertEquals(savedHash, hash(saved));
        assertEquals(draftHash, hash(draft));
    }

    @Test
    void everyFindingThatSurvivesKeepsTheSameIdAndOnlyTheDroppedRuleIsResolved() throws Exception {
        var savedResult = trial.inspect(null, saved, options());
        var key = edits.key(PROJECT, false);
        HealthShaclTrial.TrialResult current;
        try (var copy = edits.copy(PROJECT, key.file())) {
            current = trial.inspect(null, copy.file().path(), options());
        }

        Set<String> before = ids(savedResult);
        Set<String> after = ids(current);
        assertTrue(before.containsAll(after), "a current-edits finding has an id the saved file never had");
        Set<String> resolved = before.stream().filter(id -> !after.contains(id)).collect(Collectors.toSet());
        assertEquals(1, resolved.size());
        var gone = savedResult.findings().stream().filter(issue -> resolved.contains(issue.id())).findFirst().orElseThrow();
        assertEquals(HealthReportService.Severity.WARNING, gone.severity());
        assertTrue(gone.message().contains("placeholder"));
    }

    @Test
    void anEditThatChangesNothingGivesTheSameIdsAsTheSavedFile() throws Exception {
        Files.writeString(draft, savedText, StandardCharsets.UTF_8);
        var key = edits.key(PROJECT, false);
        HealthShaclTrial.TrialResult current;
        try (var copy = edits.copy(PROJECT, key.file())) {
            current = trial.inspect(null, copy.file().path(), options());
        }

        assertEquals(ids(trial.inspect(null, saved, options())), ids(current));
    }

    @Test
    void aRuleThatCannotBeReadIsReportedNotSilentlyDropped() throws Exception {
        Files.writeString(draft, savedText.replace("sh:minCount 1 ;", "sh:minCount ;"), StandardCharsets.UTF_8);
        var key = edits.key(PROJECT, false);
        HealthShaclTrial.TrialResult current;
        try (var copy = edits.copy(PROJECT, key.file())) {
            current = trial.inspect(null, copy.file().path(), options());
        }

        assertNotEquals("COMPLETE", current.check().status());
        assertNotNull(current.check().reason());
    }

    private static Set<String> ids(HealthShaclTrial.TrialResult result) {
        return result.findings().stream().map(HealthReportService.Issue::id).collect(Collectors.toSet());
    }

    private static HealthScanOptions options() {
        return new HealthScanOptions(Set.of(HealthShaclTrial.CODE), System.nanoTime() + TimeUnit.SECONDS.toNanos(30),
                1_000, 1_000, HealthScanOptions.QUIET, () -> false);
    }

    private static String hash(Path file) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(file)));
    }
}
