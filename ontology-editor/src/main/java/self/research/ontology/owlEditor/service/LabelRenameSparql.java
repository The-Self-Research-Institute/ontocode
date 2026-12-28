package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.service.OntologyMutationService.MutationOp;

import java.util.Locale;

final class LabelRenameSparql {

    private LabelRenameSparql() {
    }

    static String build(MutationOp op, String quotedOldName, String quotedNewName) {
        String label = "<" + op.iri() + "> rdfs:label ";
        if (op.oldValue() == null) {
            return "INSERT DATA { " + label + quotedNewName + " }";
        }
        String language = op.language() == null ? "" : op.language().trim();
        String datatype = op.datatype() == null || op.datatype().isBlank() ? "xsd:string"
                : op.datatype().startsWith("http") ? "<" + op.datatype() + ">" : op.datatype();
        String sameKind = language.isEmpty() ? "DATATYPE(?old) = " + datatype
                : "LCASE(LANG(?old)) = \"" + language.toLowerCase(Locale.ROOT) + "\"";
        String renamed = language.isEmpty() ? "STRDT(" + quotedNewName + ", " + datatype + ")"
                : "STRLANG(" + quotedNewName + ", LANG(?old))";
        return "DELETE { " + label + "?old }\n"
                + "INSERT { " + label + "?new }\n"
                + "WHERE  { " + label + "?old . FILTER(STR(?old) = " + quotedOldName + " && " + sameKind + ")\n"
                + "  BIND(" + renamed + " AS ?new) }";
    }
}
