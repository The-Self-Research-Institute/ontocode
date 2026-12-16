package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Node;
import org.apache.jena.query.Query;
import org.apache.jena.query.QueryFactory;
import org.apache.jena.sparql.core.Quad;
import org.apache.jena.sparql.modify.request.UpdateData;
import org.apache.jena.sparql.modify.request.UpdateModify;
import org.apache.jena.update.Update;
import org.apache.jena.update.UpdateFactory;
import org.apache.jena.update.UpdateRequest;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

public final class RawUpdateScope {

    private RawUpdateScope() {
    }

    public static Optional<List<String>> boundedSubjects(String sparql) {
        if (sparql == null || sparql.isBlank()) {
            return Optional.empty();
        }
        UpdateRequest request;
        try {
            request = UpdateFactory.create(sparql);
        } catch (RuntimeException e) {
            return Optional.empty();
        }
        Set<String> subjects = new LinkedHashSet<>();
        boolean several = request.getOperations().size() > 1;
        for (Update operation : request.getOperations()) {
            List<Quad> quads;
            if (operation instanceof UpdateData data) {
                quads = data.getQuads();
            } else if (operation instanceof UpdateModify modify) {
                if (modify.getWithIRI() != null || !modify.getUsing().isEmpty() || !modify.getUsingNamed().isEmpty()) {
                    return Optional.empty();
                }
                quads = new java.util.ArrayList<>(modify.getDeleteQuads());
                quads.addAll(modify.getInsertQuads());
                if (several && hasVariable(quads)) {
                    return Optional.empty();
                }
            } else {
                return Optional.empty();
            }
            for (Quad quad : quads) {
                Node subject = quad.getSubject();
                if (!subject.isURI()) {
                    return Optional.empty();
                }
                subjects.add(subject.getURI());
            }
        }
        return subjects.isEmpty() ? Optional.empty() : Optional.of(List.copyOf(subjects));
    }

    private static boolean hasVariable(List<Quad> quads) {
        return quads.stream().anyMatch(q -> q.getPredicate().isVariable() || q.getObject().isVariable()
                || q.getGraph().isVariable());
    }

    public static int dataQuads(String sparql) {
        int count = 0;
        for (Update operation : UpdateFactory.create(sparql).getOperations()) {
            if (operation instanceof UpdateData data) {
                count += data.getQuads().size();
            }
        }
        return count;
    }

    public record Probe(String query, int templateTriples) {}

    public static List<Probe> matchProbes(String sparql, int maxRows) {
        List<Probe> probes = new java.util.ArrayList<>();
        for (Update operation : UpdateFactory.create(sparql).getOperations()) {
            if (!(operation instanceof UpdateModify modify)) {
                continue;
            }
            List<Quad> templates = new java.util.ArrayList<>(modify.getDeleteQuads());
            templates.addAll(modify.getInsertQuads());
            if (!hasVariable(templates)) {
                continue;
            }
            Query select = QueryFactory.make();
            select.setQuerySelectType();
            select.setQueryResultStar(true);
            select.setQueryPattern(modify.getWherePattern());
            select.setLimit(maxRows + 1L);
            probes.add(new Probe(select.toString(), templates.size()));
        }
        return probes;
    }
}
