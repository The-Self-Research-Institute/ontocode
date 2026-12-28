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
    static final int MAX_OTHER_NAMES = 4_000;
    private static final int BATCH = 5_000;

    private final SparqlDatasetService datasetService;

    EntityTextLookup(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    Map<String, String> texts(String projectId, Collection<String> iris, String property) {
        Map<String, String> found = new HashMap<>();
        eachText(projectId, iris, property, (iri, text) -> keepFirst(found, iri, text));
        return found;
    }

    Map<String, String> texts(String projectId, Collection<String> iris, String property, Map<String, String> others) {
        Map<String, String> found = new HashMap<>();
        eachText(projectId, iris, property, (iri, text) -> keepFirst(found, others, iri, text));
        return found;
    }

    private void eachText(String projectId, Collection<String> iris, String property, BiConsumer<String, String> onText) {
        eachBatch(projectId, iris, "SELECT ?c ?text WHERE { VALUES ?c { %s } ?c " + property + " ?text . FILTER(isLiteral(?text)) }",
                (row, iri) -> onText.accept(iri, SparqlRows.literal(row, "text")));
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

    static String keepFirst(Map<String, String> found, String iri, String text) {
        return found.merge(iri, text, (a, b) -> TEXT_ORDER.compare(a, b) <= 0 ? a : b);
    }

    static void keepFirst(Map<String, String> found, Map<String, String> others, String iri, String text) {
        String before = found.get(iri);
        String first = keepFirst(found, iri, text);
        if (before != null && !before.equals(text)) {
            others.merge(iri, first.equals(text) ? before : text, EntityTextLookup::joined);
        }
    }

    static String joined(String names, String another) {
        return names.length() + another.length() > MAX_OTHER_NAMES || names.contains(another) ? names : names + "\n" + another;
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
