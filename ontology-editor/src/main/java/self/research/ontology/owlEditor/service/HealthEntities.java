package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.model.vocabulary.RDFS;
import self.research.ontology.owlEditor.service.OntologyValidationService.Finding;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;

final class HealthEntities {
    static final int ROW_LIMIT = 2000;
    private final int limit;
    private static final int NAMES_SHOWN = 8;
    private static final List<String> BUILTIN = List.of(OWL.NAMESPACE, RDF.NAMESPACE, RDFS.NAMESPACE,
            "http://www.w3.org/2001/XMLSchema#", "http://www.w3.org/2003/11/swrl#", "http://www.w3.org/2003/11/swrlb#",
            HealthShaclTrial.SH);
    private static final Set<String> CLASS_LINKS = Set.of(RDFS.SUBCLASSOF.stringValue(), OWL.EQUIVALENTCLASS.stringValue(),
            OWL.DISJOINTWITH.stringValue());

    static boolean builtin(String iri) {
        for (String ns : BUILTIN) {
            if (iri.startsWith(ns)) return true;
        }
        return false;
    }

    private static String notBuiltin(String variable) {
        return BUILTIN.stream().map(ns -> "!STRSTARTS(STR(" + variable + "), \"" + ns + "\")").collect(Collectors.joining(" && "));
    }

    static final String PROPERTIES = """
            SELECT ?p ?total WHERE {
              { SELECT ?p (COUNT(*) AS ?total) WHERE { ?s ?p ?o FILTER(isIRI(?p) && %1$s) } GROUP BY ?p }
              FILTER NOT EXISTS { VALUES ?kind { owl:ObjectProperty owl:DatatypeProperty owl:AnnotationProperty } ?p a ?kind }
            } LIMIT\s""".formatted(notBuiltin("?p"));

    static final String CLASSES = """
            SELECT ?c ?total WHERE {
              { SELECT ?c (COUNT(*) AS ?total) WHERE {
                  { ?s rdf:type ?c } UNION { ?c rdfs:subClassOf ?o } UNION { ?s rdfs:subClassOf ?c }
                  UNION { ?c owl:equivalentClass ?o } UNION { ?s owl:equivalentClass ?c }
                  UNION { ?c owl:disjointWith ?o } UNION { ?s owl:disjointWith ?c }
                  UNION { ?s rdfs:domain ?c } UNION { ?s owl:onClass ?c }
                  FILTER(isIRI(?c) && %1$s)
                } GROUP BY ?c }
              FILTER NOT EXISTS { ?c a owl:Class }
            } LIMIT\s""".formatted(notBuiltin("?c"));

    static final String DATATYPES = """
            SELECT ?dt ?total WHERE {
              { SELECT ?dt (COUNT(*) AS ?total) WHERE {
                  ?s ?p ?o FILTER(isLiteral(?o) && LANG(?o) = "") BIND(DATATYPE(?o) AS ?dt) FILTER(%1$s)
                } GROUP BY ?dt }
              FILTER NOT EXISTS { ?dt a rdfs:Datatype }
            } LIMIT\s""".formatted(notBuiltin("?dt"));

    private static final Set<String> LIST_LINKS = Set.of("intersectionOf", "unionOf", "oneOf", "members", "distinctMembers",
            "propertyChainAxiom", "disjointUnionOf");

    static final String LISTS = """
            SELECT ?p (COUNT(*) AS ?total) WHERE {
              VALUES ?p { %1$s } ?s ?p ?o FILTER(isLiteral(?o) || ?o = rdf:nil)
            } GROUP BY ?p LIMIT\s""".formatted(LIST_LINKS.stream().sorted().map(n -> "owl:" + n).collect(Collectors.joining(" ")));

    static final String IMPORTS = "SELECT (COUNT(*) AS ?total) WHERE { ?s owl:imports ?o } LIMIT ";

    static final String KINDS = """
            SELECT ?p ?kind (COUNT(*) AS ?total) WHERE {
              { ?p a owl:ObjectProperty . ?s ?p ?o FILTER(isLiteral(?o)) BIND("objectWithValue" AS ?kind) }
              UNION { ?p a owl:DatatypeProperty . ?s ?p ?o FILTER(!isLiteral(?o)) BIND("dataWithThing" AS ?kind) }
              FILTER(isIRI(?p) && %1$s)
            } GROUP BY ?p ?kind LIMIT\s""".formatted(notBuiltin("?p"));

    private final Set<String> declaredClasses = new HashSet<>();
    private final Set<String> declaredProperties = new HashSet<>();
    private final Set<String> objectProperties = new HashSet<>();
    private final Set<String> dataProperties = new HashSet<>();
    private final Set<String> declaredDatatypes = new HashSet<>();
    private final Map<String, Long> usedClasses = new HashMap<>();
    private final Map<String, Long> usedProperties = new HashMap<>();
    private final Map<String, Long> usedDatatypes = new HashMap<>();
    private final Map<String, long[]> valueKinds = new HashMap<>();
    private final HealthDedupe seen;
    private final Map<String, Long> badLists = new TreeMap<>();
    private final Map<String, Long> undeclaredProperties = new TreeMap<>();
    private final Map<String, Long> undeclaredClasses = new TreeMap<>();
    private final Map<String, Long> undeclaredDatatypes = new TreeMap<>();
    private final Map<String, Long> mismatches = new TreeMap<>();
    private boolean imports;
    private boolean overflow;

    HealthEntities(int limit, HealthDedupe seen) {
        this.seen = seen;
        this.limit = limit;
    }

    private void declare(Set<String> set, String iri) {
        if (set.size() < limit || set.contains(iri)) set.add(iri);
        else overflow = true;
    }

    private void use(Map<String, Long> map, String iri) {
        if (map.size() < limit || map.containsKey(iri)) map.merge(iri, 1L, Long::sum);
        else overflow = true;
    }

    private void useClass(Value value) {
        if (value instanceof IRI iri && !builtin(iri.stringValue())) use(usedClasses, iri.stringValue());
    }

    void accept(Resource subject, String predicate, Value value) {
        if (RDF.TYPE.stringValue().equals(predicate) && value instanceof IRI type) {
            if (subject instanceof IRI) {
                String id = subject.stringValue();
                if (OWL.CLASS.equals(type)) declare(declaredClasses, id);
                else if (OWL.OBJECTPROPERTY.equals(type)) {
                    declare(declaredProperties, id);
                    declare(objectProperties, id);
                } else if (OWL.DATATYPEPROPERTY.equals(type)) {
                    declare(declaredProperties, id);
                    declare(dataProperties, id);
                } else if (OWL.ANNOTATIONPROPERTY.equals(type)) declare(declaredProperties, id);
                else if (RDFS.DATATYPE.equals(type)) declare(declaredDatatypes, id);
            }
            useClass(type);
        } else if (OWL.IMPORTS.stringValue().equals(predicate)) {
            imports = true;
        } else if (CLASS_LINKS.contains(predicate)) {
            if (subject instanceof IRI) useClass(subject);
            useClass(value);
        } else if (RDFS.DOMAIN.stringValue().equals(predicate) || OWL.ONCLASS.stringValue().equals(predicate)) {
            useClass(value);
        }
        if (predicate.startsWith(OWL.NAMESPACE) && LIST_LINKS.contains(predicate.substring(OWL.NAMESPACE.length()))
                && (value instanceof Literal || RDF.NIL.equals(value)) && seen.first()) {
            badLists.merge(predicate, 1L, Long::sum);
        }
        if (!builtin(predicate)) {
            use(usedProperties, predicate);
            long[] kinds = valueKinds.get(predicate);
            if (kinds == null && valueKinds.size() < limit) valueKinds.put(predicate, kinds = new long[2]);
            if (kinds != null && seen.first()) kinds[value instanceof Literal ? 0 : 1]++;
        }
        if (value instanceof Literal literal && literal.getLanguage().isEmpty() && !builtin(literal.getDatatype().stringValue())) {
            use(usedDatatypes, literal.getDatatype().stringValue());
        }
    }

    void addList(String iri, long total) {
        badLists.merge(iri, total, Long::sum);
    }

    void addImports(long total) {
        imports = imports || total > 0;
    }

    void addProperty(String iri, long total) {
        undeclaredProperties.merge(iri, total, Long::sum);
    }

    void addClass(String iri, long total) {
        undeclaredClasses.merge(iri, total, Long::sum);
    }

    void addDatatype(String iri, long total) {
        undeclaredDatatypes.merge(iri, total, Long::sum);
    }

    void addKind(String iri, String kind, long total) {
        mismatches.merge(kind + "\n" + iri, total, Long::sum);
    }

    void finishStreaming() {
        if (overflow) return;
        usedProperties.forEach((iri, n) -> {
            if (!declaredProperties.contains(iri)) undeclaredProperties.put(iri, n);
        });
        usedClasses.forEach((iri, n) -> {
            if (!declaredClasses.contains(iri)) undeclaredClasses.put(iri, n);
        });
        usedDatatypes.forEach((iri, n) -> {
            if (!declaredDatatypes.contains(iri)) undeclaredDatatypes.put(iri, n);
        });
        valueKinds.forEach((iri, kinds) -> {
            if (objectProperties.contains(iri) && kinds[0] > 0) mismatches.put("objectWithValue\n" + iri, kinds[0]);
            if (dataProperties.contains(iri) && kinds[1] > 0) mismatches.put("dataWithThing\n" + iri, kinds[1]);
        });
    }

    private static String local(String iri) {
        int cut = Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/'));
        return cut < 0 ? iri : iri.substring(cut + 1);
    }

    private String names(Map<String, Long> map) {
        String shown = map.keySet().stream().limit(NAMES_SHOWN).map(HealthEntities::local).collect(Collectors.joining(", "));
        return map.size() > NAMES_SHOWN ? shown + " and " + (map.size() - NAMES_SHOWN) + " more" : shown;
    }

    private void family(List<Finding> out, Map<String, Long> map, String type, String label, String what, String fix) {
        if (map.isEmpty()) return;
        String note = imports ? " If one is declared in an imported ontology, ignore it." : "";
        out.add(new Finding(HealthStructure.CODE, "urn:ontocode:health:" + type.toLowerCase(java.util.Locale.ROOT), type, label, null,
                map.size() + " " + what + " are used but never declared: " + names(map) + ". " + fix + note,
                (long) map.size()));
    }

    void emit(List<Finding> out) {
        family(out, undeclaredProperties, "UNDECLARED_PROPERTY", "Undeclared properties", "properties",
                "OWL 2 needs each one declared as an object property (links things), a data property (holds a value) or an"
                        + " annotation property (notes such as creator or date). To fix: add a line like \":name a owl:AnnotationProperty .\""
                        + " for each in Code view.");
        family(out, undeclaredClasses, "UNDECLARED_CLASS", "Undeclared classes", "classes",
                "OWL 2 needs each class declared. To fix: add a line like \":Name a owl:Class .\" for each in Code view.");
        family(out, undeclaredDatatypes, "UNDECLARED_DATATYPE", "Undeclared datatypes", "custom datatypes",
                "OWL 2 needs each custom datatype declared. To fix: add a line like \":Name a rdfs:Datatype .\" for each in Code view.");
        for (var entry : badLists.entrySet()) {
            String name = "owl:" + local(entry.getKey());
            out.add(new Finding(HealthStructure.CODE, entry.getKey(), "EMPTY_LIST", name, null,
                    name + " is used " + entry.getValue() + " times with an empty list or a plain value instead of a list of"
                            + " members. OWL 2 needs a real list there (at least two members, one for owl:oneOf), so tools"
                            + " drop the statement. To fix: write the members as a list in Code view, or delete the statement."
                            + seen.caveat(), entry.getValue()));
        }
        for (var entry : mismatches.entrySet()) {
            String[] parts = entry.getKey().split("\n");
            boolean object = parts[0].equals("objectWithValue");
            out.add(new Finding(HealthStructure.CODE, parts[1], object ? "OBJECT_PROPERTY_WITH_VALUE" : "DATA_PROPERTY_WITH_THING",
                    local(parts[1]), null, local(parts[1]) + " is declared as " + (object ? "an object property, but "
                    + entry.getValue() + " of its values are plain text or numbers. To fix: make it a data property, or point it at an"
                    + " individual instead."
                    : "a data property, but " + entry.getValue() + " of its values point to things. To fix: make it an object property,"
                    + " or write plain values instead.") + seen.caveat(), entry.getValue()));
        }
    }

    boolean skipped() {
        return overflow;
    }

    int limit() {
        return limit;
    }
}
