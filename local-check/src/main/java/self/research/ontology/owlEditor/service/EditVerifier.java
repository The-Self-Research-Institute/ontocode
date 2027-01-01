package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.BNode;
import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.ValueFactory;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;
import org.eclipse.rdf4j.rio.helpers.BasicParserSettings;
import org.eclipse.rdf4j.rio.helpers.XMLParserSettings;
import self.research.ontology.common.owl.SafeRdfParsing;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;

final class EditVerifier {

    static final String OK = "OK";
    private static final ValueFactory VALUES = SimpleValueFactory.getInstance();
    private static final String BASE = "http://base.example/";
    private static final String LABEL_PREFIX = "rdfs http://www.w3.org/2000/01/rdf-schema#";
    private static final String GENERATED_PREFIX = "ns0 ";

    private EditVerifier() {
    }

    record Edit(String action, IRI subject, IRI predicate, String kind, String text, String language,
                String datatype, String replacement) {

        static Edit of(List<String> fields) {
            IRI predicate = fields.get(2).isEmpty() ? null : VALUES.createIRI(fields.get(2));
            return new Edit(fields.get(0), VALUES.createIRI(fields.get(1)), predicate, fields.get(3),
                    fields.get(4), fields.get(5), fields.get(6), fields.get(7));
        }

        Statement statement() {
            return VALUES.createStatement(subject, predicate, kind.equals("iri") ? VALUES.createIRI(text) : literal(text));
        }

        Statement replaced() {
            return VALUES.createStatement(subject, predicate, literal(replacement));
        }

        private Value literal(String words) {
            if (!language.isEmpty()) return VALUES.createLiteral(words, language);
            return datatype.isEmpty() ? VALUES.createLiteral(words) : VALUES.createLiteral(words, VALUES.createIRI(datatype));
        }
    }

    private record Content(List<Statement> statements, List<String> prefixes) {
    }

    static String verify(byte[] input, String[] args) {
        int split = 0;
        while (split < input.length && input[split] != 0) split++;
        if (split == input.length) return "WRONG no second text";
        RDFFormat format = args[0].equals("xml") ? RDFFormat.RDFXML : RDFFormat.TURTLE;
        try {
            Content before = read(Arrays.copyOfRange(input, 0, split), format);
            Content after = read(Arrays.copyOfRange(input, split + 1, input.length), format);
            return compare(before, after, Edit.of(Arrays.asList(args).subList(1, 9)));
        } catch (IOException | RuntimeException e) {
            return "WRONG not readable: " + SyntaxMistake.firstLine(String.valueOf(e.getMessage()));
        }
    }

    private static String compare(Content before, Content after, Edit edit) {
        String prefixes = comparePrefixes(before.prefixes(), after.prefixes(), edit.action().startsWith("add"));
        if (!prefixes.equals(OK)) return prefixes;
        List<String> now = normal(after.statements());
        return switch (edit.action()) {
            case "add" -> added(before.statements(), now, edit);
            case "add-labels" -> labelled(before.statements(), now, edit);
            case "remove", "change" -> replaced(before.statements(), now, edit);
            case "split" -> difference(normal(split(before.statements(), edit)), now);
            case "rename" -> difference(normal(renamed(before.statements(), edit)), now);
            default -> "WRONG unknown action";
        };
    }

    private static String comparePrefixes(List<String> before, List<String> after, boolean mayAdd) {
        List<String> left = new ArrayList<>(after);
        before.forEach(left::remove);
        if (after.size() - left.size() != before.size()) return "WRONG a prefix is gone";
        boolean expected = left.isEmpty() || mayAdd && left.size() == 1
                && (left.getFirst().equals(LABEL_PREFIX) || left.getFirst().startsWith(GENERATED_PREFIX));
        return expected ? OK : "WRONG prefixes changed";
    }

    private static String added(List<Statement> before, List<String> after, Edit edit) {
        List<String> old = normal(before);
        int same = 0;
        while (same < old.size() && same < after.size() && old.get(same).equals(after.get(same))) same++;
        List<Statement> wanted = new ArrayList<>(before);
        wanted.add(same, edit.statement());
        return difference(normal(wanted), after);
    }

    private static String labelled(List<Statement> before, List<String> after, Edit edit) {
        String[] fields = edit.replacement().split("\u0001", -1);
        if (fields.length % 2 != 0) return "WRONG labels without names";
        List<Statement> wanted = new ArrayList<>(before);
        for (int i = 0; i < fields.length; i += 2) {
            Value label = edit.language().isEmpty() ? VALUES.createLiteral(fields[i + 1])
                    : VALUES.createLiteral(fields[i + 1], edit.language());
            wanted.add(VALUES.createStatement(VALUES.createIRI(fields[i]), edit.predicate(), label));
        }
        return difference(normal(wanted).stream().sorted().toList(), after.stream().sorted().toList());
    }

    private static String replaced(List<Statement> before, List<String> after, Edit edit) {
        String result = "WRONG the old statement was not in the file";
        for (int i = 0; i < before.size(); i++) {
            if (!before.get(i).equals(edit.statement())) continue;
            List<Statement> wanted = new ArrayList<>(before);
            if (edit.action().equals("remove")) wanted.remove(i);
            else wanted.set(i, edit.replaced());
            result = difference(normal(wanted), after);
            if (result.equals(OK)) return result;
        }
        return result;
    }

    private static List<Statement> split(List<Statement> statements, Edit edit) {
        List<IRI> predicates = Arrays.stream(edit.replacement().split(" ")).map(VALUES::createIRI).toList();
        return statements.stream().flatMap(s -> s.getPredicate().equals(edit.subject())
                ? predicates.stream().map(predicate -> VALUES.createStatement(s.getSubject(), predicate, s.getObject()))
                : java.util.stream.Stream.of(s)).toList();
    }

    private static List<Statement> renamed(List<Statement> statements, Edit edit) {
        IRI name = VALUES.createIRI(edit.replacement());
        UnaryOperator<Value> rename = value -> value.equals(edit.subject()) ? name : value;
        return statements.stream().map(s -> VALUES.createStatement(
                (org.eclipse.rdf4j.model.Resource) rename.apply(s.getSubject()),
                (IRI) rename.apply(s.getPredicate()), rename.apply(s.getObject()))).toList();
    }

    private static List<String> normal(List<Statement> statements) {
        Map<BNode, Integer> numbers = new HashMap<>();
        List<String> lines = new ArrayList<>(statements.size());
        for (Statement s : statements) {
            lines.add(normal(s.getSubject(), numbers) + " " + s.getPredicate() + " " + normal(s.getObject(), numbers));
        }
        return lines;
    }

    private static String normal(Value value, Map<BNode, Integer> numbers) {
        if (!(value instanceof BNode node)) return value.toString();
        Integer number = numbers.computeIfAbsent(node, unseen -> numbers.size());
        return "_" + number;
    }

    private static String difference(List<String> wanted, List<String> got) {
        if (wanted.size() != got.size()) return "WRONG expected " + wanted.size() + " statements, got " + got.size();
        for (int i = 0; i < wanted.size(); i++) {
            if (!wanted.get(i).equals(got.get(i))) return "WRONG at statement " + i;
        }
        return OK;
    }

    private static Content read(byte[] text, RDFFormat format) throws IOException {
        Content content = new Content(new ArrayList<>(), new ArrayList<>());
        RDFParser parser = tolerant(SafeRdfParsing.secure(Rio.createParser(format)));
        parser.setRDFHandler(new AbstractRDFHandler() {
            @Override
            public void handleNamespace(String prefix, String uri) {
                content.prefixes().add(prefix + " " + uri);
            }

            @Override
            public void handleStatement(Statement statement) {
                content.statements().add(statement);
            }
        });
        parser.parse(new ByteArrayInputStream(text), BASE);
        return content;
    }

    private static RDFParser tolerant(RDFParser parser) {
        parser.getParserConfig()
                .set(BasicParserSettings.VERIFY_URI_SYNTAX, false)
                .set(BasicParserSettings.VERIFY_LANGUAGE_TAGS, false)
                .set(BasicParserSettings.VERIFY_DATATYPE_VALUES, false)
                .set(BasicParserSettings.FAIL_ON_UNKNOWN_DATATYPES, false)
                .set(XMLParserSettings.FAIL_ON_NON_STANDARD_ATTRIBUTES, false)
                .set(XMLParserSettings.FAIL_ON_DUPLICATE_RDF_ID, false)
                .set(XMLParserSettings.FAIL_ON_INVALID_NCNAME, false)
                .set(XMLParserSettings.FAIL_ON_INVALID_QNAME, false);
        return parser;
    }
}
