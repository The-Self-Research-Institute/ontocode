package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.common.admission.RefusalReason;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ClassTreeCacheTest {

    private static final ClassTreeCache.Scope PUBLIC = new ClassTreeCache.Scope("p", "public");

    private static ClassTree tree(int classes) {
        Map<String, String> labels = new HashMap<>();
        for (int i = 0; i < classes; i++) {
            labels.put("http://x/" + i, "Class " + i);
        }
        return ClassTree.of(labels, Map.of(), Map.of(), Set.of(), classes);
    }

    @Test
    void namesInOtherLanguagesAreCountedAndLeftOutBeforeTheyMakeTheTreeTooLarge() {
        Map<String, String> labels = new HashMap<>();
        Map<String, String> few = new HashMap<>();
        Map<String, String> many = new HashMap<>();
        String long1 = "n".repeat(1_000_000);
        for (int i = 0; i < 80; i++) {
            labels.put("http://x/" + i, "Class " + i);
            few.put("http://x/" + i, "Klasse");
            many.put("http://x/" + i, long1);
        }
        ClassTree plain = ClassTree.of(labels, Map.of(), Map.of(), Set.of(), 80);
        ClassTree translated = ClassTree.of(labels, few, Map.of(), Set.of(), 80);
        ClassTree tooMany = ClassTree.of(labels, many, Map.of(), Set.of(), 80);

        assertTrue(translated.bytes() >= plain.bytes() + 80 * 2 * "Klasse".length());
        assertEquals(80, ClassOutlinePages.find(translated, "1", "klasse", 0).matches());
        assertNull(ClassOutlinePages.find(translated, "1", "klasse", 0).namesLeftOut());
        assertEquals(plain.bytes(), tooMany.bytes());
        assertEquals(0, ClassOutlinePages.find(tooMany, "1", "nnn", 0).matches());
        assertEquals(true, ClassOutlinePages.find(tooMany, "1", "nnn", 0).namesLeftOut());
        assertEquals(80, ClassOutlinePages.find(tooMany, "1", "class", 0).matches());
    }

    @Test
    void anOlderVersionIsNeverServed() {
        ClassTreeCache cache = new ClassTreeCache(1_000_000);
        ClassTree first = tree(3);
        cache.put(PUBLIC, "1", first);

        assertSame(first, cache.get(PUBLIC, "1", () -> tree(9)));
        assertNotSame(first, cache.get(PUBLIC, "2", () -> tree(4)));
    }

    @Test
    void oneUsersDraftIsNeverServedToAnother() {
        ClassTreeCache cache = new ClassTreeCache(1_000_000);
        cache.put(new ClassTreeCache.Scope("p", "draft:alice"), "1", tree(3));

        assertEquals(5, cache.get(new ClassTreeCache.Scope("p", "draft:bob"), "1", () -> tree(5)).size());
        assertEquals(6, cache.get(PUBLIC, "1", () -> tree(6)).size());
    }

    @Test
    void aTooLargeOntologyIsNotReadAgainUntilItChanges() {
        ClassTreeCache cache = new ClassTreeCache(1_000_000);
        AtomicInteger tries = new AtomicInteger();
        for (int i = 0; i < 3; i++) {
            assertThrows(TreeTooLargeException.class, () -> cache.get(PUBLIC, "1", () -> {
                tries.incrementAndGet();
                throw new TreeTooLargeException();
            }));
        }

        assertEquals(1, tries.get());
        assertEquals(2, cache.get(PUBLIC, "2", () -> tree(2)).size());
    }

    @Test
    void memoryStaysUnderTheLimit() {
        ClassTree one = tree(100);
        ClassTreeCache cache = new ClassTreeCache(one.bytes() * 3 + 10);
        for (int i = 0; i < 20; i++) {
            cache.put(new ClassTreeCache.Scope("p" + i, "public"), "1", tree(100));
            assertTrue(cache.bytes() <= one.bytes() * 3 + 10);
        }
        assertEquals(3, cache.size());
        cache.put(new ClassTreeCache.Scope("huge", "public"), "1", tree(1_000));
        assertEquals(3, cache.size());
    }

    @Test
    void severalLargeTreesFitOnABiggerServerButOneTreeNeverGetsMore() {
        long gigabyte = 1024L * 1024 * 1024;
        ClassTree half = mock(ClassTree.class);
        when(half.bytes()).thenReturn(ClassTreeCache.MAX_BYTES * 2 / 3);
        ClassTree over = mock(ClassTree.class);
        when(over.bytes()).thenReturn(ClassTreeCache.MAX_BYTES + 1);

        for (Map.Entry<Long, Integer> expected : Map.of(gigabyte, 1, 2 * gigabyte, 1, 4 * gigabyte, 3, 64 * gigabyte, 4).entrySet()) {
            ClassTreeCache cache = ClassTreeCache.forHeap(expected.getKey());
            for (int i = 0; i < 9; i++) {
                cache.put(new ClassTreeCache.Scope("p" + i, "public"), "1", half);
            }
            assertEquals(expected.getValue(), cache.size(), expected.getKey() + " bytes of heap");
            assertFalse(cache.canHold(over));
        }
    }

    @Test
    void onlyATreeThatIsStillHeldCountsAsWatched() {
        ClassTree one = tree(100);
        ClassTreeCache cache = new ClassTreeCache(one.bytes() + 10);
        cache.viewed(PUBLIC);
        assertFalse(cache.viewedWithin(PUBLIC, 60_000));
        cache.put(PUBLIC, "1", one);
        assertFalse(cache.viewedWithin(PUBLIC, 60_000));
        cache.viewed(PUBLIC);
        cache.put(PUBLIC, "2", tree(100));
        assertTrue(cache.viewedWithin(PUBLIC, 60_000));

        cache.put(new ClassTreeCache.Scope("other", "public"), "1", tree(100));

        assertFalse(cache.viewedWithin(PUBLIC, 60_000));
    }

    @Test
    void aFailedReadIsNotRemembered() {
        ClassTreeCache cache = new ClassTreeCache(1_000_000);
        AtomicInteger tries = new AtomicInteger();
        assertThrows(BusyException.class, () -> cache.get(PUBLIC, "1", () -> {
            tries.incrementAndGet();
            throw new BusyException(RefusalReason.values()[0], "busy", 10);
        }));

        assertEquals(2, cache.get(PUBLIC, "1", () -> tree(2)).size());
        assertEquals(1, tries.get());
    }
}
