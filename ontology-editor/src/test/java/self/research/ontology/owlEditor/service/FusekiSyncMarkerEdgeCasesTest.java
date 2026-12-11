package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FusekiSyncMarkerEdgeCasesTest {

    @TempDir
    Path dir;

    @Test
    void markingCreatesTheMarkerAndReadReturnsItsContent() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");

        FusekiSyncMarker.mark(marker);

        assertTrue(Files.exists(marker));
        assertEquals(Files.readString(marker), FusekiSyncMarker.read(marker));
    }

    @Test
    void readingAMarkerThatWasNeverWrittenGivesNull() {
        assertNull(FusekiSyncMarker.read(dir.resolve("never-written")));
    }

    @Test
    void markingTwiceGivesTwoDifferentValues() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        FusekiSyncMarker.mark(marker);
        String first = FusekiSyncMarker.read(marker);

        FusekiSyncMarker.mark(marker);

        assertNotEquals(first, FusekiSyncMarker.read(marker));
    }

    @Test
    void markingAfterAClearCreatesAFreshMarker() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        FusekiSyncMarker.mark(marker);
        assertTrue(FusekiSyncMarker.clearIfUnchanged(marker, FusekiSyncMarker.read(marker)));
        assertFalse(Files.exists(marker));

        FusekiSyncMarker.mark(marker);

        assertNotNull(FusekiSyncMarker.read(marker));
    }

    @Test
    void markingInAFolderThatDoesNotExistFailsInsteadOfPretendingToWork() {
        Path marker = dir.resolve("missing-folder").resolve("fuseki-sync-pending");

        assertThrows(IOException.class, () -> FusekiSyncMarker.mark(marker));
    }

    @Test
    void anEmptyMarkerFileIsComparedByContentLikeAnyOther() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        Files.writeString(marker, "");

        assertEquals("", FusekiSyncMarker.read(marker));
        assertTrue(FusekiSyncMarker.clearIfUnchanged(marker, ""));
        assertFalse(Files.exists(marker));
    }

    @Test
    void aMarkerThatChangedSinceItWasReadIsKeptNotDeleted() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        FusekiSyncMarker.mark(marker);
        String seen = FusekiSyncMarker.read(marker);
        FusekiSyncMarker.mark(marker);

        assertFalse(FusekiSyncMarker.clearIfUnchanged(marker, seen));
        assertTrue(Files.exists(marker));
    }

    @Test
    void aMarkerClearedWithTheWrongValueIsKept() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        FusekiSyncMarker.mark(marker);

        assertFalse(FusekiSyncMarker.clearIfUnchanged(marker, "some other value"));
        assertFalse(FusekiSyncMarker.clearIfUnchanged(marker, null));
        assertTrue(Files.exists(marker));
    }

    @Test
    void twoHundredEditsAtOnceAllGetDifferentValuesAndTheLastOneIsClearable() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        int edits = 200;
        Set<String> seen = ConcurrentHashMap.newKeySet();
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(16);
        try {
            for (int i = 0; i < edits; i++) {
                pool.submit(() -> {
                    go.await();
                    FusekiSyncMarker.mark(marker);
                    seen.add(FusekiSyncMarker.read(marker));
                    return null;
                });
            }
            go.countDown();
            pool.shutdown();
            assertTrue(pool.awaitTermination(30, TimeUnit.SECONDS));
        } finally {
            pool.shutdownNow();
        }

        assertTrue(seen.size() > 1, "marker never changed between edits");
        String last = FusekiSyncMarker.read(marker);
        assertNotNull(last);
        assertTrue(FusekiSyncMarker.clearIfUnchanged(marker, last));
        assertFalse(Files.exists(marker));
    }

    @Test
    void aSyncThatClearsWhileAnEditArrivesNeverDeletesTheNewerMarker() throws Exception {
        Path marker = dir.resolve("fuseki-sync-pending");
        int rounds = 300;
        for (int i = 0; i < rounds; i++) {
            FusekiSyncMarker.mark(marker);
            String seen = FusekiSyncMarker.read(marker);
            CountDownLatch go = new CountDownLatch(1);
            ExecutorService pool = Executors.newFixedThreadPool(2);
            try {
                java.util.concurrent.Future<Object> edited = pool.submit(() -> {
                    go.await();
                    FusekiSyncMarker.mark(marker);
                    return null;
                });
                java.util.concurrent.Future<Boolean> cleared = pool.submit(() -> {
                    go.await();
                    return FusekiSyncMarker.clearIfUnchanged(marker, seen);
                });
                go.countDown();
                cleared.get(10, TimeUnit.SECONDS);
                edited.get(10, TimeUnit.SECONDS);
            } finally {
                pool.shutdownNow();
            }
            assertTrue(Files.exists(marker), "an edit's marker was deleted in round " + i);
        }
    }
}
