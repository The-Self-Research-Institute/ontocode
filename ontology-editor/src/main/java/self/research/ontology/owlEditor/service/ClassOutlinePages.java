package self.research.ontology.owlEditor.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import self.research.ontology.common.ResultCells;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.BitSet;
import java.util.List;
import java.util.regex.Pattern;

public final class ClassOutlinePages {

    public static final int MAX_ROWS = 5_000;
    static final int MAX_PARENTS = 5_000;
    public static final int MAX_TOPS = 1_000;
    public static final int MAX_MATCHES = 10_000;
    public static final int MAX_WANTED = 1_000;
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

    public record Page(String revision, int total, int classes, long declared, int maxDepth, List<Row> rows, int topCount,
                       List<Top> tops) {
    }

    public record Shape(String revision, int total, byte[] shape) {
    }

    public record Matches(String revision, int matches, int[] rows) {
    }

    public record Wanted(String id, String under) {
    }

    public record Place(int row, int below) {
    }

    public record Places(String revision, int total, List<Place> places) {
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
        return new Page(revision, outline.rows(), tree.size(), tree.total(), outline.maxDepth(), page, outline.topCount(),
                withTops ? tops(tree, outline) : List.of());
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

    static Matches find(ClassTree tree, String revision, String text) {
        ClassOutline outline = tree.outline();
        String wanted = ResultCells.normalizeFilter(text);
        boolean partOfAnAddress = wanted.indexOf('/') >= 0 || wanted.indexOf('#') >= 0;
        int[] rows = new int[Math.min(MAX_MATCHES, tree.size())];
        int matches = 0;
        for (int row = 1; row < outline.rows(); row++) {
            if (outline.isCopy(row) || !tree.isNamed(outline.classAt(row), wanted, partOfAnAddress)) {
                continue;
            }
            if (matches < rows.length) {
                rows[matches] = row;
            }
            matches++;
        }
        return new Matches(revision, matches, Arrays.copyOf(rows, Math.min(matches, rows.length)));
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

    private static List<Top> tops(ClassTree tree, ClassOutline outline) {
        int shown = Math.min(MAX_TOPS, outline.topCount());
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
