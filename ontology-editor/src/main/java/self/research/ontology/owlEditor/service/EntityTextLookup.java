package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import self.research.ontology.owlEditor.util.SparqlSafety;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.BiConsumer;

final class EntityTextLookup {

    static final String RDFS = "http://www.w3.org/2000/01/rdf-schema#";
    static final String LABEL = "<" + RDFS + "label>";
    static final String COMMENT = "<" + RDFS + "comment>";
    static final Comparator<String> TEXT_ORDER =
            Comparator.comparing((String text) -> text.toLowerCase(Locale.ROOT)).thenComparing(Comparator.naturalOrder());
    private static final int BATCH = 5_000;

    private final SparqlDatasetService datasetService;

    EntityTextLookup(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    Map<String, String> texts(String projectId, Collection<String> iris, String property) {
        Map<String, String> found = new HashMap<>();
        eachBatch(projectId, iris, "SELECT ?c ?text WHERE { VALUES ?c { %s } ?c " + property + " ?text . FILTER(isLiteral(?text)) }",
                (row, iri) -> keepFirst(found, iri, SparqlRows.literal(row, "text")));
        return found;
    }

    void eachBatch(String projectId, Collection<String> iris, String template, BiConsumer<BindingSet, String> onRow) {
        List<String> all = new ArrayList<>(iris);
        for (int from = 0; from < all.size(); from += BATCH) {
            String values = values(all.subList(from, Math.min(all.size(), from + BATCH)));
            TupleQueryResult rows = datasetService.execSelectInProjectGraph(projectId, template.replace("%s", values));
            while (rows.hasNext()) {
                BindingSet row = rows.next();
                String iri = SparqlRows.resource(row, "c");
                if (iri != null) {
                    onRow.accept(row, iri);
                }
            }
        }
    }

    static void keepFirst(Map<String, String> found, String iri, String text) {
        found.merge(iri, text, (a, b) -> TEXT_ORDER.compare(a, b) <= 0 ? a : b);
    }

    static String values(Collection<String> iris) {
        StringBuilder out = new StringBuilder();
        for (String iri : iris) {
            if (!SparqlSafety.isSafeIri(iri)) {
                continue;
            }
            out.append('<').append(iri).append("> ");
        }
        return out.toString();
    }
}
