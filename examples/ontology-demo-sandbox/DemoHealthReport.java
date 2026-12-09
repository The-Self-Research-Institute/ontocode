import java.nio.file.Files;
import java.nio.file.Path;

import org.apache.jena.graph.NodeFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFDataMgr;
import org.apache.jena.shacl.Shapes;
import org.apache.jena.shacl.ShaclValidator;
import org.apache.jena.sparql.path.P_Link;

/** Checks at image build time that the demo file has exactly one planted SHACL issue. */
public final class DemoHealthReport {
    private static final String RESEARCH = "http://example.org/research#";

    public static void main(String[] args) throws Exception {
        var graph = RDFDataMgr.loadGraph(args[0]);
        var shapes = Shapes.parse(RDFDataMgr.loadGraph(args[1]));
        var report = ShaclValidator.get().validate(shapes, graph);
        if (report.getEntries().size() != 1) {
            throw new IllegalStateException("The demo file must contain exactly one SHACL issue.");
        }
        var issue = report.getEntries().iterator().next();
        if (!NodeFactory.createURI(RESEARCH + "Paper14").equals(issue.focusNode())
                || !new P_Link(NodeFactory.createURI(RESEARCH + "hasYear")).equals(issue.resultPath())) {
            throw new IllegalStateException("The SHACL issue must identify Paper14 and its year.");
        }
        var output = Files.createDirectories(Path.of(args[2]));
        try (var stream = Files.newOutputStream(output.resolve("validation-report.ttl"))) {
            RDFDataMgr.write(stream, report.getModel(), Lang.TURTLE);
        }
    }
}
