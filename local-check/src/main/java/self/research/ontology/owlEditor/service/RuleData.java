package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.graph.Node;
import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.out.NodeFmtLib;
import org.apache.jena.vocabulary.RDF;
import self.research.ontology.owlEditor.service.HealthReportService.Issue;
import self.research.ontology.owlEditor.service.HealthShaclTrial.TrialLimit;
import self.research.ontology.owlEditor.service.HealthShaclTrial.TrialResult;

import java.io.IOException;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

final class RuleData {

    record Outcome(TrialResult result, Set<String> withoutType, int undecided) {
    }

    private static final String TYPE_CHECK = "ClassConstraintComponent";

    private final Path triples;
    private final ImportedFiles imports;
    private boolean complete;

    RuleData(Path triples, ImportedFiles imports) {
        this.triples = triples;
        this.imports = imports;
        this.complete = imports.missing().isEmpty();
    }

    Outcome check(String rules) {
        HealthScanOptions options = HealthScanOptions.of(Set.of(HealthShaclTrial.CODE), null, () -> false);
        return HealthShaclTrial.read(null, triples, options, rules, (shapes, data) -> check(shapes, data, options),
                check -> new Outcome(new TrialResult(check, List.of()), Set.of(), 0));
    }

    private Outcome check(String shapes, Graph data, HealthScanOptions options) {
        Set<Node> own = subjects(data);
        addImports(data, options);
        TrialResult result = HealthShaclTrial.validate(shapes, data, options.deadlineNanos(), options.maxIssues(),
                focus -> own.contains(focus) || !describes(data, focus));
        Set<String> withoutType = withoutType(result.findings(), data);
        if (complete || withoutType.isEmpty()) return new Outcome(result, withoutType, 0);
        List<Issue> certain = result.findings().stream().filter(issue -> !lacksType(issue, withoutType)).toList();
        return new Outcome(new TrialResult(result.check(), certain), Set.of(), result.findings().size() - certain.size());
    }

    private void addImports(Graph data, HealthScanOptions options) {
        for (Path file : imports.found()) {
            Graph imported = ModelFactory.createDefaultModel().getGraph();
            try (ReadableOntology readable = ReadableOntology.of(file)) {
                HealthShaclTrial.loadFile(ReadableOntology.triplesOf(readable, file), imported, options.deadlineNanos());
                if (data.size() + imported.size() > HealthShaclTrial.DATA_ROWS) throw new TrialLimit("SHACL_DATA_LIMIT");
                imported.find().forEachRemaining(data::add);
            } catch (IOException | RuntimeException e) {
                HealthShaclTrial.checkTime(options.deadlineNanos());
                System.err.println(file.getFileName() + " was left out of the rule check: " + e.getMessage());
                complete = false;
            } finally {
                imported.close();
            }
        }
    }

    private static Set<String> withoutType(List<Issue> findings, Graph data) {
        Set<String> typed = new HashSet<>();
        data.find(Node.ANY, RDF.type.asNode(), Node.ANY).forEachRemaining(triple -> {
            if (triple.getSubject().isURI()) typed.add(NodeFmtLib.strNT(triple.getSubject()));
        });
        Set<String> without = new HashSet<>();
        for (Issue issue : findings) {
            String value = issue.shacl().value();
            if (TYPE_CHECK.equals(issue.shacl().constraint()) && value != null && value.startsWith("<") && !typed.contains(value)) without.add(value);
        }
        return without;
    }

    static boolean lacksType(Issue issue, Set<String> withoutType) {
        return TYPE_CHECK.equals(issue.shacl().constraint()) && withoutType.contains(issue.shacl().value());
    }

    private static Set<Node> subjects(Graph data) {
        Set<Node> subjects = new HashSet<>();
        data.find().forEachRemaining(triple -> subjects.add(triple.getSubject()));
        return subjects;
    }

    private static boolean describes(Graph data, Node node) {
        return !node.isLiteral() && data.contains(node, Node.ANY, Node.ANY);
    }
}
