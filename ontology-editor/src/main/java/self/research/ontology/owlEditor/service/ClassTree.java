package self.research.ontology.owlEditor.service;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.BitSet;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public final class ClassTree {

    static final String THING = "http://www.w3.org/2002/07/owl#Thing";
    private static final long BYTES_PER_CLASS = 160;
    private static final long OUTLINE_BYTES_PER_CLASS = 16;
    private static final long BYTES_PER_TEXT = 56;

    public record Branch(String parent, int shown, int total) {
    }

    public record Start(List<String> classes, List<Branch> branches) {
    }

    private final String[] iris;
    private final String[] labels;
    private final Map<Integer, String> otherNames;
    private final BitSet deprecated;
    private final int[][] children;
    private final int[][] parents;
    private final int[] roots;
    private final Map<String, Integer> positions;
    private final long total;
    private final long bytes;
    private final boolean allNames;
    private volatile ClassOutline outline;

    private ClassTree(String[] iris, String[] labels, Map<Integer, String> otherNames, BitSet deprecated, int[][] children,
                      int[][] parents, int[] roots, Map<String, Integer> positions, long total, boolean allNames) {
        this.iris = iris;
        this.labels = labels;
        this.deprecated = deprecated;
        this.children = children;
        this.parents = parents;
        this.roots = roots;
        this.positions = positions;
        this.total = total;
        long size = 0;
        for (int i = 0; i < iris.length; i++) {
            size += BYTES_PER_CLASS + iris[i].length() + 2L * labels[i].length() + 4L * (children[i].length + parents[i].length)
                    + OUTLINE_BYTES_PER_CLASS + (long) ClassOutline.BYTES_PER_ROW * Math.max(1, parents[i].length);
        }
        long names = 0;
        for (String others : otherNames.values()) {
            names += 2 * BYTES_PER_TEXT + 2L * others.length();
        }
        boolean room = size + names <= ClassTreeCache.MAX_BYTES;
        this.otherNames = room ? otherNames : Map.of();
        this.bytes = room ? size + names : size;
        this.allNames = allNames && room;
    }

    static ClassTree of(Map<String, String> labelByIri, Map<String, String> otherNamesByIri,
                        Map<String, ? extends Collection<String>> parentsByIri, Set<String> deprecatedIris, long total) {
        return of(labelByIri, otherNamesByIri, parentsByIri, deprecatedIris, total, true);
    }

    static ClassTree of(Map<String, String> labelByIri, Map<String, String> otherNamesByIri,
                        Map<String, ? extends Collection<String>> parentsByIri, Set<String> deprecatedIris, long total, boolean allNames) {
        Map<String, String> shown = new HashMap<>(labelByIri.size() * 2);
        labelByIri.forEach((iri, label) -> shown.put(iri, label == null || label.isBlank() ? SparqlRows.localName(iri) : label));
        String[] iris = shown.keySet().stream()
                .sorted(Comparator.comparing((String iri) -> shown.get(iri).toLowerCase(Locale.ROOT)).thenComparing(Comparator.naturalOrder()))
                .toArray(String[]::new);
        String[] labels = new String[iris.length];
        Map<String, Integer> positions = new HashMap<>(iris.length * 2);
        Map<Integer, String> otherNames = new HashMap<>();
        BitSet deprecated = new BitSet(iris.length);
        for (int i = 0; i < iris.length; i++) {
            labels[i] = shown.get(iris[i]);
            positions.put(iris[i], i);
            deprecated.set(i, deprecatedIris.contains(iris[i]));
            if (otherNamesByIri.containsKey(iris[i])) {
                otherNames.put(i, NameSearch.inSmallLetters(otherNamesByIri.get(iris[i])));
            }
        }
        int[][] parents = new int[iris.length][];
        int[] counts = new int[iris.length];
        for (int i = 0; i < iris.length; i++) {
            int self = i;
            Collection<String> named = parentsByIri.get(iris[i]);
            parents[i] = named == null ? new int[0] : named.stream().map(positions::get)
                    .filter(at -> at != null && at != self).mapToInt(Integer::intValue).distinct().sorted().toArray();
            for (int parent : parents[i]) {
                counts[parent]++;
            }
        }
        int[][] children = new int[iris.length][];
        for (int i = 0; i < iris.length; i++) {
            children[i] = new int[counts[i]];
        }
        int[] filled = new int[iris.length];
        for (int i = 0; i < iris.length; i++) {
            for (int parent : parents[i]) {
                children[parent][filled[parent]++] = i;
            }
        }
        return new ClassTree(iris, labels, otherNames, deprecated, children, parents, roots(parents, children, deprecated),
                positions, Math.max(total, iris.length), allNames);
    }

    private static int[] roots(int[][] parents, int[][] children, BitSet deprecated) {
        List<Integer> roots = new ArrayList<>();
        BitSet reached = new BitSet(parents.length);
        for (int i = 0; i < parents.length; i++) {
            if (parents[i].length == 0) {
                roots.add(i);
                reach(i, children, reached);
            }
        }
        List<Integer> insideLoops = new ArrayList<>();
        BitSet covered = (BitSet) reached.clone();
        for (int i = covered.nextClearBit(0); i < parents.length; i = covered.nextClearBit(i)) {
            insideLoops.add(i);
            reach(i, children, covered);
        }
        for (int i = insideLoops.size() - 1; i >= 0; i--) {
            int candidate = insideLoops.get(i);
            if (!reached.get(candidate)) {
                roots.add(candidate);
                reach(candidate, children, reached);
            }
        }
        roots.sort(Comparator.comparing((Integer i) -> deprecated.get(i)).thenComparing(i -> children[i].length == 0)
                .thenComparing(Comparator.naturalOrder()));
        return roots.stream().mapToInt(Integer::intValue).toArray();
    }

    BitSet everythingBelow(int position) {
        BitSet below = new BitSet(iris.length);
        reach(position, children, below);
        below.clear(position);
        return below;
    }

    private static void reach(int from, int[][] children, BitSet reached) {
        int[] stack = new int[64];
        int size = 0;
        reached.set(from);
        stack[size++] = from;
        while (size > 0) {
            for (int child : children[stack[--size]]) {
                if (!reached.get(child)) {
                    reached.set(child);
                    if (size == stack.length) {
                        stack = Arrays.copyOf(stack, size * 2);
                    }
                    stack[size++] = child;
                }
            }
        }
    }

    public long total() {
        return total;
    }

    public int size() {
        return iris.length;
    }

    long bytes() {
        return bytes;
    }

    int retired() {
        return deprecated.cardinality();
    }

    int liveRoots() {
        int live = 0;
        while (live < roots.length && !deprecated.get(roots[live])) {
            live++;
        }
        return live;
    }

    boolean hasAllNames() {
        return allNames;
    }

    ClassOutline outline() {
        ClassOutline built = outline;
        if (built != null) {
            return built;
        }
        synchronized (this) {
            if (outline == null) {
                outline = ClassOutline.of(roots, children, parents, labels, deprecated);
            }
            return outline;
        }
    }

    String iriAt(int position) {
        return iris[position];
    }

    String labelAt(int position) {
        return labels[position];
    }

    int positionOf(String iri) {
        return positions.getOrDefault(iri, -1);
    }

    int rank(int position, NameSearch search) {
        return search.rank(labels[position], iris[position], otherNames.get(position), deprecated.get(position));
    }

    String otherNameFitting(int position, NameSearch search) {
        return search.fitting(otherNames.get(position));
    }

    public boolean contains(String iri) {
        return positions.containsKey(iri);
    }

    public String label(String iri) {
        Integer at = positions.get(iri);
        return at == null ? null : labels[at];
    }

    public boolean isDeprecated(String iri) {
        Integer at = positions.get(iri);
        return at != null && deprecated.get(at);
    }

    public int childCount(String iri) {
        return below(iri).length;
    }

    public List<String> children(String iri, int offset, int limit) {
        int[] all = below(iri);
        int from = Math.min(Math.max(0, offset), all.length);
        return named(all, from, Math.min(all.length, from + Math.max(0, limit)));
    }

    private int[] below(String iri) {
        if (THING.equals(iri)) {
            return roots;
        }
        Integer at = positions.get(iri);
        return at == null ? new int[0] : children[at];
    }

    private List<String> named(int[] positions, int from, int to) {
        List<String> names = new ArrayList<>(to - from);
        for (int i = from; i < to; i++) {
            names.add(iris[positions[i]]);
        }
        return names;
    }

    public Start start(int limit, int perBranch) {
        Map<String, Integer> shown = new LinkedHashMap<>();
        BitSet taken = new BitSet(iris.length);
        List<String> classes = new ArrayList<>();
        List<String> level = List.of(THING);
        int live = liveRoots();
        while (!level.isEmpty() && classes.size() < limit) {
            List<String> next = new ArrayList<>();
            for (int i = 0; i < level.size() && classes.size() < limit; i++) {
                int[] below = below(level.get(i));
                int left = limit - classes.size();
                int share = THING.equals(level.get(i)) ? Math.min(left, live == 0 ? left : live) : Math.min(perBranch, Math.max(1, left / (level.size() - i)));
                int count = 0;
                int added = 0;
                while (count < below.length && added < share) {
                    int child = below[count++];
                    if (!taken.get(child)) {
                        taken.set(child);
                        classes.add(iris[child]);
                        if (children[child].length > 0) {
                            next.add(iris[child]);
                        }
                        added++;
                    }
                }
                if (count > 0) {
                    shown.put(level.get(i), count);
                }
            }
            level = next;
        }
        List<Branch> branches = new ArrayList<>();
        shown.forEach((parent, count) -> branches.add(new Branch(parent, count, childCount(parent))));
        return new Start(classes, branches);
    }

    public List<String> pathFromTop(String iri) {
        Integer target = positions.get(iri);
        if (target == null) {
            return List.of();
        }
        BitSet top = new BitSet(iris.length);
        for (int root : roots) {
            top.set(root);
        }
        Map<Integer, Integer> below = new HashMap<>();
        below.put(target, -1);
        List<Integer> queue = new ArrayList<>(List.of(target));
        for (int i = 0; i < queue.size(); i++) {
            int at = queue.get(i);
            if (top.get(at)) {
                List<String> path = new ArrayList<>();
                for (int step = at; step >= 0; step = below.get(step)) {
                    path.add(iris[step]);
                }
                return path;
            }
            for (int parent : parents[at]) {
                if (below.putIfAbsent(parent, at) == null) {
                    queue.add(parent);
                }
            }
        }
        return Collections.singletonList(iri);
    }
}
