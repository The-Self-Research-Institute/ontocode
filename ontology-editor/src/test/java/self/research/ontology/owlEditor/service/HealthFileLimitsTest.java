package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HealthFileLimitsTest {

    private static final long MB = 1024L * 1024;
    private static final long GB = 1024 * MB;

    @Test
    void aSmallHeapKeepsTheOriginalFloor() {
        for (long heap : new long[]{0, -5, 64 * MB}) {
            HealthFileLimits limits = HealthFileLimits.forHeap(heap);
            assertEquals(4 * MB, limits.maxBytes(), "bytes at " + heap);
            assertEquals(50_000, limits.maxStatements(), "statements at " + heap);
        }
        HealthFileLimits small = HealthFileLimits.forHeap(128 * MB);
        assertEquals(4 * MB, small.maxBytes());
        assertTrue(small.maxStatements() >= 50_000);
    }

    @Test
    void theLimitsFollowTheTenTimesRuleOnAQuarterOfTheHeap() {
        HealthFileLimits one = HealthFileLimits.forHeap(GB);
        assertEquals(GB / 100 * 25 / 10, one.maxBytes());
        assertEquals(GB / 100 * 25 / 600, one.maxStatements());
        assertTrue(one.maxBytes() * 10L <= GB / 4 + 10, "ten times the file stays inside a quarter of the heap");
        assertTrue(one.maxStatements() * 600L <= GB / 4 + 600, "the all-in cost per statement stays inside a quarter of the heap");
    }

    @Test
    void aTenMegabyteFileIsAllowedFromAboutHalfAGigabyteOfHeap() {
        assertTrue(HealthFileLimits.forHeap(GB / 2).maxBytes() > 10 * MB);
        assertTrue(HealthFileLimits.forHeap(GB / 4).maxBytes() < 10 * MB);
    }

    @Test
    void aSixteenGigabyteMachineAllowsAboutOneHundredTenMegabytes() {
        HealthFileLimits limits = HealthFileLimits.forHeap(4416 * MB);
        assertTrue(limits.maxBytes() > 105 * MB && limits.maxBytes() < 115 * MB, String.valueOf(limits.maxBytes()));
        assertTrue(limits.maxStatements() > 1_800_000 && limits.maxStatements() < 2_000_000, String.valueOf(limits.maxStatements()));
    }

    @Test
    void aTwoGigabyteHeapAllowsAboutFiftyFiveMegabytes() {
        HealthFileLimits limits = HealthFileLimits.forHeap(2 * GB);
        assertTrue(limits.maxBytes() > 50 * MB && limits.maxBytes() < 55 * MB, String.valueOf(limits.maxBytes()));
    }

    @Test
    void hugeOrUnlimitedHeapsAreCappedByTheTimeBudgetNotTheMemory() {
        for (long heap : new long[]{64 * GB, 1024 * GB, Long.MAX_VALUE}) {
            HealthFileLimits limits = HealthFileLimits.forHeap(heap);
            assertEquals(128 * MB, limits.maxBytes());
            assertEquals(2_500_000, limits.maxStatements());
        }
    }

    @Test
    void theShareOfTheHeapCanBeTunedWithinSafeBounds() {
        long heap = 2 * GB;
        assertTrue(HealthFileLimits.forHeap(heap, 10).maxBytes() < HealthFileLimits.forHeap(heap, 25).maxBytes());
        assertTrue(HealthFileLimits.forHeap(heap, 40).maxBytes() > HealthFileLimits.forHeap(heap, 25).maxBytes());
        assertEquals(HealthFileLimits.forHeap(heap, 5), HealthFileLimits.forHeap(heap, 1));
        assertEquals(HealthFileLimits.forHeap(heap, 50), HealthFileLimits.forHeap(heap, 95));
    }

    @Test
    void theSettingIsReadSafely() {
        assertEquals(25, HealthFileLimits.parsePercent(null));
        assertEquals(25, HealthFileLimits.parsePercent("  "));
        assertEquals(25, HealthFileLimits.parsePercent("lots"));
        assertEquals(30, HealthFileLimits.parsePercent(" 30 "));
        assertEquals(5, HealthFileLimits.parsePercent("0"));
        assertEquals(50, HealthFileLimits.parsePercent("999"));
    }

    @Test
    void theCurrentLimitsFollowTheRunningHeap() {
        assertEquals(HealthFileLimits.forHeap(Runtime.getRuntime().maxMemory(),
                HealthFileLimits.parsePercent(System.getenv(HealthFileLimits.HEAP_PERCENT_ENV))), HealthFileLimits.current());
    }
}
