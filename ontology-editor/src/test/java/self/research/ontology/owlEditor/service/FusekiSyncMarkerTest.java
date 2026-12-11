package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FusekiSyncMarkerTest {

    @TempDir
    Path dir;

    @Test
    void aSyncThatSawNoNewEditClearsTheMarker() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        FusekiSyncMarker.mark(marker);
        String seen = FusekiSyncMarker.read(marker);

        assertTrue(FusekiSyncMarker.clearIfUnchanged(marker, seen));

        assertFalse(Files.exists(marker));
    }

    @Test
    void anEditMadeWhileTheSyncRanKeepsTheMarkerSoItIsSyncedNext() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        FusekiSyncMarker.mark(marker);
        String seen = FusekiSyncMarker.read(marker);
        FusekiSyncMarker.mark(marker);

        assertFalse(FusekiSyncMarker.clearIfUnchanged(marker, seen));

        assertTrue(Files.exists(marker));
    }

    @Test
    void twoEditsInTheSameInstantStillLookDifferent() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        FusekiSyncMarker.mark(marker);
        String first = FusekiSyncMarker.read(marker);
        FusekiSyncMarker.mark(marker);

        assertNotEquals(first, FusekiSyncMarker.read(marker));
    }

    @Test
    void aMarkerThatIsAlreadyGoneCountsAsCleared() {
        Path marker = dir.resolve("fuseki-sync-pending");

        assertNull(FusekiSyncMarker.read(marker));
        assertTrue(FusekiSyncMarker.clearIfUnchanged(marker, null));
    }

    @Test
    void anEditThatArrivesWhenTheSyncSawNoMarkerIsNotLost() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        String seen = FusekiSyncMarker.read(marker);
        FusekiSyncMarker.mark(marker);

        assertFalse(FusekiSyncMarker.clearIfUnchanged(marker, seen));
        assertEquals(1, Files.readAllLines(marker).size());
    }

    @Test
    void aMarkerWrittenByAnOlderVersionIsStillComparedByContent() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        Files.writeString(marker, "2026-12-01T10:00:00Z");
        String seen = FusekiSyncMarker.read(marker);

        assertTrue(FusekiSyncMarker.clearIfUnchanged(marker, seen));
    }
}
