package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.Value;

final class HealthDedupe {
    private static final long BASIS = 0xcbf29ce484222325L;
    private static final long PRIME = 0x100000001b3L;
    private static final int START_SIZE = 1024;

    private final int capacity;
    private long[] table = new long[START_SIZE];
    private int size;
    private boolean overflow;
    private Resource subject;
    private String predicate;
    private Value value;
    private int state;

    HealthDedupe(int capacity) {
        this.capacity = capacity;
    }

    void next(Resource nextSubject, String nextPredicate, Value nextValue) {
        subject = nextSubject;
        predicate = nextPredicate;
        value = nextValue;
        state = 0;
    }

    boolean first() {
        if (state == 0) state = remember() ? 1 : 2;
        return state == 1;
    }

    boolean overflowed() {
        return overflow;
    }

    String caveat() {
        return overflow ? " Duplicate statements were no longer filtered after " + capacity + ", so this number may be slightly high."
                : "";
    }

    private static long mix(long hash, String text) {
        for (int i = 0; i < text.length(); i++) hash = (hash ^ text.charAt(i)) * PRIME;
        return (hash ^ 0x1f) * PRIME;
    }

    private long fingerprint() {
        long hash = mix(BASIS, subject.isBNode() ? "_:" + subject.stringValue() : subject.stringValue());
        hash = mix(hash, predicate);
        hash = mix(hash, value.isBNode() ? "_:" + value.stringValue() : value.stringValue());
        if (value instanceof Literal literal) {
            hash = mix(hash, literal.getDatatype().stringValue());
            hash = mix(hash, literal.getLanguage().orElse(""));
        }
        return hash == 0 ? 1 : hash;
    }

    private boolean remember() {
        if (overflow) return true;
        long hash = fingerprint();
        int mask = table.length - 1;
        int slot = (int) (hash ^ (hash >>> 32)) & mask;
        while (table[slot] != 0) {
            if (table[slot] == hash) return false;
            slot = (slot + 1) & mask;
        }
        table[slot] = hash;
        size++;
        if (size > capacity) overflow = true;
        else if (size * 2 > table.length) grow();
        return true;
    }

    private void grow() {
        long[] old = table;
        table = new long[old.length * 2];
        int mask = table.length - 1;
        for (long hash : old) {
            if (hash == 0) continue;
            int slot = (int) (hash ^ (hash >>> 32)) & mask;
            while (table[slot] != 0) slot = (slot + 1) & mask;
            table[slot] = hash;
        }
    }
}
