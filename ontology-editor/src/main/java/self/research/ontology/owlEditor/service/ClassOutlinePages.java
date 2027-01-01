package self.research.ontology.owlEditor.service;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.BitSet;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;

public final class ClassOutlinePages {

    public static final int MAX_ROWS = 5_000;
    static final int MAX_PARENTS = 5_000;
    public static final int MAX_TOPS = 1_000;
    public static final int MAX_MATCHES = 10_000;
    static final int MAX_FIRST = 100;
    public static final int MAX_IDS = 100;
    public static final int MAX_WANTED = 1_000;
    public static final int MAX_NAMES = 50_000;
    static final int DEEPEST_IN_SHAPE = 255;
    static final int LONGEST_IN_SHAPE = 127;
    static final int COPY_IN_SHAPE = 128;
    private static final String THING_LABEL = "Thing";
    private static final Pattern ROWS = Pattern.compile("\\d{1,9}(-\\d{1,9})?(,\\d{1,9}(-\\d{1,9})?){0,199}");

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Row(int row, String id, String label, int depth, int parent, int below, int direct, int ordinal, int count,
                      int flags, Elsewhere elsewhere) {
    }

    public record Elsewhere(int row, String under, int places) {
    }

    public record Top(int row, String id, String label, int count, int rows) {
    }

    public record Retired(int classes, int tops, int from) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Page(String revision, int total, int classes, long declared, int maxDepth, List<Row> rows, int topCount,
                       List<Top> tops, Retired retired) {
    }

    public record Shape(String revision, int total, byte[] shape) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Matches(String revision, int matches, int[] rows, int[] first, List<String> called, String by, List<String> ids,
                          Boolean namesLeftOut) {
    }

    public record Wanted(String id, String under) {
    }

    public record Place(int row, int below) {
    }

    public record Places(String revision, int total, List<Place> places) {
    }

    public record Names(String revision, int classes, List<String> ids, List<String> labels) {
    }

    private ClassOutlinePages() {
    }

    static Page page(ClassTree tree, String revision, String rows, boolean withTops) {
        ClassOutline outline = tree.outline();
        BitSet sent = wanted(rows, outline.rows());
        int left = MAX_PARENTS;
        for (int row = sent.length() - 1; row > 0 && left > 0; row = sent.previousSetBit(row - 1)) {
            if (!sent.get(outline.parent(row))) {
                sent.set(outline.parent(row));
                left--;
            }
        }
        List<Row> page = sent.stream().mapToObj(row -> row(tree, outline, row)).toList();
        int live = tree.liveRoots() == 0 ? outline.topCount() : tree.liveRoots();
        Retired retired = tree.retired() == 0 ? null : new Retired(tree.retired(), outline.topCount() - live,
                live < outline.topCount() ? outline.top(live) : 0);
        return new Page(revision, outline.rows(), tree.size(), tree.total(), outline.maxDepth(), page, live,
                withTops ? tops(tree, outline, Math.min(MAX_TOPS, live)) : List.of(), retired);
    }

    private static BitSet wanted(String rows, int total) {
        if (!ROWS.matcher(rows).matches()) {
            throw new IllegalArgumentException("Name the rows like 0-499 or 3,7,20-40");
        }
        BitSet wanted = new BitSet(total);
        int left = MAX_ROWS;
        for (String part : rows.split(",")) {
            int dash = part.indexOf('-');
            int from = Integer.parseInt(dash < 0 ? part : part.substring(0, dash));
            int to = Math.min(Math.min(total, from + left), Integer.parseInt(part.substring(dash + 1)) + 1);
            if (from < to) {
                wanted.set(from, to);
                left -= to - from;
            }
        }
        return wanted;
    }

    static Shape shape(ClassTree tree, String revision) {
        ClassOutline outline = tree.outline();
        byte[] shape = new byte[2 * outline.rows()];
        for (int row = 0; row < outline.rows(); row++) {
            shape[2 * row] = (byte) Math.min(DEEPEST_IN_SHAPE, outline.depth(row));
            shape[2 * row + 1] = (byte) (Math.min(LONGEST_IN_SHAPE, label(tree, outline, row).length())
                    | (outline.isCopy(row) ? COPY_IN_SHAPE : 0));
        }
        return new Shape(revision, outline.rows(), shape);
    }

    static Matches find(ClassTree tree, String revision, String text, int ids) {
        for (NameSearch way : NameSearch.waysToFind(text)) {
            long[] found = best(tree, way);
            if (found.length > 0) {
                return matches(tree, revision, way, found, ids);
            }
        }
        return new Matches(revision, 0, new int[0], new int[0], null, null, ids > 0 ? List.of() : null, tree.hasAllNames() ? null : true);
    }

    private static long[] best(ClassTree tree, NameSearch way) {
        ClassOutline outline = tree.outline();
        long[] found = new long[tree.size()];
        int matches = 0;
        for (int row = 1; row < outline.rows(); row++) {
            int rank = outline.isCopy(row) ? NameSearch.NO_MATCH : tree.rank(outline.classAt(row), way);
            if (rank != NameSearch.NO_MATCH) {
                found[matches++] = (long) rank << 32 | row;
            }
        }
        return Arrays.copyOf(found, matches);
    }

    private static Matches matches(ClassTree tree, String revision, NameSearch way, long[] found, int ids) {
        int[] rows = Arrays.stream(found).limit(MAX_MATCHES).mapToInt(match -> (int) match).toArray();
        Arrays.sort(found);
        long[] whole = Arrays.stream(found).filter(match -> NameSearch.isWhole((int) (match >> 32))).limit(MAX_FIRST).toArray();
        long[] first = whole.length > 0 ? whole : new long[]{found[0]};
        List<String> called = Arrays.stream(first).mapToObj(match -> NameSearch.isByAnotherName((int) (match >> 32))
                ? tree.otherNameFitting(tree.outline().classAt((int) match), way) : null).toList();
        List<String> best = ids <= 0 ? null : Arrays.stream(found).limit(Math.min(ids, MAX_IDS))
                .mapToObj(match -> tree.iriAt(tree.outline().classAt((int) match))).toList();
        return new Matches(revision, found.length, rows, Arrays.stream(first).mapToInt(match -> (int) match).toArray(),
                called.stream().allMatch(Objects::isNull) ? null : called, way.told(), best, tree.hasAllNames() ? null : true);
    }

    static Places places(ClassTree tree, String revision, List<Wanted> wanted) {
        ClassOutline outline = tree.outline();
        List<Place> places = new ArrayList<>(wanted.size());
        for (Wanted one : wanted) {
            int row = one == null ? -1 : rowOf(tree, outline, one);
            places.add(row < 0 ? null : new Place(row, outline.below(row)));
        }
        return new Places(revision, outline.rows(), places);
    }

    static Names names(ClassTree tree, String revision, String id, int limit) {
        int position = tree.positionOf(id);
        BitSet below = position < 0 ? new BitSet() : tree.everythingBelow(position);
        int[] sent = below.stream().limit(limit).toArray();
        return new Names(revision, below.cardinality(), Arrays.stream(sent).mapToObj(tree::iriAt).toList(),
                Arrays.stream(sent).mapToObj(tree::labelAt).toList());
    }

    private static int rowOf(ClassTree tree, ClassOutline outline, Wanted wanted) {
        if (ClassTree.THING.equals(wanted.id())) {
            return 0;
        }
        int cls = tree.positionOf(wanted.id());
        if (cls < 0) {
            return -1;
        }
        int parent = tree.positionOf(wanted.under());
        if (parent >= 0) {
            for (int row = outline.mainRow(cls); row > 0; row = outline.nextPlace(row)) {
                if (outline.parent(row) == outline.mainRow(parent)) {
                    return row;
                }
            }
        }
        return outline.mainRow(cls);
    }

    private static List<Top> tops(ClassTree tree, ClassOutline outline, int shown) {
        List<Top> tops = new ArrayList<>(shown);
        for (int index = 0; index < shown; index++) {
            int row = outline.top(index);
            tops.add(new Top(row, tree.iriAt(outline.classAt(row)), label(tree, outline, row), outline.count(row), outline.below(row) + 1));
        }
        return tops;
    }

    private static Row row(ClassTree tree, ClassOutline outline, int row) {
        int cls = outline.classAt(row);
        return new Row(row, cls == ClassOutline.THING_CLASS ? ClassTree.THING : tree.iriAt(cls), label(tree, outline, row),
                outline.depth(row), outline.parent(row), outline.below(row), outline.direct(row), outline.ordinal(row),
                outline.count(row), outline.flags(row), cls == ClassOutline.THING_CLASS ? null : elsewhere(tree, outline, row));
    }

    private static Elsewhere elsewhere(ClassTree tree, ClassOutline outline, int row) {
        int cls = outline.classAt(row);
        int main = outline.mainRow(cls);
        int copy = outline.nextPlace(main);
        if (copy == 0) {
            return null;
        }
        int shown = row == main ? copy : main;
        return new Elsewhere(shown, label(tree, outline, outline.parent(shown)), outline.places(cls));
    }

    private static String label(ClassTree tree, ClassOutline outline, int row) {
        int cls = outline.classAt(row);
        return cls == ClassOutline.THING_CLASS ? THING_LABEL : tree.labelAt(cls);
    }
}
