package self.research.ontology.owlEditor.service;

import self.research.ontology.common.admission.CacheAccount;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

final class ClassTreeCache {

    static final long MAX_BYTES = 120L * 1024 * 1024;
    private static final int HEAP_SHARE = 16;
    private static final int MOST_LARGE_TREES = 3;

    record Scope(String projectId, String owner) {
    }

    private record Entry(String revision, ClassTree tree) {
    }

    private record Wanted(Scope scope, String revision) {
    }

    private final long maxBytes;
    private final long maxTreeBytes;
    private final Map<Scope, Entry> entries = new LinkedHashMap<>(16, 0.75f, true);
    private final Map<Scope, Long> viewedAt = new HashMap<>();
    private final Map<Wanted, CompletableFuture<ClassTree>> loading = new ConcurrentHashMap<>();
    private CacheAccount account = RetainedMemory.detachedAccount("graphClassTrees");
    private long bytes;

    ClassTreeCache(long maxBytes) {
        this(maxBytes, maxBytes);
    }

    ClassTreeCache(long maxBytes, long maxTreeBytes) {
        this.maxBytes = maxBytes;
        this.maxTreeBytes = maxTreeBytes;
    }

    static ClassTreeCache forHeap(long heapBytes) {
        return new ClassTreeCache(Math.clamp(heapBytes / HEAP_SHARE, MAX_BYTES, MOST_LARGE_TREES * MAX_BYTES), MAX_BYTES);
    }

    synchronized void bindAccount(CacheAccount shared) {
        account.remove(bytes);
        account = shared;
        account.add(bytes);
    }

    private static final int REMEMBERED_REFUSALS = 200;
    private final Map<Scope, String> tooLarge = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<Scope, String> eldest) {
            return size() > REMEMBERED_REFUSALS;
        }
    };

    private synchronized void refuseIfTooLarge(Scope scope, String revision) {
        if (revision.equals(tooLarge.get(scope))) {
            throw new TreeTooLargeException();
        }
    }

    private synchronized void rememberTooLarge(Scope scope, String revision) {
        tooLarge.put(scope, revision);
    }

    ClassTree get(Scope scope, String revision, Supplier<ClassTree> load) {
        refuseIfTooLarge(scope, revision);
        ClassTree cached = cached(scope, revision);
        if (cached != null) {
            return cached;
        }
        Wanted wanted = new Wanted(scope, revision);
        CompletableFuture<ClassTree> mine = new CompletableFuture<>();
        CompletableFuture<ClassTree> running = loading.putIfAbsent(wanted, mine);
        if (running != null) {
            try {
                return running.join();
            } catch (CompletionException e) {
                if (e.getCause() instanceof BusyException) {
                    return load.get();
                }
                throw e.getCause() instanceof RuntimeException cause ? cause : e;
            }
        }
        try {
            ClassTree tree = load.get();
            mine.complete(tree);
            return tree;
        } catch (RuntimeException | Error e) {
            if (e instanceof TreeTooLargeException) {
                rememberTooLarge(scope, revision);
            }
            mine.completeExceptionally(e);
            throw e;
        } finally {
            loading.remove(wanted, mine);
        }
    }

    synchronized ClassTree cached(Scope scope, String revision) {
        Entry entry = entries.get(scope);
        return entry != null && entry.revision().equals(revision) ? entry.tree() : null;
    }

    boolean canHold(ClassTree tree) {
        return tree.bytes() <= maxTreeBytes;
    }

    synchronized String heldRevision(Scope scope) {
        Entry entry = entries.get(scope);
        return entry == null ? null : entry.revision();
    }

    synchronized void put(Scope scope, String revision, ClassTree tree) {
        drop(entries.remove(scope));
        if (!canHold(tree)) {
            viewedAt.remove(scope);
            return;
        }
        entries.put(scope, new Entry(revision, tree));
        bytes += tree.bytes();
        account.add(tree.bytes());
        List<Scope> evicted = new ArrayList<>();
        long after = bytes;
        for (Iterator<Map.Entry<Scope, Entry>> eldest = entries.entrySet().iterator(); after > maxBytes && eldest.hasNext(); ) {
            Map.Entry<Scope, Entry> entry = eldest.next();
            after -= entry.getValue().tree().bytes();
            evicted.add(entry.getKey());
        }
        evicted.forEach(old -> drop(entries.remove(old)));
        evicted.forEach(viewedAt::remove);
    }

    private void drop(Entry entry) {
        if (entry != null) {
            bytes -= entry.tree().bytes();
            account.remove(entry.tree().bytes());
        }
    }

    synchronized void viewed(Scope scope) {
        if (entries.containsKey(scope)) {
            viewedAt.put(scope, System.currentTimeMillis());
        }
    }

    synchronized boolean viewedWithin(Scope scope, long millis) {
        Long seen = viewedAt.get(scope);
        return seen != null && System.currentTimeMillis() - seen <= millis;
    }

    synchronized long bytes() {
        return bytes;
    }

    synchronized int size() {
        return entries.size();
    }
}
