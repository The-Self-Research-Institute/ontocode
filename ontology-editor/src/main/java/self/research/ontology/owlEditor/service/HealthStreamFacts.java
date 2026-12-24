package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.BNode;
import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.query.QueryInterruptedException;
import org.eclipse.rdf4j.rio.RDFHandlerException;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

final class HealthStreamFacts extends AbstractRDFHandler {

    static final int T_CLASS = 1;
    static final int T_OBJECT = 1 << 1;
    static final int T_DATA = 1 << 2;
    static final int T_ANNOTATION = 1 << 3;
    static final int T_INDIVIDUAL = 1 << 4;
    static final int CLASS_USED = 1 << 5;
    static final int PROPERTY_USED = 1 << 6;
    static final int HAS_LABEL = 1 << 7;
    static final int HAS_PREFERRED = 1 << 8;
    static final int DEPRECATED = 1 << 9;
    static final int TAGGED = 1 << 10;
    static final int UNTAGGED = 1 << 11;
    static final int LABEL_TWICE = 1 << 12;
    static final int PREFERRED_TWICE = 1 << 13;
    static final int ANY_TYPE = T_CLASS | T_OBJECT | T_DATA | T_ANNOTATION | T_INDIVIDUAL;

    private static final String RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    private static final String RDFS = "http://www.w3.org/2000/01/rdf-schema#";
    private static final String OWL = "http://www.w3.org/2002/07/owl#";
    private static final String SKOS_PREFERRED = "http://www.w3.org/2004/02/skos/core#prefLabel";
    private static final int CHECK_EVERY = 4096;

    private static final Map<String, Integer> TYPE_FLAGS = Map.ofEntries(
            Map.entry(OWL + "Class", T_CLASS), Map.entry(OWL + "ObjectProperty", T_OBJECT),
            Map.entry(OWL + "DatatypeProperty", T_DATA), Map.entry(OWL + "AnnotationProperty", T_ANNOTATION),
            Map.entry(OWL + "NamedIndividual", T_INDIVIDUAL),
            Map.entry(OWL + "FunctionalProperty", PROPERTY_USED), Map.entry(OWL + "InverseFunctionalProperty", PROPERTY_USED),
            Map.entry(OWL + "TransitiveProperty", PROPERTY_USED), Map.entry(OWL + "SymmetricProperty", PROPERTY_USED),
            Map.entry(OWL + "AsymmetricProperty", PROPERTY_USED), Map.entry(OWL + "ReflexiveProperty", PROPERTY_USED),
            Map.entry(OWL + "IrreflexiveProperty", PROPERTY_USED));

    private static final Set<String> CLASS_OUT = Set.of(RDFS + "subClassOf", OWL + "equivalentClass", OWL + "disjointWith",
            OWL + "complementOf", OWL + "intersectionOf", OWL + "unionOf", OWL + "disjointUnionOf", OWL + "oneOf");
    private static final Set<String> CLASS_IN = Set.of(RDFS + "subClassOf", OWL + "equivalentClass", OWL + "disjointWith",
            OWL + "complementOf", RDFS + "domain", RDFS + "range", OWL + "someValuesFrom", OWL + "allValuesFrom", OWL + "onClass");
    private static final Set<String> PROPERTY_OUT = Set.of(RDFS + "subPropertyOf", OWL + "equivalentProperty", OWL + "inverseOf",
            OWL + "propertyDisjointWith", RDFS + "domain", RDFS + "range", OWL + "propertyChainAxiom");
    private static final Set<String> PROPERTY_IN = Set.of(RDFS + "subPropertyOf", OWL + "equivalentProperty", OWL + "inverseOf",
            OWL + "propertyDisjointWith", OWL + "onProperty", OWL + "assertionProperty");
    private static final Set<String> CLASS_LIST_OWNERS = Set.of(OWL + "intersectionOf", OWL + "unionOf", OWL + "disjointUnionOf");
    private static final Set<String> PROPERTY_LIST_OWNERS = Set.of(OWL + "propertyChainAxiom", OWL + "hasKey", OWL + "onProperties");
    private static final Set<String> NOT_A_USE = Set.of(OWL + "equivalentClass", OWL + "equivalentProperty", OWL + "sameAs",
            OWL + "inverseOf", OWL + "disjointWith", OWL + "propertyDisjointWith", OWL + "differentFrom", RDFS + "seeAlso",
            RDFS + "isDefinedBy", OWL + "annotatedSource", OWL + "annotatedTarget", OWL + "annotatedProperty");

    static final class TooBig extends RuntimeException {
        TooBig() {
            super(null, null, false, false);
        }
    }

    @FunctionalInterface
    interface Source {
        void read(org.eclipse.rdf4j.rio.RDFHandler handler) throws java.io.IOException;
    }

    static final class Note {
        int flags;
        String label;
        private boolean firstPreferred;
        private String firstLanguage;
        private String firstText;
        private Map<String, String> others;

        boolean has(int flag) {
            return (flags & flag) != 0;
        }
    }

    private final long deadline;
    private final int maxNotes;
    private final int maxEdges;
    private final Source source;
    private final Map<String, Note> notes = new HashMap<>();
    private final Set<String> predicates = new HashSet<>();
    private final Set<String> edges = new HashSet<>();
    private final List<String[]> edgeList = new ArrayList<>();
    private final Set<String> imports = new LinkedHashSet<>();
    private final Links first = new Links();
    private final Links rest = new Links();
    private final List<String> classHeads = new ArrayList<>();
    private final List<String> propertyHeads = new ArrayList<>();
    private final List<String[]> members = new ArrayList<>();
    private final Set<String> disjointClasses = new HashSet<>();
    private final Set<String> disjointProperties = new HashSet<>();
    private Map<String, Set<String>> users;
    private boolean edgesOver;
    private long budget;
    private int tick;
    HealthStructure structure;

    private HealthStreamFacts(Source source, long deadline, int maxNotes, int maxEdges) {
        this.source = source;
        this.deadline = deadline;
        this.maxNotes = maxNotes;
        this.maxEdges = maxEdges;
    }

    static HealthStreamFacts read(Source source, HealthScanOptions options, int maxNotes) throws java.io.IOException {
        var facts = new HealthStreamFacts(source, options.deadlineNanos(), maxNotes, options.maxEdges());
        if (options.picked(HealthStructure.CODE)) facts.structure = new HealthStructure(Math.max(100_000, maxNotes));
        source.read(facts);
        facts.finishLists();
        return facts;
    }

    Map<String, Note> notes() {
        return notes;
    }

    Set<String> predicates() {
        return predicates;
    }

    List<String[]> edgeList() {
        return edgeList;
    }

    boolean edgesOver() {
        return edgesOver;
    }

    Set<String> imports() {
        return imports;
    }

    @Override
    public void handleStatement(Statement statement) throws RDFHandlerException {
        if (++tick % CHECK_EVERY == 0 && System.nanoTime() >= deadline) {
            throw new QueryInterruptedException("Health check deadline");
        }
        Resource subject = statement.getSubject();
        String predicate = statement.getPredicate().stringValue();
        Value object = statement.getObject();
        if (structure != null) structure.accept(subject, predicate, object);
        predicates.add(predicate);
        boolean subjectIri = subject instanceof IRI;
        boolean objectIri = object instanceof IRI;
        if (CLASS_OUT.contains(predicate) && subjectIri) note(subject.stringValue()).flags |= CLASS_USED;
        if (CLASS_IN.contains(predicate) && objectIri) note(object.stringValue()).flags |= CLASS_USED;
        if (PROPERTY_OUT.contains(predicate) && subjectIri) note(subject.stringValue()).flags |= PROPERTY_USED;
        if (PROPERTY_IN.contains(predicate) && objectIri) note(object.stringValue()).flags |= PROPERTY_USED;
        if (CLASS_LIST_OWNERS.contains(predicate) && object instanceof Resource) {
            spend(1);
            classHeads.add(key(object));
        }
        if (PROPERTY_LIST_OWNERS.contains(predicate) && object instanceof Resource) {
            spend(1);
            propertyHeads.add(key(object));
        }
        switch (predicate) {
            case RDFS + "subClassOf" -> edge(subject, object);
            case RDF + "type" -> type(subject, object);
            case RDF + "first" -> {
                if (objectIri) {
                    spend(1);
                    first.add(key(subject), object.stringValue());
                }
            }
            case RDF + "rest" -> {
                if (object instanceof Resource) {
                    spend(1);
                    rest.add(key(subject), key(object));
                }
            }
            case OWL + "members" -> {
                if (object instanceof Resource) {
                    spend(1);
                    members.add(new String[]{key(subject), key(object)});
                }
            }
            case OWL + "imports" -> {
                if (imports.size() <= HealthImportEvidence.MAX_IMPORTS) imports.add(objectIri ? object.stringValue() : "\u0001" + object);
            }
            case OWL + "deprecated" -> {
                if (subjectIri && truthy(object)) note(subject.stringValue()).flags |= DEPRECATED;
            }
            case RDFS + "label" -> label(subject, object, false);
            case SKOS_PREFERRED -> label(subject, object, true);
            default -> {
            }
        }
    }

    private void edge(Resource child, Value parent) {
        if (!(child instanceof IRI) || !(parent instanceof IRI) || edgesOver) return;
        if (!edges.add(child.stringValue() + "\u0000" + parent.stringValue())) return;
        if (edges.size() > maxEdges) {
            edgesOver = true;
            edges.clear();
            edgeList.clear();
            return;
        }
        spend(2);
        edgeList.add(new String[]{child.stringValue(), parent.stringValue()});
    }

    private void type(Resource subject, Value object) {
        if (!(object instanceof IRI)) return;
        String type = object.stringValue();
        note(type).flags |= CLASS_USED;
        Integer flag = TYPE_FLAGS.get(type);
        if (flag != null && subject instanceof IRI) note(subject.stringValue()).flags |= flag;
        if ((OWL + "AllDisjointClasses").equals(type)) disjointClasses.add(key(subject));
        if ((OWL + "AllDisjointProperties").equals(type)) disjointProperties.add(key(subject));
    }

    private void label(Resource subject, Value object, boolean preferred) {
        if (!(object instanceof Literal literal)) return;
        if (!(subject instanceof IRI)) return;
        Note note = note(subject.stringValue());
        note.flags |= preferred ? HAS_PREFERRED : HAS_LABEL;
        String text = literal.getLabel();
        String language = literal.getLanguage().orElse("");
        note.flags |= language.isEmpty() ? UNTAGGED : TAGGED;
        if (note.label == null || text.compareTo(note.label) < 0) note.label = text;
        if (note.firstText == null) {
            note.firstPreferred = preferred;
            note.firstLanguage = language;
            note.firstText = text;
            return;
        }
        if (note.firstPreferred == preferred && note.firstLanguage.equals(language)) {
            if (!note.firstText.equals(text)) twice(note, preferred);
            return;
        }
        if (note.others == null) {
            note.others = new HashMap<>();
            spend(1);
        }
        String slot = (preferred ? "P" : "L") + "\u0000" + language;
        String seen = note.others.putIfAbsent(slot, text);
        if (seen != null && !seen.equals(text)) twice(note, preferred);
    }

    private static void twice(Note note, boolean preferred) {
        note.flags |= preferred ? PREFERRED_TWICE : LABEL_TWICE;
    }

    private static boolean truthy(Value flag) {
        if (flag instanceof BNode) return false;
        String text = flag.stringValue().toLowerCase(Locale.ROOT);
        return "true".equals(text) || "1".equals(text);
    }

    private Note note(String iri) {
        Note note = notes.get(iri);
        if (note == null) {
            spend(1);
            note = new Note();
            notes.put(iri, note);
        }
        return note;
    }

    private void spend(long count) {
        budget += count;
        if (budget > maxNotes) throw new TooBig();
    }

    static String key(Value value) {
        return value instanceof BNode bnode ? "_:" + bnode.getID() : value.stringValue();
    }

    private void finishLists() {
        var seenClass = new HashSet<String>();
        var seenProperty = new HashSet<String>();
        for (String[] member : members) {
            if (disjointClasses.contains(member[0])) classHeads.add(member[1]);
            if (disjointProperties.contains(member[0])) propertyHeads.add(member[1]);
        }
        walk(classHeads, seenClass, CLASS_USED);
        walk(propertyHeads, seenProperty, PROPERTY_USED);
    }

    private void walk(List<String> heads, Set<String> seen, int flag) {
        var pending = new ArrayList<>(heads);
        while (!pending.isEmpty()) {
            String node = pending.remove(pending.size() - 1);
            if (!seen.add(node)) continue;
            for (String entity : first.get(node)) note(entity).flags |= flag;
            pending.addAll(rest.get(node));
        }
    }

    Map<String, Set<String>> usersOfDeprecated() throws java.io.IOException {
        if (users != null) return users;
        var deprecated = new HashSet<String>();
        notes.forEach((iri, note) -> {
            if (note.has(DEPRECATED) && (note.flags & ANY_TYPE) != 0) deprecated.add(iri);
        });
        var found = new HashMap<String, Set<String>>();
        if (!deprecated.isEmpty()) {
            source.read(new UserCollector(deprecated, found));
        }
        users = found;
        return users;
    }

    private final class UserCollector extends AbstractRDFHandler {
        private final Set<String> deprecated;
        private final Map<String, Set<String>> found;
        private int count;

        UserCollector(Set<String> deprecated, Map<String, Set<String>> found) {
            this.deprecated = deprecated;
            this.found = found;
        }

        @Override
        public void handleStatement(Statement statement) throws RDFHandlerException {
            if (++count % CHECK_EVERY == 0 && System.nanoTime() >= deadline) {
                throw new QueryInterruptedException("Health check deadline");
            }
            String predicate = statement.getPredicate().stringValue();
            String user = key(statement.getSubject());
            if (deprecated.contains(predicate) && !user.equals(predicate)) add(predicate, user);
            Value object = statement.getObject();
            if (object instanceof IRI target && deprecated.contains(target.stringValue())
                    && !user.equals(target.stringValue()) && !NOT_A_USE.contains(predicate) && !annotation(predicate)) {
                add(target.stringValue(), user);
            }
        }

        private boolean annotation(String predicate) {
            Note note = notes.get(predicate);
            return note != null && note.has(T_ANNOTATION);
        }

        private void add(String entity, String user) {
            if (found.computeIfAbsent(entity, k -> new HashSet<>()).add(user)) spend(1);
        }
    }

    static final class Links {
        private final Map<String, Object> map = new HashMap<>();

        @SuppressWarnings("unchecked")
        void add(String from, String to) {
            Object existing = map.get(from);
            if (existing == null) {
                map.put(from, to);
            } else if (existing instanceof String text) {
                if (!text.equals(to)) {
                    var many = new ArrayList<String>(2);
                    many.add(text);
                    many.add(to);
                    map.put(from, many);
                }
            } else {
                var many = (List<String>) existing;
                if (!many.contains(to)) many.add(to);
            }
        }

        @SuppressWarnings("unchecked")
        List<String> get(String from) {
            Object existing = map.get(from);
            if (existing == null) return List.of();
            if (existing instanceof String text) return List.of(text);
            return (List<String>) existing;
        }
    }
}
