package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.common.admission.RefusalReason;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ClassTreeCacheTest {

    private static final ClassTreeCache.Scope PUBLIC = new ClassTreeCache.Scope("p", "public");

    private static ClassTree tree(int classes) {
        Map<String, String> labels = new HashMap<>();
        for (int i = 0; i < classes; i++) {
            labels.put("http://x/" + i, "Class " + i);
        }
        return ClassTree.of(labels, Map.of(), Set.of(), classes);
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
