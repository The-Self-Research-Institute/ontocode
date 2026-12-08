package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.service.OntologyMutationService.MutationOp;

final class AnnotationUpdateSparql {

    private AnnotationUpdateSparql() {
    }

    static String build(MutationOp op, String quotedOldValue, String quotedNewValue, String newLiteral) {
        String subject = "<" + op.iri() + ">";
        String property = "<" + op.property() + ">";
        String delete = "DELETE { " + subject + " " + property + " ?oldValue }\n";
        boolean hasOldValue = op.oldValue() != null && !op.oldValue().isBlank();
        if (!hasOldValue) {
            return delete + "INSERT { " + subject + " " + property + " " + newLiteral + " }\n"
                + "WHERE  { " + subject + " " + property + " ?oldValue }";
        }
        String matchesOldText = subject + " " + property + " ?oldValue . FILTER(STR(?oldValue) = " + quotedOldValue + ")";
        if (op.language() != null) {
            String language = op.language().trim().toLowerCase().replaceAll("[^a-z0-9-]", "");
            return delete + "INSERT { " + subject + " " + property + " " + newLiteral + " }\n"
                + "WHERE  { " + matchesOldText + " FILTER(LCASE(lang(?oldValue)) = \"" + language + "\") }";
        }
        String sameTextElsewhere = subject + " " + property + " ?other . FILTER(STR(?other) = " + quotedOldValue
            + " && !sameTerm(?other, ?oldValue))";
        return delete + "INSERT { " + subject + " " + property + " ?updated }\n"
            + "WHERE  { " + matchesOldText + "\n"
            + "  FILTER NOT EXISTS { " + sameTextElsewhere + " }\n"
            + "  BIND(IF(LANG(?oldValue) != \"\", STRLANG(" + quotedNewValue + ", LANG(?oldValue)), " + newLiteral
            + ") AS ?updated) }";
    }
}
