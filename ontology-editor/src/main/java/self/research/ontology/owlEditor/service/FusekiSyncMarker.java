package self.research.ontology.owlEditor.service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicLong;

final class FusekiSyncMarker {

    private static final AtomicLong SEQUENCE = new AtomicLong();
    private static final Object LOCK = new Object();

    private FusekiSyncMarker() {
    }

    static void mark(Path marker) throws IOException {
        synchronized (LOCK) {
            Files.writeString(marker, Instant.now() + " #" + SEQUENCE.incrementAndGet());
        }
    }

    static String read(Path marker) {
        synchronized (LOCK) {
            return current(marker);
        }
    }

    static boolean clearIfUnchanged(Path marker, String seen) {
        synchronized (LOCK) {
            String now = current(marker);
            if (now == null) {
                return true;
            }
            if (!now.equals(seen)) {
                return false;
            }
            try {
                Files.deleteIfExists(marker);
                return true;
            } catch (IOException e) {
                return false;
            }
        }
    }

    private static String current(Path marker) {
        try {
            return Files.exists(marker) ? Files.readString(marker) : null;
        } catch (IOException e) {
            return null;
        }
    }
}
