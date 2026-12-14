package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;
import self.research.ontology.owlEditor.service.HealthReportService.Scope;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class DesktopEditsSnapshotTest {
    private static final String PROJECT = "p1";
    private final StorageManager storage = mock(StorageManager.class);
    private final DesktopEditJournal journal = mock(DesktopEditJournal.class);
    private final DesktopDraftSaver saver = mock(DesktopDraftSaver.class);
    private final DesktopEditsSnapshot edits = new DesktopEditsSnapshot(storage, journal, saver);
    @TempDir
    Path dir;
    private Path draft;

    @BeforeEach
    void draftOnDisk() throws IOException {
        draft = dir.resolve("ontology.draft.owl");
        Files.writeString(draft, "<rdf:RDF>first edit</rdf:RDF>", StandardCharsets.UTF_8);
        when(storage.draftOntologyPath(PROJECT)).thenReturn(draft);
        when(storage.hasDraft(PROJECT)).thenReturn(true);
        when(journal.hasPending(PROJECT)).thenReturn(false);
        when(journal.lastSeq(PROJECT)).thenReturn(4L);
        when(saver.failure(PROJECT)).thenReturn(Optional.empty());
    }

    @Test
    void noDraftAndNothingPendingMeansNoUnsavedEdits() {
        when(storage.hasDraft(PROJECT)).thenReturn(false);

        assertFalse(edits.unsavedEdits(PROJECT));
        var error = assertThrows(ReportError.class, () -> edits.key(PROJECT, false));
        assertEquals("NO_UNSAVED_EDITS", error.code());
        assertEquals(409, error.httpStatus());
    }

    @Test
    void aPendingEditCountsAsUnsavedEvenBeforeTheDraftFileExists() {
        when(storage.hasDraft(PROJECT)).thenReturn(false);
        when(journal.hasPending(PROJECT)).thenReturn(true);

        assertTrue(edits.unsavedEdits(PROJECT));
        assertEquals("EDITS_NOT_READY", assertThrows(ReportError.class, () -> edits.key(PROJECT, false)).code());
    }

    @Test
    void theKeyNamesTheEditsScopeAndTheDraftFile() {
        var key = edits.key(PROJECT, false);

        assertEquals(Scope.EDITS, key.scope());
        assertEquals(draft, key.file().path());
        assertNull(key.graphUser());
        assertNull(key.prId());
    }

    @Test
    void theRevisionChangesWhenTheDraftChangesAndStaysWhenItDoesNot() throws IOException {
        var before = edits.key(PROJECT, false).revision();
        assertEquals(before, edits.key(PROJECT, false).revision());

        Files.writeString(draft, "<rdf:RDF>second edit, longer</rdf:RDF>", StandardCharsets.UTF_8);

        assertNotEquals(before, edits.key(PROJECT, false).revision());
    }

    @Test
    void theRevisionChangesWhenOnlyTheJournalMovesOn() {
        var before = edits.key(PROJECT, false).revision();
        when(journal.lastSeq(PROJECT)).thenReturn(5L);

        assertNotEquals(before, edits.key(PROJECT, false).revision());
    }

    @Test
    void aFailedAutosaveMakesTheSnapshotNotReadyAndNothingIsCopied() {
        when(saver.failure(PROJECT)).thenReturn(Optional.of("disk full"));

        var error = assertThrows(ReportError.class, () -> edits.key(PROJECT, false));

        assertEquals("EDITS_NOT_READY", error.code());
        assertEquals(409, error.httpStatus());
        assertNotNull(error.retryAfterSeconds());
    }

    @Test
    void aPendingJournalIsNotReadyWhenOnlyLookingButIsFlushedWhenStarting() {
        when(journal.hasPending(PROJECT)).thenReturn(true);

        assertEquals("EDITS_NOT_READY", assertThrows(ReportError.class, () -> edits.key(PROJECT, false)).code());
        verify(saver, never()).save(anyString());

        when(journal.hasPending(PROJECT)).thenReturn(true, false);
        var key = edits.key(PROJECT, true);

        verify(saver).save(PROJECT);
        assertEquals(draft, key.file().path());
    }

    @Test
    void theCopyHasTheSameContentButIsAnotherFileThatCloseRemoves() throws IOException {
        var key = edits.key(PROJECT, false);
        Path copied;
        try (var copy = edits.copy(PROJECT, key.file())) {
            copied = copy.file().path();
            assertNotEquals(draft, copied);
            assertEquals(Files.readString(draft), Files.readString(copied));
            assertEquals(key.file().revision(), copy.file().revision());
            assertTrue(copied.getFileName().toString().startsWith(DesktopEditsSnapshot.PREFIX));
        }
        assertFalse(Files.exists(copied));
        assertTrue(Files.exists(draft));
    }

    @Test
    void copyingNeverChangesTheDraftAndSavedFilesOrAsksTheEditorToDoAnything() throws Exception {
        Path saved = dir.resolve("ontology.current.owl");
        Files.writeString(saved, "<rdf:RDF>saved file</rdf:RDF>", StandardCharsets.UTF_8);
        String savedBefore = hash(saved);
        String draftBefore = hash(draft);
        var key = edits.key(PROJECT, false);

        try (var copy = edits.copy(PROJECT, key.file())) {
            assertTrue(Files.exists(copy.file().path()));
        }

        assertEquals(savedBefore, hash(saved));
        assertEquals(draftBefore, hash(draft));
        verify(saver, never()).save(anyString());
        verifyNoMoreInteractions(ignoreStubs(storage));
    }

    @Test
    void anEditBetweenTheKeyAndTheCopyIsRefusedAndLeavesNoCopyBehind() throws IOException {
        var key = edits.key(PROJECT, false);
        Files.writeString(draft, "<rdf:RDF>the user edited again, a lot longer than before</rdf:RDF>", StandardCharsets.UTF_8);

        var unavailable = assertThrows(DesktopEditsSnapshot.Unavailable.class, () -> edits.copy(PROJECT, key.file()));

        assertEquals("EDITS_CHANGED", unavailable.reason());
        assertEquals(0, leftoverCopies());
    }

    @Test
    void anAutosaveStartingBetweenTheKeyAndTheCopyIsRefused() {
        var key = edits.key(PROJECT, false);
        when(journal.hasPending(PROJECT)).thenReturn(true);

        var unavailable = assertThrows(DesktopEditsSnapshot.Unavailable.class, () -> edits.copy(PROJECT, key.file()));

        assertEquals("EDITS_CHANGED", unavailable.reason());
        assertEquals(0, leftoverCopies());
    }

    @Test
    void aMissingDraftFileAtCopyTimeIsUnavailableNotACrash() throws IOException {
        var key = edits.key(PROJECT, false);
        Files.delete(draft);

        assertThrows(DesktopEditsSnapshot.Unavailable.class, () -> edits.copy(PROJECT, key.file()));
        assertEquals(0, leftoverCopies());
    }

    @Test
    void startupRemovesOnlyOldLeftoverCopies() throws IOException {
        Path tmp = Path.of(System.getProperty("java.io.tmpdir"));
        Path old = Files.createTempFile(DesktopEditsSnapshot.PREFIX, ".owl");
        Path fresh = Files.createTempFile(DesktopEditsSnapshot.PREFIX, ".owl");
        Path other = Files.createTempFile("not-ours-", ".owl");
        try {
            Files.setLastModifiedTime(old, java.nio.file.attribute.FileTime.from(java.time.Instant.now().minus(java.time.Duration.ofHours(7))));

            edits.removeLeftovers();

            assertFalse(Files.exists(old));
            assertTrue(Files.exists(fresh));
            assertTrue(Files.exists(other));
            assertTrue(Files.isDirectory(tmp));
        } finally {
            Files.deleteIfExists(old);
            Files.deleteIfExists(fresh);
            Files.deleteIfExists(other);
        }
    }

    @Test
    void outsideTheDesktopAppTheEditsScopeIsNotAvailable() {
        var error = assertThrows(ReportError.class, () -> HealthEditsScope.key(null, PROJECT, false));

        assertEquals(404, error.httpStatus());
        assertEquals("EDITS_NOT_AVAILABLE", error.code());
        assertEquals(new HealthEditsScope.WorkingCopy(false, null), HealthEditsScope.workingCopy(null, PROJECT));
    }

    @Test
    void theWorkingCopyReportsUnsavedEditsAndTheirRevisionOnlyWhenReady() {
        var ready = HealthEditsScope.workingCopy(edits, PROJECT);
        assertTrue(ready.unsavedEdits());
        assertEquals(edits.key(PROJECT, false).revision(), ready.editsRevision());

        when(journal.hasPending(PROJECT)).thenReturn(true);
        assertEquals(new HealthEditsScope.WorkingCopy(true, null), HealthEditsScope.workingCopy(edits, PROJECT));

        when(journal.hasPending(PROJECT)).thenReturn(false);
        when(storage.hasDraft(PROJECT)).thenReturn(false);
        assertEquals(new HealthEditsScope.WorkingCopy(false, null), HealthEditsScope.workingCopy(edits, PROJECT));
    }

    private static String hash(Path file) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(file)));
    }

    private static long leftoverCopies() {
        try (var files = Files.list(Path.of(System.getProperty("java.io.tmpdir")))) {
            return files.filter(f -> f.getFileName().toString().startsWith(DesktopEditsSnapshot.PREFIX))
                    .filter(f -> {
                        try {
                            return Files.getLastModifiedTime(f).toInstant()
                                    .isAfter(java.time.Instant.now().minus(java.time.Duration.ofMinutes(5)));
                        } catch (IOException e) {
                            return false;
                        }
                    }).count();
        } catch (IOException e) {
            return -1;
        }
    }
}
