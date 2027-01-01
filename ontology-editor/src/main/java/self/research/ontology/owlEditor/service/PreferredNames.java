package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.query.impl.MapBindingSet;
import self.research.ontology.common.owl.ManchesterNames;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class PreferredNames {

    static final Comparator<Literal> BEST_FIRST = Comparator.comparing((Literal name) -> name.getLabel().isBlank())
            .thenComparing(ManchesterNames.bestLabelFirst(name -> name.getLanguage().orElse(""), Literal::getLabel));

    private static final Pattern NAME_READ = Pattern.compile("(\\?\\w+|<[^<>\\s]+>)\\s+rdfs:label\\s+\\?(\\w+)");
    private static final Pattern ANY_NAME = Pattern.compile("SAMPLE\\(\\?(\\w+)\\)\\s+AS\\s+\\?(\\w+)");
    private static final Pattern DISTINCT = Pattern.compile("SELECT\\s+DISTINCT\\b");
    private static final Pattern ORDERED = Pattern.compile("ORDER BY \\?(\\w+)");
    private static final String BEST_NAME = "MIN(CONCAT(COALESCE(IF(LANG(?%1$s) = \"\", \"0\", "
            + "IF(STRSTARTS(LCASE(LANG(?%1$s)), \"en\"), \"1\", \"2\")), \"3\"), COALESCE(LANG(?%1$s), \"\"), \"\\n\", STR(?%1$s))) AS ?%2$s";

    private PreferredNames() {
    }

    public static TupleQueryResult select(SparqlDatasetService datasets, String projectId, String query) {
        Reads reads = Reads.of(query);
        return reads.choose(datasets.execSelect(projectId, reads.query()));
    }

    static TupleQueryResult selectInProjectGraph(SparqlDatasetService datasets, String projectId, String query) {
        Reads reads = Reads.of(query);
        return reads.choose(datasets.execSelectInProjectGraph(projectId, reads.query()));
    }

    record Reads(String query, Map<String, String> subjects, Set<String> ranked) {

        static Reads of(String query) {
            Map<String, String> subjects = new HashMap<>();
            Matcher reads = NAME_READ.matcher(query);
            while (reads.find()) {
                subjects.merge(reads.group(2), reads.group(1), (one, other) -> one.equals(other) ? one : "");
            }
            Set<String> ranked = new HashSet<>();
            String rewritten = subjects.isEmpty() ? query : ANY_NAME.matcher(query).replaceAll(found -> {
                if (!subjects.containsKey(found.group(1))) {
                    return Matcher.quoteReplacement(found.group());
                }
                ranked.add(found.group(2));
                return Matcher.quoteReplacement(BEST_NAME.formatted(found.group(1), found.group(2)));
            });
            int order = rewritten.lastIndexOf("ORDER BY");
            if (order >= 0 && !ranked.isEmpty()) {
                String by = rewritten.substring(order);
                for (String name : ranked) {
                    by = by.replaceAll("\\?" + name + "\\b", Matcher.quoteReplacement("STRAFTER(?" + name + ", \"\\n\")"));
                }
                rewritten = rewritten.substring(0, order) + by;
            }
            subjects.values().removeIf(String::isEmpty);
            return new Reads(rewritten, subjects, ranked);
        }

        TupleQueryResult choose(TupleQueryResult rows) {
            if (rows == null || subjects.isEmpty() && ranked.isEmpty()) {
                return rows;
            }
            List<String> columns = rows.getBindingNames();
            List<BindingSet> all = new ArrayList<>();
            Map<String, Map<Object, Literal>> best = new HashMap<>();
            boolean several = false;
            while (rows.hasNext()) {
                BindingSet row = rows.next();
                all.add(row);
                for (Map.Entry<String, String> read : subjects.entrySet()) {
                    Object subject = subject(row, read.getValue());
                    if (subject != null && row.getValue(read.getKey()) instanceof Literal name) {
                        Literal known = best.computeIfAbsent(read.getKey(), any -> new HashMap<>()).putIfAbsent(subject, name);
                        if (known != null && !known.equals(name)) {
                            several = true;
                            best.get(read.getKey()).merge(subject, name, (one, other) -> BEST_FIRST.compare(one, other) <= 0 ? one : other);
                        }
                    }
                }
            }
            rows.close();
            if (!several && ranked.isEmpty()) {
                return new SimpleTupleQueryResult(columns, all);
            }
            all.replaceAll(row -> named(row, best));
            Matcher order = ORDERED.matcher(query);
            if (several && order.find() && subjects.containsKey(order.group(1))) {
                all.sort(Comparator.comparing(row -> row.getValue(order.group(1)) instanceof Literal name ? name.getLabel() : ""));
            }
            return new SimpleTupleQueryResult(columns,
                    several && DISTINCT.matcher(query).find() ? new ArrayList<>(new LinkedHashSet<>(all)) : all);
        }

        private BindingSet named(BindingSet row, Map<String, Map<Object, Literal>> best) {
            Map<String, Literal> changed = new HashMap<>();
            subjects.forEach((column, of) -> {
                Object subject = subject(row, of);
                Literal name = subject == null ? null : best.getOrDefault(column, Map.of()).get(subject);
                if (name != null && !name.equals(row.getValue(column))) {
                    changed.put(column, name);
                }
            });
            for (String column : ranked) {
                if (row.getValue(column) instanceof Literal name) {
                    String text = name.getLabel();
                    changed.put(column, SimpleValueFactory.getInstance().createLiteral(text.substring(text.indexOf('\n') + 1)));
                }
            }
            if (changed.isEmpty()) {
                return row;
            }
            MapBindingSet renamed = new MapBindingSet(row.size());
            row.forEach(cell -> renamed.setBinding(cell.getName(),
                    changed.containsKey(cell.getName()) ? changed.get(cell.getName()) : cell.getValue()));
            return renamed;
        }

        private static Object subject(BindingSet row, String of) {
            return of.startsWith("?") ? row.getValue(of.substring(1)) : of;
        }
    }
}
