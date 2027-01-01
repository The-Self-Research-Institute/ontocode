package self.research.ontology.owlEditor.util;

import org.eclipse.rdf4j.rio.RDFFormat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class ImportFailureExplainer {

    private static final long MAX_BYTES = 100L * 1024 * 1024;
    private static final int MAX_ISSUES = 3;
    private static final Duration TIMEOUT = Duration.ofSeconds(10);
    private static final Set<RDFFormat> LINE_BASED =
            Set.of(RDFFormat.TURTLE, RDFFormat.TRIG, RDFFormat.NTRIPLES, RDFFormat.NQUADS, RDFFormat.N3);
    private static final Pattern UNDECLARED = Pattern.compile("Namespace prefix '([^']*)' used but not defined");
    private static final Map<String, String> KNOWN = Map.ofEntries(
            Map.entry("rdf", "http://www.w3.org/1999/02/22-rdf-syntax-ns#"),
            Map.entry("rdfs", "http://www.w3.org/2000/01/rdf-schema#"),
            Map.entry("owl", "http://www.w3.org/2002/07/owl#"),
            Map.entry("xsd", "http://www.w3.org/2001/XMLSchema#"),
            Map.entry("dc", "http://purl.org/dc/elements/1.1/"),
            Map.entry("dcterms", "http://purl.org/dc/terms/"),
            Map.entry("skos", "http://www.w3.org/2004/02/skos/core#"),
            Map.entry("foaf", "http://xmlns.com/foaf/0.1/"),
            Map.entry("prov", "http://www.w3.org/ns/prov#"),
            Map.entry("bibo", "http://purl.org/ontology/bibo/"));

    private ImportFailureExplainer() {
    }

    public static String explain(Path file, RDFFormat format, String original) {
        if (file == null || format == null || !LINE_BASED.contains(format)) {
            return original;
        }
        try {
            if (!Files.isRegularFile(file) || Files.size(file) > MAX_BYTES) {
                return original;
            }
            RdfSourceDiagnostics.Result result =
                    RdfSourceDiagnostics.collect(file, format, line -> true, MAX_ISSUES, TIMEOUT);
            for (RdfSourceDiagnostics.Issue issue : result.issues()) {
                if (issue.level() != RdfSourceDiagnostics.Level.WARNING && issue.line() > 0) {
                    return describe(issue);
                }
            }
        } catch (IOException | RuntimeException e) {
            return original;
        }
        return original;
    }

    private static String describe(RdfSourceDiagnostics.Issue issue) {
        return "Line " + issue.line() + ": " + advice(issue);
    }

    public static String advice(RdfSourceDiagnostics.Issue issue) {
        Matcher undeclared = UNDECLARED.matcher(issue.message());
        if (undeclared.find()) {
            String prefix = undeclared.group(1);
            String namespace = KNOWN.containsKey(prefix) ? "<" + KNOWN.get(prefix) + ">" : "<namespace IRI>";
            return "the prefix '" + prefix + ":' is used but never declared. "
                    + "Add this near the top of the file: @prefix " + prefix + ": " + namespace + " .";
        }
        return issue.message();
    }
}
