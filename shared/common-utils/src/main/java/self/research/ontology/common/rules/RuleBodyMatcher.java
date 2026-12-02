package self.research.ontology.common.rules;

import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLClass;
import org.semanticweb.owlapi.model.OWLClassAssertionAxiom;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLDataProperty;
import org.semanticweb.owlapi.model.OWLDataPropertyAssertionAxiom;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.semanticweb.owlapi.model.OWLNamedIndividual;
import org.semanticweb.owlapi.model.OWLObject;
import org.semanticweb.owlapi.model.OWLObjectProperty;
import org.semanticweb.owlapi.model.OWLObjectPropertyAssertionAxiom;
import org.semanticweb.owlapi.model.SWRLArgument;
import org.semanticweb.owlapi.model.SWRLAtom;
import org.semanticweb.owlapi.model.SWRLBuiltInAtom;
import org.semanticweb.owlapi.model.SWRLClassAtom;
import org.semanticweb.owlapi.model.SWRLDataPropertyAtom;
import org.semanticweb.owlapi.model.SWRLIndividualArgument;
import org.semanticweb.owlapi.model.SWRLLiteralArgument;
import org.semanticweb.owlapi.model.SWRLObjectPropertyAtom;
import org.semanticweb.owlapi.model.SWRLRule;
import org.semanticweb.owlapi.model.SWRLVariable;

import java.math.BigDecimal;
import java.math.MathContext;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public final class RuleBodyMatcher {

    private static final OWLDataFactory DF = OWLManager.getOWLDataFactory();
    private static final Set<String> COMPARATORS = Set.of("greaterThan", "lessThan", "greaterThanOrEqual",
            "lessThanOrEqual", "equal", "notEqual");
    private static final Set<String> ARITHMETIC = Set.of("add", "subtract", "multiply", "divide");
    private static final Set<String> NUMERIC_TYPES = Set.of("integer", "int", "long", "short", "byte", "decimal",
            "double", "float", "nonNegativeInteger", "positiveInteger", "negativeInteger", "nonPositiveInteger",
            "unsignedInt", "unsignedLong", "unsignedShort", "unsignedByte");

    public static final class Unsupported extends Exception {
        Unsupported(String reason) {
            super(reason);
        }
    }

    public static final class Exhausted extends RuntimeException {
        Exhausted() {
            super("too many combinations to check", null, false, false);
        }
    }

    public record Outcome(int matches, Set<OWLAxiom> conclusions, String stoppedAt, IRI closestIndividual) {
    }

    public static final class Model {
        private final Map<OWLClass, Set<OWLNamedIndividual>> members = new HashMap<>();
        private final Map<OWLObjectProperty, Map<OWLNamedIndividual, Set<OWLNamedIndividual>>> forward = new HashMap<>();
        private final Map<OWLObjectProperty, Map<OWLNamedIndividual, Set<OWLNamedIndividual>>> backward = new HashMap<>();
        private final Map<OWLDataProperty, Map<OWLNamedIndividual, Set<OWLLiteral>>> values = new HashMap<>();
        private final Set<OWLAxiom> facts = new HashSet<>();

        public static Model of(Iterable<? extends OWLAxiom> axioms) {
            Model model = new Model();
            for (OWLAxiom axiom : axioms) {
                model.add(axiom.getAxiomWithoutAnnotations());
            }
            return model;
        }

        public boolean contains(OWLAxiom fact) {
            return facts.contains(fact);
        }

        public int size() {
            return facts.size();
        }

        private void add(OWLAxiom axiom) {
            if (axiom instanceof OWLClassAssertionAxiom a && !a.getClassExpression().isAnonymous() && a.getIndividual().isNamed()) {
                members.computeIfAbsent(a.getClassExpression().asOWLClass(), k -> new LinkedHashSet<>())
                        .add(a.getIndividual().asOWLNamedIndividual());
                facts.add(axiom);
            } else if (axiom instanceof OWLObjectPropertyAssertionAxiom a && !a.getProperty().isAnonymous()
                    && a.getSubject().isNamed() && a.getObject().isNamed()) {
                OWLObjectProperty p = a.getProperty().asOWLObjectProperty();
                OWLNamedIndividual s = a.getSubject().asOWLNamedIndividual();
                OWLNamedIndividual o = a.getObject().asOWLNamedIndividual();
                forward.computeIfAbsent(p, k -> new HashMap<>()).computeIfAbsent(s, k -> new LinkedHashSet<>()).add(o);
                backward.computeIfAbsent(p, k -> new HashMap<>()).computeIfAbsent(o, k -> new LinkedHashSet<>()).add(s);
                facts.add(axiom);
            } else if (axiom instanceof OWLDataPropertyAssertionAxiom a && !a.getProperty().isAnonymous() && a.getSubject().isNamed()) {
                values.computeIfAbsent(a.getProperty().asOWLDataProperty(), k -> new HashMap<>())
                        .computeIfAbsent(a.getSubject().asOWLNamedIndividual(), k -> new LinkedHashSet<>()).add(a.getObject());
                facts.add(axiom);
            }
        }
    }

    private record Var(IRI iri) {
    }

    private enum Kind { CLASS, OBJECT, DATA, BUILT_IN }

    private record Atom(int index, Kind kind, OWLObject predicate, String builtIn, List<Object> args) {
        String text() {
            StringBuilder out = new StringBuilder(kind == Kind.BUILT_IN ? builtIn
                    : shortName(((org.semanticweb.owlapi.model.OWLEntity) predicate).getIRI())).append('(');
            for (int i = 0; i < args.size(); i++) {
                out.append(i > 0 ? ", " : "").append(shown(args.get(i)));
            }
            return out.append(')').toString();
        }
    }

    private final Model model;
    private final long deadline;
    private long budget;
    private List<Atom> body;
    private List<Atom> head;
    private IRI root;
    private int matches;
    private Set<OWLAxiom> conclusions;
    private int bestDepth;
    private Atom bestFailure;
    private IRI bestRoot;

    public RuleBodyMatcher(Model model, long deadlineNanos, long candidateBudget) {
        this.model = model;
        this.deadline = deadlineNanos;
        this.budget = candidateBudget;
    }

    public Outcome run(SWRLRule rule) throws Unsupported {
        body = parse(rule.body().toList(), false);
        head = parse(rule.head().toList(), true);
        requireSafeHead();
        root = rootVariable(body);
        matches = 0;
        conclusions = new LinkedHashSet<>();
        bestDepth = -1;
        bestFailure = null;
        bestRoot = null;
        search(new HashMap<>(), new boolean[body.size()], 0);
        String stoppedAt = matches == 0 && bestFailure != null ? bestFailure.text() : null;
        return new Outcome(matches, conclusions, stoppedAt, matches == 0 ? bestRoot : null);
    }

    private static List<Atom> parse(List<SWRLAtom> atoms, boolean isHead) throws Unsupported {
        List<Atom> out = new ArrayList<>();
        for (SWRLAtom atom : atoms) {
            int index = out.size();
            if (atom instanceof SWRLClassAtom c && !c.getPredicate().isAnonymous()) {
                out.add(new Atom(index, Kind.CLASS, c.getPredicate().asOWLClass(), null, List.of(term(c.getArgument()))));
            } else if (atom instanceof SWRLObjectPropertyAtom o && !o.getPredicate().isAnonymous()) {
                out.add(new Atom(index, Kind.OBJECT, o.getPredicate().asOWLObjectProperty(), null,
                        List.of(term(o.getFirstArgument()), term(o.getSecondArgument()))));
            } else if (atom instanceof SWRLDataPropertyAtom d && !d.getPredicate().isAnonymous()) {
                out.add(new Atom(index, Kind.DATA, d.getPredicate().asOWLDataProperty(), null,
                        List.of(term(d.getFirstArgument()), term(d.getSecondArgument()))));
            } else if (!isHead && atom instanceof SWRLBuiltInAtom b) {
                String name = b.getPredicate().getShortForm();
                if (!COMPARATORS.contains(name) && !ARITHMETIC.contains(name)) {
                    throw new Unsupported("uses the function " + name + ", which this summary cannot check");
                }
                List<Object> args = new ArrayList<>();
                for (SWRLArgument arg : b.getArguments()) {
                    args.add(term(arg));
                }
                if (COMPARATORS.contains(name) ? args.size() != 2 : args.size() < 3) {
                    throw new Unsupported("uses the function " + name + " with an unusual number of values");
                }
                out.add(new Atom(index, Kind.BUILT_IN, b.getPredicate(), name, args));
            } else {
                throw new Unsupported(isHead ? "concludes something other than a class or property fact"
                        : "uses a condition this summary cannot check");
            }
        }
        return out;
    }

    private void requireSafeHead() throws Unsupported {
        Set<IRI> provided = new HashSet<>();
        for (Atom atom : body) {
            if (atom.kind() != Kind.BUILT_IN) {
                atom.args().forEach(arg -> {
                    if (arg instanceof Var v) {
                        provided.add(v.iri());
                    }
                });
            }
        }
        for (Atom atom : head) {
            for (Object arg : atom.args()) {
                if (arg instanceof Var v && !provided.contains(v.iri())) {
                    throw new Unsupported("concludes a value that it computes, which this summary cannot confirm");
                }
            }
        }
    }

    private static Object term(SWRLArgument arg) throws Unsupported {
        if (arg instanceof SWRLVariable v) {
            return new Var(v.getIRI());
        }
        if (arg instanceof SWRLIndividualArgument i && i.getIndividual().isNamed()) {
            return i.getIndividual().asOWLNamedIndividual();
        }
        if (arg instanceof SWRLLiteralArgument l) {
            return l.getLiteral();
        }
        throw new Unsupported("refers to an unnamed individual");
    }

    private static IRI rootVariable(List<Atom> atoms) {
        for (Atom atom : atoms) {
            if (atom.kind() == Kind.BUILT_IN) {
                continue;
            }
            if (atom.args().get(0) instanceof Var v) {
                return v.iri();
            }
            if (atom.kind() == Kind.OBJECT && atom.args().get(1) instanceof Var v) {
                return v.iri();
            }
        }
        return null;
    }

    private void search(Map<IRI, Object> binding, boolean[] done, int depth) throws Unsupported {
        if (System.nanoTime() > deadline) {
            throw new Exhausted();
        }
        Atom next = choose(binding, done);
        if (next == null) {
            matches++;
            for (Atom atom : head) {
                conclusions.add(instantiate(atom, binding));
            }
            return;
        }
        boolean[] nextDone = done.clone();
        nextDone[next.index()] = true;
        boolean extended = false;
        for (Map<IRI, Object> extension : candidates(next, binding)) {
            if (--budget < 0) {
                throw new Exhausted();
            }
            extended = true;
            search(extension, nextDone, depth + 1);
        }
        if (!extended && depth > bestDepth) {
            bestDepth = depth;
            bestFailure = next;
            Object rooted = root == null ? null : binding.get(root);
            bestRoot = rooted instanceof OWLNamedIndividual i ? i.getIRI() : null;
        }
    }

    private Atom choose(Map<IRI, Object> binding, boolean[] done) throws Unsupported {
        Atom best = null;
        int bestScore = -1;
        boolean pendingBuiltIn = false;
        for (Atom atom : body) {
            if (done[atom.index()]) {
                continue;
            }
            if (atom.kind() == Kind.BUILT_IN) {
                if (ready(atom, binding)) {
                    return atom;
                }
                pendingBuiltIn = true;
                continue;
            }
            int score = 0;
            for (Object arg : atom.args()) {
                score += bound(arg, binding) ? 1 : 0;
            }
            if (score > bestScore) {
                best = atom;
                bestScore = score;
            }
        }
        if (best == null && pendingBuiltIn) {
            throw new Unsupported("compares a value that no condition provides");
        }
        return best;
    }

    private static boolean bound(Object arg, Map<IRI, Object> binding) {
        return !(arg instanceof Var v) || binding.containsKey(v.iri());
    }

    private static boolean ready(Atom atom, Map<IRI, Object> binding) {
        int from = ARITHMETIC.contains(atom.builtIn()) ? 1 : 0;
        for (int i = from; i < atom.args().size(); i++) {
            if (!bound(atom.args().get(i), binding)) {
                return false;
            }
        }
        return true;
    }

    private static Object value(Object arg, Map<IRI, Object> binding) {
        return arg instanceof Var v ? binding.get(v.iri()) : arg;
    }

    private List<Map<IRI, Object>> candidates(Atom atom, Map<IRI, Object> binding) throws Unsupported {
        List<Map<IRI, Object>> out = new ArrayList<>();
        Object first = value(atom.args().get(0), binding);
        switch (atom.kind()) {
            case CLASS -> {
                Set<OWLNamedIndividual> found = model.members.getOrDefault((OWLClass) atom.predicate(), Set.of());
                if (first != null) {
                    if (found.contains(first)) {
                        out.add(binding);
                    }
                } else {
                    found.forEach(i -> out.add(extend(binding, atom.args().get(0), i)));
                }
            }
            case OBJECT -> {
                Object second = value(atom.args().get(1), binding);
                OWLObjectProperty p = (OWLObjectProperty) atom.predicate();
                if (first != null) {
                    for (OWLNamedIndividual o : model.forward.getOrDefault(p, Map.of()).getOrDefault(first, Set.of())) {
                        if (second == null || second.equals(o)) {
                            out.add(second == null ? extend(binding, atom.args().get(1), o) : binding);
                        }
                    }
                } else if (second != null) {
                    model.backward.getOrDefault(p, Map.of()).getOrDefault(second, Set.of())
                            .forEach(s -> out.add(extend(binding, atom.args().get(0), s)));
                } else {
                    model.forward.getOrDefault(p, Map.of()).forEach((s, objects) -> objects.forEach(o -> {
                        Map<IRI, Object> next = extend(binding, atom.args().get(0), s);
                        Object target = value(atom.args().get(1), next);
                        if (target == null) {
                            out.add(extend(next, atom.args().get(1), o));
                        } else if (target.equals(o)) {
                            out.add(next);
                        }
                    }));
                }
            }
            case DATA -> {
                Object second = value(atom.args().get(1), binding);
                Map<OWLNamedIndividual, Set<OWLLiteral>> byS = model.values.getOrDefault((OWLDataProperty) atom.predicate(), Map.of());
                Map<OWLNamedIndividual, Set<OWLLiteral>> scope = first != null
                        ? (byS.containsKey(first) ? Map.of((OWLNamedIndividual) first, byS.get(first)) : Map.of()) : byS;
                scope.forEach((s, literals) -> literals.forEach(v -> {
                    if (second == null || sameValue(second, v)) {
                        Map<IRI, Object> next = first == null ? extend(binding, atom.args().get(0), s) : binding;
                        out.add(second == null ? extend(next, atom.args().get(1), v) : next);
                    }
                }));
            }
            case BUILT_IN -> evaluate(atom, binding, out);
        }
        return out;
    }

    private static Map<IRI, Object> extend(Map<IRI, Object> binding, Object arg, Object value) {
        Map<IRI, Object> next = new HashMap<>(binding);
        next.put(((Var) arg).iri(), value);
        return next;
    }

    private void evaluate(Atom atom, Map<IRI, Object> binding, List<Map<IRI, Object>> out) throws Unsupported {
        List<Object> values = new ArrayList<>();
        for (Object arg : atom.args()) {
            values.add(value(arg, binding));
        }
        String name = atom.builtIn();
        if (COMPARATORS.contains(name)) {
            if (compare(name, values.get(0), values.get(1))) {
                out.add(binding);
            }
            return;
        }
        BigDecimal result = null;
        for (int i = 1; i < values.size(); i++) {
            BigDecimal n = values.get(i) instanceof OWLLiteral l ? number(l) : null;
            if (n == null) {
                return;
            }
            if (result == null) {
                result = n;
            } else if ("add".equals(name)) {
                result = result.add(n);
            } else if ("subtract".equals(name)) {
                result = result.subtract(n);
            } else if ("multiply".equals(name)) {
                result = result.multiply(n);
            } else if (n.signum() == 0) {
                return;
            } else {
                result = result.divide(n, MathContext.DECIMAL64);
            }
        }
        if (values.get(0) == null) {
            throw new Unsupported("computes a new value with " + name + ", which this summary cannot confirm");
        }
        BigDecimal expected = values.get(0) instanceof OWLLiteral l ? number(l) : null;
        if (expected != null && result != null && expected.compareTo(result) == 0) {
            out.add(binding);
        }
    }

    private static boolean compare(String name, Object a, Object b) throws Unsupported {
        if (!(a instanceof OWLLiteral x) || !(b instanceof OWLLiteral y)) {
            if ("equal".equals(name) || "notEqual".equals(name)) {
                return "equal".equals(name) == (a != null && a.equals(b));
            }
            throw new Unsupported("compares individuals by order");
        }
        BigDecimal nx = number(x);
        BigDecimal ny = number(y);
        int order;
        if (nx != null && ny != null) {
            order = nx.compareTo(ny);
        } else if (text(x) && text(y)) {
            order = x.getLiteral().compareTo(y.getLiteral());
        } else if ("equal".equals(name) || "notEqual".equals(name)) {
            return "equal".equals(name) == sameValue(x, y);
        } else {
            throw new Unsupported("compares values of type " + x.getDatatype().getIRI().getShortForm() + " by order");
        }
        return switch (name) {
            case "greaterThan" -> order > 0;
            case "lessThan" -> order < 0;
            case "greaterThanOrEqual" -> order >= 0;
            case "lessThanOrEqual" -> order <= 0;
            case "equal" -> order == 0;
            default -> order != 0;
        };
    }

    private static boolean text(OWLLiteral literal) {
        return literal.isRDFPlainLiteral() || literal.getDatatype().isString();
    }

    static BigDecimal number(OWLLiteral literal) {
        if (!NUMERIC_TYPES.contains(literal.getDatatype().getIRI().getShortForm())) {
            return null;
        }
        try {
            return new BigDecimal(literal.getLiteral().trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    static boolean sameValue(Object a, Object b) {
        if (a instanceof OWLLiteral x && b instanceof OWLLiteral y) {
            BigDecimal nx = number(x);
            BigDecimal ny = number(y);
            if (nx != null && ny != null) {
                return nx.compareTo(ny) == 0;
            }
            return x.getLiteral().equals(y.getLiteral()) && x.getLang().equals(y.getLang());
        }
        return a != null && a.equals(b);
    }

    private OWLAxiom instantiate(Atom atom, Map<IRI, Object> binding) {
        Object first = value(atom.args().get(0), binding);
        return switch (atom.kind()) {
            case CLASS -> DF.getOWLClassAssertionAxiom((OWLClass) atom.predicate(), (OWLNamedIndividual) first);
            case OBJECT -> DF.getOWLObjectPropertyAssertionAxiom((OWLObjectProperty) atom.predicate(),
                    (OWLNamedIndividual) first, (OWLNamedIndividual) value(atom.args().get(1), binding));
            default -> DF.getOWLDataPropertyAssertionAxiom((OWLDataProperty) atom.predicate(),
                    (OWLNamedIndividual) first, (OWLLiteral) value(atom.args().get(1), binding));
        };
    }

    private static String shortName(IRI iri) {
        String text = iri.toString();
        int cut = Math.max(text.lastIndexOf('#'), text.lastIndexOf('/'));
        return cut >= 0 && cut < text.length() - 1 ? text.substring(cut + 1) : text;
    }

    private static String shown(Object arg) {
        if (arg instanceof Var v) {
            return "?" + shortName(v.iri());
        }
        if (arg instanceof OWLNamedIndividual i) {
            return shortName(i.getIRI());
        }
        return arg instanceof OWLLiteral l ? l.getLiteral() : String.valueOf(arg);
    }
}
