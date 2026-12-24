package self.research.ontology.owlEditor.service;

import java.util.List;

final class GciText {

    static final String UNSHOWN = "(class expression not shown)";

    private GciText() {
    }

    static String left(String exprType, List<String> members) {
        if (exprType == null || members.isEmpty()) {
            return null;
        }
        return switch (exprType) {
            case "intersection" -> String.join(" and ", members);
            case "union" -> String.join(" or ", members);
            case "complement" -> members.size() == 1 ? "not " + members.get(0) : null;
            case "restriction" -> members.size() == 1 ? members.get(0) : null;
            default -> null;
        };
    }

    static String definition(String left, String superClassLabel) {
        String shown = left == null || left.isBlank() ? UNSHOWN : "(" + left + ")";
        return shown + " SubClassOf " + superClassLabel;
    }
}
