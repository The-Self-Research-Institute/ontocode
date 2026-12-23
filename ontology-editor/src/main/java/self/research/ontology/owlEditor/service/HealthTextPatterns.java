package self.research.ontology.owlEditor.service;

import com.google.re2j.Pattern;
import com.google.re2j.PatternSyntaxException;
import org.apache.jena.graph.Graph;
import org.apache.jena.graph.Node;
import org.apache.jena.graph.NodeFactory;
import org.apache.jena.shacl.Shapes;
import org.apache.jena.shacl.engine.ValidationContext;
import org.apache.jena.shacl.engine.constraint.PatternConstraint;
import org.apache.jena.shacl.parser.Constraint;
import org.apache.jena.shacl.validation.ReportItem;
import org.apache.jena.sparql.expr.nodevalue.NodeFunctions;
import self.research.ontology.owlEditor.service.HealthShaclTrial.TrialLimit;
import self.research.ontology.owlEditor.util.DeadlineCharSequence;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

final class HealthTextPatterns {
    static final String FEATURE = "sh:pattern ";
    static final int MAX_CHARS = 1_000;
    static final int MAX_STEPS = 2_000;
    static final int MAX_TOTAL_STEPS = 10_000;
    static final long MAX_FOLDED = 1_000_000;
    private static final int VALUE_SHOWN = 200;
    private static final int SHOWN = 80;
    private static final Node PATTERN = NodeFactory.createURI(HealthShaclTrial.SH + "pattern");
    private static final Node FLAGS = NodeFactory.createURI(HealthShaclTrial.SH + "flags");

    private HealthTextPatterns() {}

    static void check(Graph shapes) {
        long total = 0;
        long folded = 0;
        for (var triple : shapes.find(Node.ANY, PATTERN, Node.ANY).toList()) {
            if (!triple.getObject().isLiteral()) continue;
            String text = triple.getObject().getLiteralLexicalForm();
            List<String> flags = new ArrayList<>();
            shapes.find(triple.getSubject(), FLAGS, Node.ANY).forEachRemaining(t -> {
                if (t.getObject().isLiteral()) flags.add(t.getObject().getLiteralLexicalForm());
            });
            if (flags.size() > 1) throw new TrialLimit("SHAPES_UNSUPPORTED", "more than one sh:flags value on a shape");
            String flag = flags.isEmpty() ? null : flags.get(0);
            if (!readable(text, flag)) continue;
            var safe = read(text, flag);
            total += safe.steps() + safe.members();
            folded += ignoresCase(safe, flag) ? safe.folded() : 0;
            if (folded > MAX_FOLDED || total > MAX_TOTAL_STEPS) throw unsupported(text);
            compile(text, flag);
        }
    }

    static Shapes parse(Graph graph, long deadline) {
        Shapes parsed = Shapes.parse(graph);
        for (Node subject : graph.find(Node.ANY, PATTERN, Node.ANY).mapWith(t -> t.getSubject()).toSet()) {
            var shape = parsed.getShape(subject);
            if (shape == null) continue;
            Collection<Constraint> constraints = shape.getConstraints();
            List<Constraint> safe = new ArrayList<>(constraints.size());
            for (Constraint constraint : constraints) {
                safe.add(constraint instanceof PatternConstraint text ? new SafePattern(text, deadline) : constraint);
            }
            constraints.clear();
            constraints.addAll(safe);
        }
        return parsed;
    }

    private static boolean readable(String text, String flags) {
        try {
            new PatternConstraint(text, flags);
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static HealthPatternReader.Safe read(String text, String flags) {
        if (text.length() > MAX_CHARS) throw unsupported(text);
        try {
            var safe = literal(flags) ? HealthPatternReader.literal(text, MAX_STEPS)
                    : HealthPatternReader.read(text, MAX_STEPS);
            if (ignoresCase(safe, flags) && (safe.foldLoops() || safe.folded() > MAX_FOLDED)) throw unsupported(text);
            return safe;
        } catch (HealthPatternReader.Refused e) {
            throw unsupported(text);
        }
    }

    private static boolean ignoresCase(HealthPatternReader.Safe safe, String flags) {
        return safe.ignoresCase() || flags != null && flags.contains("i");
    }

    private static Pattern compile(String text, String flags) {
        try {
            Pattern compiled = Pattern.compile(read(text, flags).text(), mask(text, flags));
            if (compiled.programSize() > 2 * MAX_STEPS) throw unsupported(text);
            return compiled;
        } catch (PatternSyntaxException e) {
            throw unsupported(text);
        }
    }

    private static boolean literal(String flags) {
        return flags != null && flags.contains("q");
    }

    private static int mask(String text, String flags) {
        int mask = 0;
        for (char flag : (flags == null ? "" : flags).toCharArray()) {
            switch (flag) {
                case 'i' -> mask |= Pattern.CASE_INSENSITIVE;
                case 'm' -> mask |= Pattern.MULTILINE;
                case 's' -> mask |= Pattern.DOTALL;
                case 'q' -> { }
                default -> throw unsupported(text);
            }
        }
        return mask;
    }

    private static TrialLimit unsupported(String text) {
        String clean = text.replaceAll("\\p{Cntrl}", " ");
        return new TrialLimit("SHAPES_UNSUPPORTED",
                FEATURE + shown(clean, SHOWN));
    }

    private static String shown(String text, int limit) {
        return text.length() > limit ? text.substring(0, limit) + "…" : text;
    }

    private static String written(PatternConstraint original) {
        String text = original.getPattern();
        return literal(original.getFlagsStr())
                ? text.substring(2, text.length() - 2).replace("\\E\\\\E\\Q", "\\E") : text;
    }

    private static final class SafePattern extends PatternConstraint {
        private final Pattern safe;
        private final long deadline;

        SafePattern(PatternConstraint original, long deadline) {
            super(written(original), original.getFlagsStr());
            HealthShaclTrial.checkTime(deadline);
            this.safe = compile(written(original), original.getFlagsStr());
            this.deadline = deadline;
        }

        @Override
        protected ReportItem validate(ValidationContext context, Node node) {
            if (node.isBlank()) return super.validate(context, node);
            HealthShaclTrial.checkTime(deadline);
            String value = NodeFunctions.str(node);
            var timed = new DeadlineCharSequence(value, deadline, () -> new TrialLimit("DEADLINE"));
            return safe.matcher(timed).find() ? null
                    : new ReportItem(this + ": Does not match: '" + shown(value, VALUE_SHOWN) + "'", node);
        }
    }
}
