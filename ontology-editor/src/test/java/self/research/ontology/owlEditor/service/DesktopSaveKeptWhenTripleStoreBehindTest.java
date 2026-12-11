package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DesktopSaveKeptWhenTripleStoreBehindTest {

    @TempDir
    Path dir;

    private StorageManager storage;
    private DesktopOntologyLoader loader;

    @BeforeEach
    void setUp() {
        storage = mock(StorageManager.class);
        loader = new DesktopOntologyLoader();
        ReflectionTestUtils.setField(loader, "storageManager", storage);
        ReflectionTestUtils.setField(loader, "owlApiFirst", true);
        when(storage.projectDir("p")).thenReturn(dir);
        when(storage.draftOntologyPath("p")).thenReturn(dir.resolve("draft").resolve("ontology.draft.owl"));
    }

    private Path write(String name, String text, long secondsAgo) throws Exception {
        Path file = dir.resolve(name);
        Files.writeString(file, text);
        Files.setLastModifiedTime(file, FileTime.from(Instant.now().minusSeconds(secondsAgo)));
        return file;
    }

    @Test
    void aSaveMadeWhileTheTripleStoreIsBehindIsReloadedNotReplacedByAnExport() throws Exception {
        write("ontology.original.owl", "imported file", 600);
        Path saved = write("ontology.current.owl", "saved file with the newest edit", 5);
        write("ontology.dirty", "1", 4);
        write("fuseki-sync-pending", "1", 4);

        assertEquals(saved, loader.findFastestParseSource("p").orElseThrow());

        verify(storage, never()).exportOntology("p", "rdfxml");
        assertTrue(Files.exists(saved));
        assertEquals("saved file with the newest edit", Files.readString(saved));
    }

    @Test
    void anOlderSavedCopyInAnotherFormatDoesNotBeatTheNewestSave() throws Exception {
        write("ontology.current.ttl", "older saved copy", 900);
        Path saved = write("ontology.current.owl", "newest save", 5);
        write("ontology.dirty", "1", 4);
        write("fuseki-sync-pending", "1", 4);

        assertEquals(saved, loader.findFastestParseSource("p").orElseThrow());
    }

    @Test
    void aTripleStoreThatHasCaughtUpIsStillTheSourceAfterRawWrites() throws Exception {
        write("ontology.current.owl", "stale on disk", 900);
        write("ontology.dirty", "1", 4);
        Path exported = write("exported.owl", "fresh export", 1);
        when(storage.exportOntology("p", "rdfxml")).thenReturn(exported);

        assertEquals(exported, loader.findFastestParseSource("p").orElseThrow());

        assertFalse(Files.exists(dir.resolve("ontology.dirty")));
        assertFalse(Files.exists(dir.resolve("ontology.current.owl")));
    }

    @Test
    void anUnsavedDraftStillWinsOverEverything() throws Exception {
        Files.createDirectories(dir.resolve("draft"));
        Path draft = write("draft/ontology.draft.owl", "unsaved edits", 1);
        write("ontology.current.owl", "saved", 100);
        write("ontology.dirty", "1", 4);
        write("fuseki-sync-pending", "1", 4);

        assertEquals(draft, loader.findFastestParseSource("p").orElseThrow());
    }
}
