package self.research.ontology.owlEditor.util;

import org.eclipse.rdf4j.model.BNode;
import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFHandler;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;
import org.eclipse.rdf4j.rio.helpers.BasicWriterSettings;
import org.eclipse.rdf4j.rio.helpers.RDFHandlerWrapper;
import org.eclipse.rdf4j.rio.helpers.XMLParserSettings;
import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyCreationException;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.semanticweb.owlapi.model.SWRLRule;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.Objects;

public final class NamedSwrlRules {
    private static final SimpleValueFactory FACTORY = SimpleValueFactory.getInstance();
    private static final String SWRL = "http://www.w3.org/2003/11/swrl#";
    private static final IRI IMP = FACTORY.createIRI(SWRL, "Imp");
    private static final IRI BODY = FACTORY.createIRI(SWRL, "body");
    private static final IRI HEAD = FACTORY.createIRI(SWRL, "head");
    private static final IRI SOURCE = FACTORY.createIRI("http://ontocode.org/ns#sourceRuleIRI");

    private static final Set<String> FLAGS = Set.of("http://ontocode.org/ns#enabled",
            "http://swrl.stanford.edu/ontologies/3.3/swrla.owl#isRuleEnabled");
    private static final Set<String> METADATA = Set.of("http://ontocode.org/ns#category", "http://ontocode.org/ns#ruleId",
            SOURCE.stringValue());

    private NamedSwrlRules() {}

    public static OWLOntology load(OWLOntologyManager manager, Path file)
            throws IOException, OWLOntologyCreationException {
        var before = Files.readAttributes(file, BasicFileAttributes.class);
        var original = manager.loadOntologyFromOntologyDocument(SharedFileDocumentSource.of(file));
        if (original.getAxiomCount(AxiomType.SWRL_RULE) == 0) {
            return original;
        }
        boolean detached = original.axioms(AxiomType.ANNOTATION_ASSERTION).anyMatch(a ->
                a.getSubject().isAnonymous() && FLAGS.contains(a.getProperty().getIRI().toString()));
        var format = manager.getOntologyFormat(original);
        RDFFormat syntax = switch (format.getKey()) {
            case "Turtle", "Rio Turtle" -> RDFFormat.TURTLE;
            case "RDF/XML Syntax", "RDF/XML", "Rio RDF/XML" -> RDFFormat.RDFXML;
            case "N-Triples", "Rio N-Triples" -> RDFFormat.NTRIPLES;
            default -> null;
        };
        if (syntax == null) {
            return original;
        }
        if (syntax.equals(RDFFormat.TURTLE) && !detached && original.axioms(AxiomType.SWRL_RULE).noneMatch(rule ->
                rule.getBody().isEmpty() && rule.getHead().isEmpty())) {
            return original;
        }
        Map<String, Rule> rules = new HashMap<>();
        Set<IRI> metadata = new HashSet<>();
        parse(file, syntax, new AbstractRDFHandler() {
            @Override
            public void handleStatement(Statement s) {
                if (s.getSubject() instanceof IRI id && RDF.TYPE.equals(s.getPredicate()) && IMP.equals(s.getObject())) {
                    rules.computeIfAbsent(id.stringValue(), key -> new Rule());
                } else if (FLAGS.contains(s.getPredicate().stringValue()) || METADATA.contains(s.getPredicate().stringValue())) {
                    metadata.add(s.getPredicate());
                }
            }
        });
        if (!detached && rules.isEmpty()) {
            return original;
        }
        if (!rules.isEmpty()) {
            metadata.add(SOURCE);
        }
        var document = manager.getOntologyDocumentIRI(original);
        Path temporary = Files.createTempFile("ontocode-swrl-", ".ttl");
        try {
            rewrite(file, syntax, temporary, rules, metadata, original);
            var after = Files.readAttributes(file, BasicFileAttributes.class);
            if (before.size() != after.size() || !before.lastModifiedTime().equals(after.lastModifiedTime())
                    || !Objects.equals(before.fileKey(), after.fileKey())) {
                throw new IOException("The ontology changed while reading its rules. Please reopen it.");
            }
            manager.removeOntology(original);
            var recovered = manager.loadOntologyFromOntologyDocument(SharedFileDocumentSource.of(temporary));
            if (recovered.axioms(AxiomType.ANNOTATION_ASSERTION).anyMatch(a ->
                    a.getSubject().isAnonymous() && FLAGS.contains(a.getProperty().getIRI().toString()))) {
                throw new IOException("A SWRL rule's enabled flag could not be verified.");
            }
            for (var rule : recovered.getAxioms(AxiomType.SWRL_RULE)) {
                verify(rule, rules);
            }
            if (!rules.isEmpty()) {
                throw new IOException("A named SWRL rule could not be read completely.");
            }
            manager.setOntologyDocumentIRI(recovered, document);
            manager.setOntologyFormat(recovered, format);
            return recovered;
        } finally {
            Files.deleteIfExists(temporary);
        }
    }

    private static void parse(Path file, RDFFormat syntax, RDFHandler handler) throws IOException {
        var parser = Rio.createParser(syntax);
        parser.getParserConfig().set(XMLParserSettings.SECURE_PROCESSING, true);
        parser.getParserConfig().set(XMLParserSettings.LOAD_EXTERNAL_DTD, false);
        parser.getParserConfig().set(XMLParserSettings.EXTERNAL_GENERAL_ENTITIES, false);
        parser.getParserConfig().set(XMLParserSettings.EXTERNAL_PARAMETER_ENTITIES, false);
        parser.setRDFHandler(handler);
        try (var input = Files.newInputStream(file)) {
            parser.parse(input, file.toUri().toString());
        }
    }

    private static void rewrite(Path file, RDFFormat syntax, Path target, Map<String, Rule> rules,
                                Set<IRI> metadata, OWLOntology original) throws IOException {
        try (var output = Files.newOutputStream(target)) {
            var writer = Rio.createWriter(RDFFormat.TURTLE, output);
            writer.getWriterConfig().set(BasicWriterSettings.PRETTY_PRINT, false);
            writer.getWriterConfig().set(BasicWriterSettings.INLINE_BLANK_NODES, false);
            parse(file, syntax, new RDFHandlerWrapper(writer) {
                @Override
                public void startRDF() {
                    super.startRDF();
                    for (var property : metadata) {
                        super.handleStatement(FACTORY.createStatement(property, RDF.TYPE, OWL.ANNOTATIONPROPERTY));
                    }
                }

                @Override
                public void handleStatement(Statement s) {
                    var rule = s.getSubject() instanceof IRI ? rules.get(s.getSubject().stringValue()) : null;
                    var p = s.getPredicate();
                    if (rule == null || (RDF.TYPE.equals(p) && !IMP.equals(s.getObject()))) {
                        super.handleStatement(s);
                        return;
                    }
                    if (RDF.TYPE.equals(p)) {
                        super.handleStatement(FACTORY.createStatement(rule.node, SOURCE,
                                FACTORY.createLiteral(s.getSubject().stringValue())));
                    } else if (BODY.equals(p)) {
                        rule.body = required(rule.body, s);
                    } else if (HEAD.equals(p)) {
                        rule.head = required(rule.head, s);
                    } else if (!metadata.contains(p)) {
                        var iri = org.semanticweb.owlapi.model.IRI.create(p.stringValue());
                        if (original.containsObjectPropertyInSignature(iri) || original.containsDataPropertyInSignature(iri)) {
                            super.handleStatement(s);
                            return;
                        }
                    }
                    super.handleStatement(FACTORY.createStatement(rule.node, p, s.getObject()));
                }
            });
        }
    }

    private static boolean required(boolean present, Statement statement) {
        if (present || !statement.getObject().isResource() || RDF.NIL.equals(statement.getObject())) {
            throw new IllegalArgumentException("A named SWRL rule has an ambiguous or empty body or head.");
        }
        return true;
    }

    private static void verify(SWRLRule rule, Map<String, Rule> pending) throws IOException {
        for (var annotation : rule.getAnnotations()) {
            if (SOURCE.stringValue().equals(annotation.getProperty().getIRI().toString())
                    && annotation.getValue().asLiteral().isPresent()) {
                String name = annotation.getValue().asLiteral().orElseThrow().getLiteral();
                Rule source = pending.remove(name);
                if (source != null && (!source.body || !source.head || rule.getBody().isEmpty() || rule.getHead().isEmpty())) {
                    throw new IOException("A named SWRL rule is missing its body or head.");
                }
            }
        }
    }

    private static final class Rule {
        private final BNode node = FACTORY.createBNode();
        private boolean body;
        private boolean head;
    }
}
