package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SavedOntologyFilesEdgeCasesTest {

    @TempDir
    Path dir;

    private void both() throws Exception {
        Files.writeString(dir.resolve("ontology.dirty"), "x");
        Files.writeString(dir.resolve("fuseki-sync-pending"), "x");
    }

    private Path file(String name, String content, long modified) throws Exception {
        Path path = dir.resolve(name);
        Files.writeString(path, content);
        Files.setLastModifiedTime(path, java.nio.file.attribute.FileTime.fromMillis(modified));
        return path;
    }

    @Test
    void withNoMarkersThereIsNothingToKeep() throws Exception {
        file("ontology.current.owl", "data", 1000);

        assertEquals(Optional.empty(), SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir));
    }

    @Test
    void onlyTheDirtyMarkerMeansTheTripleStoreIsAheadSoNothingIsKept() throws Exception {
        Files.writeString(dir.resolve("ontology.dirty"), "x");
        file("ontology.current.owl", "data", 1000);

        assertEquals(Optional.empty(), SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir));
    }

    @Test
    void onlyThePendingMarkerWithoutDirtyKeepsNothing() throws Exception {
        Files.writeString(dir.resolve("fuseki-sync-pending"), "x");
        file("ontology.current.owl", "data", 1000);

        assertEquals(Optional.empty(), SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir));
    }

    @Test
    void bothMarkersButNoSavedFileKeepsNothing() throws Exception {
        both();

        assertEquals(Optional.empty(), SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir));
    }

    @Test
    void aFolderThatDoesNotExistKeepsNothing() {
        assertEquals(Optional.empty(), SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir.resolve("gone")));
    }

    @Test
    void oneSavedFileIsReturned() throws Exception {
        both();
        Path only = file("ontology.current.owl", "data", 1000);

        assertEquals(Optional.of(only), SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir));
    }

    @Test
    void theNewestOfSeveralSavedFilesWins() throws Exception {
        both();
        file("ontology.original.ofn", "old", 1000);
        file("ontology.current.ttl", "mid", 2000);
        Path newest = file("ontology.current.owl", "new", 3000);
        file("ontology.original.nt", "older", 500);

        assertEquals(Optional.of(newest), SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir));
    }

    @Test
    void filesWithTheSameTimeStillGiveOneOfThem() throws Exception {
        both();
        file("ontology.current.owl", "a", 5000);
        file("ontology.current.ttl", "b", 5000);

        assertTrue(SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir).isPresent());
    }

    @Test
    void anUnrelatedNewerFileIsIgnored() throws Exception {
        both();
        Path saved = file("ontology.current.owl", "data", 1000);
        file("notes.txt", "newer but not an ontology", 9000);

        assertEquals(Optional.of(saved), SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir));
    }

    @Test
    void aFolderWithASavedFilesNameIsNeverReturnedAsTheFile() throws Exception {
        both();
        Path saved = file("ontology.original.owl", "data", 1000);
        Path folder = dir.resolve("ontology.current.owl");
        Files.createDirectory(folder);
        Files.setLastModifiedTime(folder, java.nio.file.attribute.FileTime.fromMillis(9000));

        assertEquals(Optional.of(saved), SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir));
    }

    @Test
    void anEmptySavedFileLeftByAnInterruptedWriteDoesNotBeatTheLastGoodOne() throws Exception {
        both();
        Path good = file("ontology.original.owl", "real data", 1000);
        file("ontology.current.owl", "", 9000);

        assertEquals(Optional.of(good), SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir));
    }

    @Test
    void ifEveryCandidateIsEmptyNothingIsKept() throws Exception {
        both();
        file("ontology.current.owl", "", 9000);

        assertEquals(Optional.empty(), SavedOntologyFiles.newestWhileTripleStoreIsBehind(dir));
    }
}
