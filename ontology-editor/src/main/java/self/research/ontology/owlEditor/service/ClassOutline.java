package self.research.ontology.owlEditor.service;

import java.util.Arrays;
import java.util.BitSet;

final class ClassOutline {

    static final int COPY = 1;
    static final int DEPRECATED = 2;
    static final int SHARED_NAME = 4;
    static final int LOOP = 8;
    static final int THING_CLASS = -1;
    static final int BYTES_PER_ROW = 29;
    static final long MAX_COUNTING_STEPS = 20_000_000;

    private final int[] classAt;
    private final int[] parent;
    private final int[] depth;
    private final int[] below;
    private final int[] direct;
    private final int[] ordinal;
    private final int[] nextPlace;
    private final byte[] flags;
    private final int[] mainRow;
    private final int[] copies;
    private final int[] counts;
    private final int[] tops;
    private final int maxDepth;

    private ClassOutline(Walk walk, int[] counts) {
        this.classAt = Arrays.copyOf(walk.classAt, walk.rows);
        this.parent = Arrays.copyOf(walk.parent, walk.rows);
        this.depth = Arrays.copyOf(walk.depth, walk.rows);
        this.below = Arrays.copyOf(walk.below, walk.rows);
        this.direct = Arrays.copyOf(walk.direct, walk.rows);
        this.ordinal = Arrays.copyOf(walk.ordinal, walk.rows);
        this.nextPlace = Arrays.copyOf(walk.nextPlace, walk.rows);
        this.flags = Arrays.copyOf(walk.flags, walk.rows);
        this.mainRow = walk.mainRow;
        this.copies = walk.copies;
        this.counts = counts;
        this.tops = Arrays.copyOf(walk.tops, walk.direct[0]);
        this.maxDepth = walk.maxDepth;
    }

    static ClassOutline of(int[] roots, int[][] children, int[][] parents, String[] labels, BitSet deprecated) {
        return of(roots, children, parents, labels, deprecated, MAX_COUNTING_STEPS);
    }

    static ClassOutline of(int[] roots, int[][] children, int[][] parents, String[] labels, BitSet deprecated, long maxSteps) {
        Walk walk = new Walk(children, flagsByClass(labels, deprecated));
        for (int root : roots) {
            walk.from(root);
        }
        walk.below[0] = walk.rows - 1;
        return new ClassOutline(walk, counts(walk, parents, maxSteps));
    }

    private static byte[] flagsByClass(String[] labels, BitSet deprecated) {
        byte[] flags = new byte[labels.length];
        for (int i = 0; i < labels.length; i++) {
            boolean shared = (i > 0 && labels[i].equalsIgnoreCase(labels[i - 1]))
                    || (i + 1 < labels.length && labels[i].equalsIgnoreCase(labels[i + 1]));
            flags[i] = (byte) ((deprecated.get(i) ? DEPRECATED : 0) | (shared ? SHARED_NAME : 0));
        }
        return flags;
    }

    private static final class Walk {
        final int[][] children;
        final byte[] classFlags;
        final int[] mainRow;
        final int[] copies;
        final int[] first;
        final int[] size;
        final Links sideLinks = new Links();
        final int[] classAt;
        final int[] parent;
        final int[] depth;
        final int[] below;
        final int[] direct;
        final int[] ordinal;
        final int[] nextPlace;
        final byte[] flags;
        final int[] tops;
        int rows;
        int maxDepth;
        private final int[] lastPlace;
        private final int[] path;
        private final int[] next;
        private final boolean[] entered;
        private final boolean[] finished;
        private int height;
        private int visited;

        Walk(int[][] children, byte[] classFlags) {
            this.children = children;
            this.classFlags = classFlags;
            int classes = children.length;
            long most = 1L + classes;
            for (int[] under : children) {
                most += under.length;
            }
            int size = Math.toIntExact(most);
            classAt = new int[size];
            parent = new int[size];
            depth = new int[size];
            below = new int[size];
            direct = new int[size];
            ordinal = new int[size];
            nextPlace = new int[size];
            flags = new byte[size];
            tops = new int[classes];
            mainRow = new int[classes];
            copies = new int[classes];
            lastPlace = new int[classes];
            first = new int[classes];
            this.size = new int[classes];
            path = new int[classes];
            next = new int[classes];
            entered = new boolean[classes];
            finished = new boolean[classes];
            classAt[0] = THING_CLASS;
            parent[0] = -1;
            rows = 1;
        }

        void from(int root) {
            if (entered[root]) {
                return;
            }
            enter(root, 0);
            while (height > 0) {
                int cls = path[height - 1];
                if (next[height - 1] < children[cls].length) {
                    step(cls, children[cls][next[height - 1]++]);
                } else {
                    finished[cls] = true;
                    size[cls] = visited - first[cls];
                    below[mainRow[cls]] = rows - mainRow[cls] - 1;
                    height--;
                }
            }
        }

        private void step(int cls, int child) {
            if (!entered[child]) {
                enter(child, mainRow[cls]);
                return;
            }
            sideLinks.add(first[child], cls);
            if (finished[child]) {
                int before = lastPlace[child];
                nextPlace[before] = add(child, mainRow[cls], COPY);
                copies[child]++;
            } else {
                flags[mainRow[cls]] |= LOOP;
            }
        }

        private void enter(int cls, int under) {
            mainRow[cls] = add(cls, under, 0);
            entered[cls] = true;
            first[cls] = visited++;
            path[height] = cls;
            next[height] = 0;
            height++;
        }

        private int add(int cls, int under, int mark) {
            int row = rows++;
            if (under == 0) {
                tops[direct[0]] = row;
            }
            classAt[row] = cls;
            parent[row] = under;
            depth[row] = depth[under] + 1;
            ordinal[row] = ++direct[under];
            flags[row] = (byte) (classFlags[cls] | mark);
            lastPlace[cls] = row;
            maxDepth = Math.max(maxDepth, depth[row]);
            return row;
        }

        boolean spans(int above, int cls) {
            return first[above] <= first[cls] && first[cls] < first[above] + size[above];
        }
    }

    private static int[] counts(Walk walk, int[][] parents, long maxSteps) {
        int classes = walk.children.length;
        int[] counts = new int[classes];
        int[] visitedAt = new int[classes];
        for (int cls = 0; cls < classes; cls++) {
            counts[cls] = walk.size[cls] - 1;
            visitedAt[walk.first[cls]] = cls;
        }
        long[] links = walk.sideLinks.sorted();
        int[] countedTo = new int[classes];
        int[] seen = new int[classes];
        int[] queue = new int[classes];
        long steps = 0;
        int turn = 0;
        for (int at = 0; at < links.length; ) {
            int start = Links.target(links[at]);
            int reached = visitedAt[start];
            turn++;
            int tail = 0;
            for (; at < links.length && Links.target(links[at]) == start; at++) {
                int source = Links.source(links[at]);
                seen[source] = turn;
                queue[tail++] = source;
            }
            for (int head = 0; head < tail; head++) {
                int above = queue[head];
                steps += 1 + parents[above].length;
                if (steps > maxSteps) {
                    Arrays.fill(counts, -1);
                    return counts;
                }
                if (walk.spans(above, reached)) {
                    continue;
                }
                if (start >= countedTo[above]) {
                    countedTo[above] = start + walk.size[reached];
                    counts[above] += walk.size[reached] - (walk.spans(reached, above) ? walk.size[above] : 0);
                }
                for (int higher : parents[above]) {
                    if (seen[higher] != turn) {
                        seen[higher] = turn;
                        queue[tail++] = higher;
                    }
                }
            }
        }
        return counts;
    }

    int rows() {
        return classAt.length;
    }

    int classAt(int row) {
        return classAt[row];
    }

    int parent(int row) {
        return parent[row];
    }

    int depth(int row) {
        return depth[row];
    }

    int below(int row) {
        return below[row];
    }

    int direct(int row) {
        return direct[row];
    }

    int ordinal(int row) {
        return ordinal[row];
    }

    int nextPlace(int row) {
        return nextPlace[row];
    }

    int flags(int row) {
        return flags[row];
    }

    boolean isCopy(int row) {
        return (flags[row] & COPY) != 0;
    }

    int count(int row) {
        return classAt[row] == THING_CLASS ? mainRow.length : counts[classAt[row]];
    }

    int mainRow(int cls) {
        return mainRow[cls];
    }

    int places(int cls) {
        return 1 + copies[cls];
    }

    int topCount() {
        return tops.length;
    }

    int top(int index) {
        return tops[index];
    }

    int maxDepth() {
        return maxDepth;
    }

    private static final class Links {
        private long[] items = new long[16];
        private int size;

        void add(int target, int source) {
            if (size == items.length) {
                items = Arrays.copyOf(items, size * 2);
            }
            items[size++] = ((long) target << 32) | source;
        }

        static int target(long link) {
            return (int) (link >>> 32);
        }

        static int source(long link) {
            return (int) link;
        }

        long[] sorted() {
            long[] sorted = Arrays.copyOf(items, size);
            Arrays.sort(sorted);
            return sorted;
        }
    }
}
