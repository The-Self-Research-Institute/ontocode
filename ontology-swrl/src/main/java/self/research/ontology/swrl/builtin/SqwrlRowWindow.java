package self.research.ontology.swrl.builtin;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

public record SqwrlRowWindow(String query, boolean active, boolean drop, boolean fromEnd, int first, int size) {

    private static final Pattern SLICE = Pattern.compile(
            "sqwrl:(nth|notNth)(Last|Greatest)Slice\\(\\s*([1-9]\\d{0,8})\\s*,\\s*(\\d{1,9})\\s*\\)");
    private static final Pattern ORDER = Pattern.compile("sqwrl:orderBy(Descending)?\\(");
    private static final String KEEP_EVERY_ROW = "sqwrl:notNthSlice(1000000000, 1)";

    public static SqwrlRowWindow of(String query) {
        Matcher slice = SLICE.matcher(query == null ? "" : query);
        if (!slice.find()) {
            return new SqwrlRowWindow(query, false, false, false, 0, 0);
        }
        Matcher order = ORDER.matcher(query);
        boolean biggestFirst = order.find() && order.group(1) != null;
        boolean fromEnd = slice.group(2).equals("Last") || !biggestFirst;
        return new SqwrlRowWindow(new StringBuilder(query).replace(slice.start(), slice.end(), KEEP_EVERY_ROW).toString(), true,
                slice.group(1).equals("notNth"), fromEnd, Integer.parseInt(slice.group(3)), Integer.parseInt(slice.group(4)));
    }

    public boolean keeps(int row, int rowCount) {
        if (!active) {
            return true;
        }
        int position = fromEnd ? rowCount - row + 1 : row;
        boolean inside = position >= first && position - first < size;
        return inside != drop;
    }
}
