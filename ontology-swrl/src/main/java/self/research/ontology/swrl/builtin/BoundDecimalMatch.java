package self.research.ontology.swrl.builtin;

import java.math.BigDecimal;
import java.math.RoundingMode;

final class BoundDecimalMatch {

    private static final int DOUBLE_LIKE_SCALE = 15;

    private BoundDecimalMatch() {
    }

    static boolean matches(BigDecimal bound, BigDecimal computed) {
        int scale = bound.scale();
        if (computed.setScale(scale, RoundingMode.HALF_UP).compareTo(bound) == 0) {
            return true;
        }
        return scale >= DOUBLE_LIKE_SCALE
                && computed.subtract(bound).abs().compareTo(BigDecimal.ONE.movePointLeft(scale)) <= 0;
    }
}
