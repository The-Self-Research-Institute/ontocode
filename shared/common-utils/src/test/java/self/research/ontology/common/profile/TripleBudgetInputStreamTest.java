package self.research.ontology.common.profile;

import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class TripleBudgetInputStreamTest {

    private static InputStream lines(int count) {
        return new ByteArrayInputStream("<a> <b> <c> .\n".repeat(count).getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void streamsWithinTheBudgetAreReadInFull() throws IOException {
        try (InputStream in = new TripleBudgetInputStream(lines(5), 5)) {
            assertEquals(5 * 14, in.readAllBytes().length);
        }
    }

    @Test
    void oneLineOverTheBudgetStopsTheRead() {
        InputStream in = new TripleBudgetInputStream(lines(6), 5);
        TripleBudgetInputStream.Exceeded e = assertThrows(TripleBudgetInputStream.Exceeded.class, in::readAllBytes);
        assertEquals(5L, e.limit());
    }

    @Test
    void singleByteReadsAreCountedToo() throws IOException {
        InputStream in = new TripleBudgetInputStream(lines(3), 2);
        assertThrows(TripleBudgetInputStream.Exceeded.class, () -> {
            while (in.read() >= 0) {
            }
        });
    }

    @Test
    void aZeroLimitMeansNoBudget() throws IOException {
        try (InputStream in = new TripleBudgetInputStream(lines(100), 0)) {
            assertEquals(100 * 14, in.readAllBytes().length);
        }
    }

    @Test
    void theExceptionIsFoundThroughWrappingCauses() {
        Exception wrapped = new RuntimeException("outer", new IllegalStateException("middle", new TripleBudgetInputStream.Exceeded(7)));
        assertNotNull(TripleBudgetInputStream.Exceeded.in(wrapped));
        assertNull(TripleBudgetInputStream.Exceeded.in(new RuntimeException("other")));
    }
}
