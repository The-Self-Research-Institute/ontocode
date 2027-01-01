package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.model.vocabulary.RDFS;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.RDFWriter;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.BasicWriterSettings;
import org.eclipse.rdf4j.rio.helpers.StatementCollector;

import java.io.IOException;
import java.io.InputStream;
import java.io.StringWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;

record RuleText(String text, List<String> missing) {

    private static final Set<String> TARGETS = Set.of("target", "targetClass", "targetNode", "targetObjectsOf", "targetSubjectsOf");

    static RuleText of(CheckedCopy rules) throws IOException {
        String text = Files.readString(rules.file());
        try (ReadableOntology readable = ReadableOntology.of(rules.file())) {
            ImportedFiles imports = ImportedFiles.of(readable, rules);
            if (imports.found().isEmpty() && imports.missing().isEmpty()) return new RuleText(text, List.of());
            return new RuleText(joined(rules.file(), imports.found()), imports.missing());
        } catch (IOException | RuntimeException e) {
            return new RuleText(text, List.of());
        }
    }

    private static String joined(Path own, List<Path> imported) throws IOException {
        StringWriter text = new StringWriter();
        RDFWriter writer = Rio.createWriter(RDFFormat.TURTLE, text);
        writer.set(BasicWriterSettings.INLINE_BLANK_NODES, false);
        writer.startRDF();
        copy(statementsOf(own), writer, false);
        for (Path file : imported) {
            StatementCollector statements = statementsOf(file);
            if (statements.getStatements().stream().anyMatch(RuleText::usesShacl)) copy(statements, writer, true);
        }
        writer.endRDF();
        return text.toString();
    }

    private static void copy(StatementCollector from, RDFWriter writer, boolean withoutTargets) {
        from.getNamespaces().forEach(writer::handleNamespace);
        for (Statement statement : from.getStatements()) {
            if (statement.getPredicate().equals(OWL.IMPORTS) || (withoutTargets && isTarget(statement))) continue;
            writer.handleStatement(statement);
        }
    }

    private static StatementCollector statementsOf(Path file) throws IOException {
        try (ReadableOntology readable = ReadableOntology.of(file)) {
            Path triples = ReadableOntology.triplesOf(readable, file);
            RDFFormat format = Rio.getParserFormatForFileName(triples.getFileName().toString()).orElse(RDFFormat.RDFXML);
            RDFParser parser = Rio.createParser(format);
            StatementCollector statements = new StatementCollector();
            parser.setRDFHandler(statements);
            try (InputStream in = Files.newInputStream(triples)) {
                parser.parse(in, file.toUri().toString());
            }
            return statements;
        }
    }

    private static boolean usesShacl(Statement statement) {
        return statement.getPredicate().stringValue().startsWith(HealthShaclTrial.SH)
                || (statement.getObject().isIRI() && statement.getObject().stringValue().startsWith(HealthShaclTrial.SH));
    }

    private static boolean isTarget(Statement statement) {
        String predicate = statement.getPredicate().stringValue();
        boolean names = predicate.startsWith(HealthShaclTrial.SH) && TARGETS.contains(predicate.substring(HealthShaclTrial.SH.length()));
        return names || (statement.getPredicate().equals(RDF.TYPE)
                && (statement.getObject().equals(RDFS.CLASS) || statement.getObject().equals(OWL.CLASS)));
    }
}
