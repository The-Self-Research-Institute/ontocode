package self.research.ontology.common.security;

import java.util.regex.Pattern;

public final class SegmentIds {

    private static final Pattern SEGMENT = Pattern.compile("[^\\s/\\\\%.\\p{Cntrl}][^/\\\\%\\p{Cntrl}]{0,127}");

    private SegmentIds() {
    }

    public static String require(String id, String what) {
        if (id == null || !SEGMENT.matcher(id).matches()) {
            throw new IllegalArgumentException("Invalid " + what);
        }
        return id;
    }
}
