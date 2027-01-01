package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.query.impl.MapBindingSet;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class NamesReadSeparately {

    private static final Pattern NAME_READ = Pattern.compile("OPTIONAL\\s*\\{\\s*\\?(\\w+)\\s+rdfs:label\\s+\\?(\\w+)\\s*\\}");
    private static final int BATCH = 5_000;

    private NamesReadSeparately() {
    }

    private record Read(String of, String name) {
    }

    static TupleQueryResult select(SparqlDatasetService datasets, String projectId, String prefixes, String query) {
        Set<Read> reads = new LinkedHashSet<>();
        Matcher found = NAME_READ.matcher(query);
        while (found.find()) {
            reads.add(new Read(found.group(1), found.group(2)));
        }
        TupleQueryResult rows = datasets.execSelect(projectId, prefixes + found.replaceAll(""));
        List<String> columns = rows.getBindingNames();
        List<BindingSet> all = new ArrayList<>();
        Set<String> named = new LinkedHashSet<>();
        while (rows.hasNext()) {
            BindingSet row = rows.next();
            all.add(row);
            for (Read read : reads) {
                if (row.getValue(read.of()) instanceof IRI iri) {
                    named.add(iri.stringValue());
                }
            }
        }
        rows.close();
        Map<String, Value> names = names(datasets, projectId, prefixes, new ArrayList<>(named));
        all.replaceAll(row -> withNames(row, reads, names));
        return new SimpleTupleQueryResult(columns, all);
    }

    private static Map<String, Value> names(SparqlDatasetService datasets, String projectId, String prefixes, List<String> iris) {
        Map<String, Value> names = new HashMap<>();
        for (int from = 0; from < iris.size(); from += BATCH) {
            String values = EntityTextLookup.values(iris.subList(from, Math.min(iris.size(), from + BATCH)));
            TupleQueryResult rows = PreferredNames.select(datasets, projectId,
                    prefixes + "SELECT ?c ?text WHERE { VALUES ?c { " + values + "} ?c rdfs:label ?text }");
            while (rows.hasNext()) {
                BindingSet row = rows.next();
                if (row.getValue("c") != null && row.getValue("text") != null) {
                    names.put(row.getValue("c").stringValue(), row.getValue("text"));
                }
            }
        }
        return names;
    }

    private static BindingSet withNames(BindingSet row, Set<Read> reads, Map<String, Value> names) {
        MapBindingSet named = new MapBindingSet();
        row.forEach(cell -> named.setBinding(cell.getName(), cell.getValue()));
        for (Read read : reads) {
            Value of = row.getValue(read.of());
            Value name = of == null ? null : names.get(of.stringValue());
            if (name != null) {
                named.setBinding(read.name(), name);
            }
        }
        return named;
    }
}
