package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import self.research.ontology.common.owl.ManchesterNames;
import self.research.ontology.owlEditor.util.SparqlSafety;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiConsumer;

final class EntityTextLookup {

    static final String RDFS = "http://www.w3.org/2000/01/rdf-schema#";
    static final String LABEL = "<" + RDFS + "label>";
    static final String COMMENT = "<" + RDFS + "comment>";
    private static final Comparator<Name> BEST_FIRST = Comparator.comparing((Name name) -> name.text().isBlank())
            .thenComparing(ManchesterNames.bestLabelFirst(Name::language, Name::text));
    static final int MAX_OTHER_NAMES = 40_000;
    private static final String OBO = "http://www.geneontology.org/formats/oboInOwl#";
    static final List<String> OTHER_NAMES = List.of(OBO + "hasExactSynonym", OBO + "hasNarrowSynonym", OBO + "hasBroadSynonym",
            OBO + "hasRelatedSynonym", "http://purl.obolibrary.org/obo/IAO_0000118", "http://www.w3.org/2004/02/skos/core#altLabel");
    private static final int BATCH = 5_000;

    private final SparqlDatasetService datasetService;

    EntityTextLookup(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    Map<String, String> texts(String projectId, Collection<String> iris, String property) {
        Map<String, String> found = new HashMap<>();
        eachText(projectId, iris, property, new Names(found, new HashMap<>(), null)::add);
        return found;
    }

    Map<String, String> texts(String projectId, Collection<String> iris, String property, Map<String, String> others) {
        Map<String, String> found = new HashMap<>();
        eachText(projectId, iris, property, new Names(found, new HashMap<>(), others)::add);
        return found;
    }

    private void eachText(String projectId, Collection<String> iris, String property, BiConsumer<String, Literal> onText) {
        eachBatch(projectId, iris, "SELECT ?c ?text WHERE { VALUES ?c { %s } ?c " + property + " ?text . FILTER(isLiteral(?text)) }",
                (row, iri) -> {
                    if (row.getValue("text") instanceof Literal text) {
                        onText.accept(iri, text);
                    }
                });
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

    record Names(Map<String, String> shown, Map<String, String> languages, Map<String, String> others) {

        void add(String iri, Literal name) {
            String text = name.getLabel();
            String language = name.getLanguage().orElse("");
            String before = shown.get(iri);
            boolean better = before == null || BEST_FIRST.compare(new Name(text, language), new Name(before, languages.getOrDefault(iri, ""))) < 0;
            if (better) {
                shown.put(iri, text);
                if (language.isEmpty()) {
                    languages.remove(iri);
                } else {
                    languages.put(iri, language);
                }
            }
            if (others != null && before != null && !before.equals(text)) {
                others.merge(iri, joined("", better ? before : text), EntityTextLookup::joined);
            }
        }
    }

    private record Name(String text, String language) {
    }

    static String joined(String names, String another) {
        String name = another.replace('\n', ' ');
        boolean known = names.contains(name) && ("\n" + names + "\n").contains("\n" + name + "\n");
        return known || names.length() + name.length() > MAX_OTHER_NAMES ? names : names.isEmpty() ? name : names + "\n" + name;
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
