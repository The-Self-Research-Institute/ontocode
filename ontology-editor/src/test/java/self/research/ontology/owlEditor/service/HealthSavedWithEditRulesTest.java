package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import self.research.ontology.owlEditor.service.DesktopSavedHealthGraph.SavedFile;
import self.research.ontology.owlEditor.service.HealthReportService.Key;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;
import self.research.ontology.owlEditor.service.HealthReportService.Scope;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class HealthSavedWithEditRulesTest {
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
    private final AtomicInteger savedKeyCalls = new AtomicInteger();
    private Path saved;
    private Path draft;
    private String savedText;
    private Function<String, Key> savedKey;

    @BeforeEach
    void aSavedFileAndADraftWhereOnlyOneRuleWasChanged() throws IOException {
        try (var stream = HealthSavedWithEditRulesTest.class.getResourceAsStream("/shacl/vitals-unit-rules.owl")) {
            savedText = new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        }
        saved = dir.resolve("ontology.current.owl");
        draft = dir.resolve("ontology.draft.owl");
        Files.writeString(saved, savedText, StandardCharsets.UTF_8);
        Files.writeString(draft, savedText.replace(WITH_PLACEHOLDER_RULE, WITHOUT_PLACEHOLDER_RULE), StandardCharsets.UTF_8);
        when(storage.draftOntologyPath(PROJECT)).thenAnswer(call -> draft);
        when(storage.hasDraft(PROJECT)).thenReturn(true);
        when(journal.hasPending(PROJECT)).thenReturn(false);
        when(journal.lastSeq(PROJECT)).thenReturn(3L);
        when(saver.failure(PROJECT)).thenReturn(Optional.empty());
        savedKey = project -> {
            savedKeyCalls.incrementAndGet();
            return new Key(project, "saved-rev", new SavedFile(saved, "saved-rev"), Scope.SAVED, null, null);
        };
    }

    private Key key() {
        return HealthEditsScope.scoped(edits, Scope.SAVED_EDIT_RULES, PROJECT, savedKey, false);
    }

    @Test
    void theSavedFileCheckedWithTheCurrentRulesGivesTheSameFindingsAsTheCurrentEdits() throws Exception {
        var key = key();
        var editsKey = edits.key(PROJECT, false);
        HealthShaclTrial.TrialResult current;
        try (var copy = edits.copy(PROJECT, editsKey.file())) {
            current = trial.inspect(null, copy.file().path(), options());
        }

        var savedWithEditRules = trial.inspect(null, key.file().path(), options(), key.rulesOverride());
        var savedOwnRules = trial.inspect(null, saved, options());

        assertEquals(Scope.SAVED_EDIT_RULES, key.scope());
        assertEquals(saved, key.file().path());
        assertEquals(11, savedOwnRules.findings().size());
        assertEquals(10, savedWithEditRules.findings().size());
        assertEquals(ids(current), ids(savedWithEditRules));
    }

    @Test
    void nothingOnDiskChangesAndTheSavedFileOwnRulesStillGiveTheSavedResult() throws Exception {
        String savedHash = hash(saved);
        String draftHash = hash(draft);
        var before = ids(trial.inspect(null, saved, options()));

        key();

        assertEquals(before, ids(trial.inspect(null, saved, options())));
        assertEquals(savedHash, hash(saved));
        assertEquals(draftHash, hash(draft));
    }

    @Test
    void theSameRulesGiveTheSameKeyAndDifferentRulesGiveADifferentOne() throws Exception {
        var first = key();
        assertEquals(first, key());

        Files.writeString(draft, savedText, StandardCharsets.UTF_8);
        var rulesBackToTheSavedOnes = key();

        assertNotEquals(first, rulesBackToTheSavedOnes);
        assertNotEquals(first.revision(), rulesBackToTheSavedOnes.revision());
        assertNotEquals(HealthEditsScope.scoped(edits, Scope.EDITS, PROJECT, savedKey, false), first);
    }

    @Test
    void editsWithNoRulesMeanNoRulesAreCheckedAndNothingIsInvented() throws Exception {
        Files.writeString(draft, savedText.replaceAll("(?s)<health:shacl-shapes.*?</health:shacl-shapes>", ""), StandardCharsets.UTF_8);

        var key = key();
        var result = trial.inspect(null, key.file().path(), options(), key.rulesOverride());

        assertEquals("", key.rulesOverride());
        assertEquals("SKIPPED", result.check().status());
        assertEquals("NO_SHAPES", result.check().reason());
        assertTrue(result.findings().isEmpty());
    }

    @Test
    void rulesThatCannotBeReadFromTheEditsAreRefusedNotGuessed() throws Exception {
        Files.writeString(draft, savedText.replace("</owl:Ontology>",
                "<health:shacl-shapes rdf:datatype=\"http://www.w3.org/2001/XMLSchema#string\">other</health:shacl-shapes></owl:Ontology>"),
                StandardCharsets.UTF_8);

        var error = assertThrows(ReportError.class, this::key);

        assertEquals(409, error.httpStatus());
        assertEquals("EDIT_RULES_UNKNOWN", error.code());
    }

    @Test
    void aLatestEditThatIsStillBeingWrittenIsNotReadYet() {
        when(journal.hasPending(PROJECT)).thenReturn(true);

        var error = assertThrows(ReportError.class, this::key);

        assertEquals(409, error.httpStatus());
        assertEquals("EDITS_NOT_READY", error.code());
    }

    @Test
    void withNoUnsavedEditsThereIsNothingToCompareWith() {
        when(storage.hasDraft(PROJECT)).thenReturn(false);

        var error = assertThrows(ReportError.class, this::key);

        assertEquals(409, error.httpStatus());
        assertEquals("NO_UNSAVED_EDITS", error.code());
    }

    @Test
    void withoutTheDesktopPiecesTheScopeIsRefusedBeforeAnythingIsAsked() {
        var error = assertThrows(ReportError.class,
                () -> HealthEditsScope.scoped(null, Scope.SAVED_EDIT_RULES, PROJECT, savedKey, false));

        assertEquals(404, error.httpStatus());
        assertEquals("EDITS_NOT_AVAILABLE", error.code());
        assertEquals(0, savedKeyCalls.get());
    }

    @Test
    void theRulesAreReadAgainOnlyWhenTheEditsChange() throws Exception {
        var first = edits.rules(PROJECT);
        assertSame(first, edits.rules(PROJECT));

        Files.writeString(draft, savedText, StandardCharsets.UTF_8);
        Files.setLastModifiedTime(draft, java.nio.file.attribute.FileTime.fromMillis(System.currentTimeMillis() + 5_000));

        assertNotSame(first, edits.rules(PROJECT));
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
