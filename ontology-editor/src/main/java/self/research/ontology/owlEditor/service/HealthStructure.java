package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.model.vocabulary.RDFS;
import self.research.ontology.owlEditor.service.OntologyValidationService.Finding;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

final class HealthStructure {
    static final String CODE = "STRUCTURAL_INTEGRITY";
    private static final Set<String> COUNTS = Set.of("cardinality", "minCardinality", "maxCardinality",
            "qualifiedCardinality", "minQualifiedCardinality", "maxQualifiedCardinality");
    private static final Set<String> RESERVED = Set.of(
            "rdf:first", "rdf:rest", "rdf:type", "rdf:value", "rdf:subject", "rdf:predicate", "rdf:object", "rdf:nil",
            "rdfs:label", "rdfs:comment", "rdfs:subClassOf", "rdfs:subPropertyOf", "rdfs:range", "rdfs:domain",
            "owl:onProperty", "owl:someValuesFrom", "owl:allValuesFrom", "owl:hasValue", "owl:intersectionOf",
            "owl:unionOf", "owl:equivalentClass", "owl:oneOf", "owl:complementOf", "owl:imports");
    private static final Map<String, String> PREFIX = Map.of("rdf", RDF.NAMESPACE, "rdfs", RDFS.NAMESPACE,
            "owl", OWL.NAMESPACE);
    private static final String INTEGER = "^[ \\t\\r\\n]*([+]?[0-9]+|-0+)[ \\t\\r\\n]*$";
    private static final Pattern VALID = Pattern.compile(INTEGER);
    private static final String XSD = "http://www.w3.org/2001/XMLSchema#";
    private static final Set<String> COUNT_TYPES = Set.of(XSD + "nonNegativeInteger", XSD + "positiveInteger",
            XSD + "unsignedLong", XSD + "unsignedInt", XSD + "unsignedShort", XSD + "unsignedByte");
    private static final Set<String> LINKS = Set.of(RDFS.SUBCLASSOF.stringValue(), OWL.EQUIVALENTCLASS.stringValue(),
            OWL.DISJOINTWITH.stringValue());
    private static final String COUNT_TYPE_LIST = COUNT_TYPES.stream().sorted().map(t -> "<" + t + ">")
            .collect(Collectors.joining(", "));
    private static final String CARDINALITIES = COUNTS.stream().sorted().map(n -> "owl:" + n).collect(Collectors.joining(" "));
    private static final String RULE_NAMES = "owl:someValuesFrom owl:allValuesFrom owl:hasValue owl:hasSelf " + CARDINALITIES;
    private static final Set<String> RULES = java.util.Arrays.stream(RULE_NAMES.split(" "))
            .map(n -> OWL.NAMESPACE + n.substring(4)).collect(Collectors.toUnmodifiableSet());
    private static final Set<String> PROPERTY_LINKS = Set.of(OWL.ONPROPERTY.stringValue(), OWL.NAMESPACE + "onProperties");
    private static final int IS_RESTRICTION = 1;
    private static final int HAS_PROPERTY = 2;
    private static final int HAS_RULE = 4;
    static final int EDGE_LIMIT = 50_000;
    static final String REST_LINKS = """
            SELECT ?s ?o WHERE { ?s rdf:rest ?o FILTER(!isLiteral(?o) && ?o != rdf:nil) } LIMIT\s""";
    private static final String NAMES = RESERVED.stream().sorted().collect(Collectors.joining(" ")) + " " + CARDINALITIES;
    private static final Map<String, String> TERMS = java.util.Arrays.stream(NAMES.split(" "))
            .collect(Collectors.toUnmodifiableMap(n -> PREFIX.get(n.split(":")[0]) + n.split(":")[1], n -> n));

    private static final String QUERY = """
            SELECT ?term ?kind (COUNT(*) AS ?total) WHERE {
              { VALUES ?term { %1$s } ?s a ?term . BIND("type" AS ?kind) }
              UNION { VALUES ?term { %1$s } VALUES ?class { owl:Class rdfs:Class }
                      ?term a ?class . BIND("declaration" AS ?kind) }
              UNION { VALUES ?term { rdf:rest owl:onProperty } ?s ?term ?v .
                      FILTER(isLiteral(?v)) BIND("literal" AS ?kind) }
              UNION { VALUES ?term { %2$s } ?s ?term ?v .
                      FILTER(!isLiteral(?v) || LANG(?v) != "" || !(DATATYPE(?v) IN (%4$s))
                             || !REGEX(STR(?v), "%3$s")) BIND("number" AS ?kind) }
              UNION { VALUES ?term { %1$s } VALUES ?link { rdfs:subClassOf owl:equivalentClass owl:disjointWith }
                      { ?term ?link ?o } UNION { ?s ?link ?term } BIND("relation" AS ?kind) }
              UNION { ?r a owl:Restriction . FILTER NOT EXISTS { ?r owl:onProperty|owl:onProperties ?p }
                      BIND(owl:Restriction AS ?term) BIND("noProperty" AS ?kind) }
              UNION { ?r a owl:Restriction . FILTER NOT EXISTS { VALUES ?rule { %5$s } ?r ?rule ?o }
                      BIND(owl:Restriction AS ?term) BIND("noRule" AS ?kind) }
              UNION { ?term a owl:ObjectProperty, owl:DatatypeProperty .
                      FILTER(isIRI(?term)) BIND("conflict" AS ?kind) }
            } GROUP BY ?term ?kind LIMIT
            """.formatted(NAMES, CARDINALITIES, INTEGER, COUNT_TYPE_LIST, RULE_NAMES);

    private final Map<String, Counts> groups = new TreeMap<>();

    private static final class Counts {
        long types;
        long declarations;
        long relations;
        long literals;
        long numbers;
        long noProperty;
        long noRule;
        boolean conflict;
    }

    private final HealthDedupe seen;
    private final HealthVocabulary vocabulary;
    private final HealthEntities entities;
    private final int limit;

    HealthStructure() {
        this(100_000);
    }

    HealthStructure(int limit) {
        this.limit = limit;
        this.seen = new HealthDedupe((int) Math.min(64_000_000L, Math.max(400_000L, 4L * limit)));
        this.vocabulary = new HealthVocabulary(seen);
        this.entities = new HealthEntities(limit, seen);
    }

    private final Map<String, String> restLinks = new java.util.HashMap<>();
    private final Map<String, Integer> restrictions = new java.util.HashMap<>();
    static final String PARTIAL = "STRUCTURE_LIMIT";
    private boolean rowsPartial;
    private boolean linksPartial;
    private boolean restrictionsSkipped;

    static String query(int room) {
        return QUERY + (room * 4L + 1);
    }

    HealthStructure entities(SparqlDatasetService.CappedSparqlResult properties, SparqlDatasetService.CappedSparqlResult classes,
                             SparqlDatasetService.CappedSparqlResult datatypes, SparqlDatasetService.CappedSparqlResult kinds,
                             SparqlDatasetService.CappedSparqlResult imports, SparqlDatasetService.CappedSparqlResult lists) {
        rowsPartial = imports.truncated() || List.of(properties, classes, datatypes, kinds, lists).stream()
                .anyMatch(r -> r.truncated() || r.rows().size() > HealthEntities.ROW_LIMIT);
        lists.rows().forEach(row -> entities.addList(row.get("p"), Long.parseLong(row.get("total"))));
        properties.rows().forEach(row -> entities.addProperty(row.get("p"), Long.parseLong(row.get("total"))));
        classes.rows().forEach(row -> entities.addClass(row.get("c"), Long.parseLong(row.get("total"))));
        datatypes.rows().forEach(row -> entities.addDatatype(row.get("dt"), Long.parseLong(row.get("total"))));
        kinds.rows().forEach(row -> entities.addKind(row.get("p"), row.get("kind"), Long.parseLong(row.get("total"))));
        imports.rows().forEach(row -> entities.addImports(Long.parseLong(row.get("total"))));
        return this;
    }

    String collect(SparqlDatasetService.CappedSparqlResult result, SparqlDatasetService.CappedSparqlResult links,
                   SparqlDatasetService.CappedSparqlResult terms, SparqlDatasetService.CappedSparqlResult datatypes,
                   List<Finding> out, int room) {
        if (result.truncated() || result.rows().size() > room * 4L) return "TOO_MANY";
        rowsPartial |= terms.truncated() || datatypes.truncated() || terms.rows().size() > HealthVocabulary.ROW_LIMIT
                || datatypes.rows().size() > HealthVocabulary.ROW_LIMIT;
        terms.rows().forEach(row -> vocabulary.addTerm(row.get("term"), Long.parseLong(row.get("total"))));
        datatypes.rows().forEach(row -> vocabulary.addDatatype(row.get("dt"), Long.parseLong(row.get("total"))));
        linksPartial = links.truncated() || links.rows().size() > EDGE_LIMIT;
        for (var link : links.rows()) {
            addLink(link.get("s"), link.get("o"));
        }
        for (var row : result.rows()) {
            var c = groups.computeIfAbsent(row.get("term"), key -> new Counts());
            long n = Long.parseLong(row.get("total"));
            switch (row.get("kind")) {
                case "type" -> c.types = n;
                case "declaration" -> c.declarations = n;
                case "relation" -> c.relations = n;
                case "literal" -> c.literals = n;
                case "number" -> c.numbers = n;
                case "noProperty" -> c.noProperty = n;
                case "noRule" -> c.noRule = n;
                case "conflict" -> c.conflict = true;
                default -> throw new IllegalArgumentException("Unknown structural check");
            }
        }
        return emit(out, room);
    }


    private static boolean validCount(Value value) {
        return value instanceof Literal literal && literal.getLanguage().isEmpty()
                && COUNT_TYPES.contains(literal.getDatatype().stringValue()) && VALID.matcher(literal.getLabel()).matches();
    }

    private void track(Resource subject, String predicate, Value value) {
        if (RDF.REST.stringValue().equals(predicate) && !(value instanceof Literal) && !RDF.NIL.equals(value)) {
            addLink(subject.stringValue(), value.stringValue());
        }
        int bit = RDF.TYPE.stringValue().equals(predicate) ? (OWL.RESTRICTION.equals(value) ? IS_RESTRICTION : 0)
                : PROPERTY_LINKS.contains(predicate) ? HAS_PROPERTY : RULES.contains(predicate) ? HAS_RULE : 0;
        if (bit == 0 || restrictionsSkipped) return;
        String key = subject.stringValue();
        if (restrictions.size() >= limit && !restrictions.containsKey(key)) restrictionsSkipped = true;
        else restrictions.merge(key, bit, (a, b) -> a | b);
    }

    private void countRestrictions() {
        if (restrictionsSkipped) return;
        var c = counts(OWL.RESTRICTION.stringValue());
        for (int flags : restrictions.values()) {
            if ((flags & IS_RESTRICTION) == 0) continue;
            if ((flags & HAS_PROPERTY) == 0) c.noProperty++;
            if ((flags & HAS_RULE) == 0) c.noRule++;
        }
    }

    private void addLink(String cell, String next) {
        String previous = restLinks.get(cell);
        if (previous != null) {
            if (!previous.equals(next)) linksPartial = true;
        } else if (restLinks.size() >= EDGE_LIMIT) linksPartial = true;
        else restLinks.put(cell, next);
    }

    private long cyclicCells() {
        var state = new java.util.HashMap<String, Boolean>();
        long total = 0;
        for (String start : restLinks.keySet()) {
            if (state.containsKey(start)) continue;
            var path = new java.util.ArrayList<String>();
            String node = start;
            while (node != null && !state.containsKey(node)) {
                state.put(node, true);
                path.add(node);
                node = restLinks.get(node);
            }
            if (node != null && Boolean.TRUE.equals(state.get(node))) total += path.size() - path.indexOf(node);
            for (String visited : path) state.put(visited, false);
        }
        return total;
    }

    void accept(Resource subject, String predicate, Value value) {
        seen.next(subject, predicate, value);
        track(subject, predicate, value);
        vocabulary.accept(subject, predicate, value);
        entities.accept(subject, predicate, value);
        if (predicate.equals(RDF.TYPE.stringValue()) && value instanceof IRI iri) {
            if (TERMS.containsKey(iri.stringValue()) && seen.first()) counts(iri.stringValue()).types++;
            if (subject instanceof IRI && (OWL.CLASS.equals(iri) || RDFS.CLASS.equals(iri))
                    && TERMS.containsKey(subject.stringValue()) && seen.first()) counts(subject.stringValue()).declarations++;
        } else if (RDF.REST.stringValue().equals(predicate) || OWL.ONPROPERTY.stringValue().equals(predicate)) {
            if (value instanceof Literal && seen.first()) counts(predicate).literals++;
        } else if (predicate.startsWith(OWL.NAMESPACE) && COUNTS.contains(predicate.substring(OWL.NAMESPACE.length()))
                && !validCount(value) && seen.first()) {
            counts(predicate).numbers++;
        } else if (LINKS.contains(predicate)) {
            boolean subjectHit = subject instanceof IRI && TERMS.containsKey(subject.stringValue());
            boolean valueHit = value instanceof IRI && TERMS.containsKey(value.stringValue());
            if ((subjectHit || valueHit) && seen.first()) {
                if (subjectHit) counts(subject.stringValue()).relations++;
                if (valueHit) counts(value.stringValue()).relations++;
            }
        }
    }

    private Counts counts(String iri) {
        return groups.computeIfAbsent(iri, key -> new Counts());
    }

    String streaming(HealthStreamFacts facts, List<Finding> out, int room, HealthScanOptions options) {
        countRestrictions();
        vocabulary.finishStreaming();
        entities.finishStreaming();
        int visited = 0;
        for (var entry : facts.notes().entrySet()) {
            if (++visited % 1024 == 0 && options.outOfTime()) throw new org.eclipse.rdf4j.query.QueryInterruptedException();
            var note = entry.getValue();
            if (note.has(HealthStreamFacts.T_OBJECT) && note.has(HealthStreamFacts.T_DATA)) {
                counts(entry.getKey()).conflict = true;
                if (groups.size() > room) return "TOO_MANY";
            }
        }
        return emit(out, room);
    }

    String emit(List<Finding> out, int room) {
        for (var entry : groups.entrySet()) {
            String iri = entry.getKey();
            String name = TERMS.getOrDefault(iri, iri);
            Counts c = entry.getValue();
            String rough = seen.caveat();
            if (c.types + c.declarations + c.relations > 0) {
                String links = c.relations > 0 ? " Subclass or equivalence links: " + c.relations + "." : "";
                out.add(new Finding(CODE, iri, null, name, null,
                        "Reserved name used as a class. Type statements: " + c.types + ". Class declarations: "
                                + c.declarations + "." + links + " RDF and OWL keep " + name + " for themselves, so OWL 2 does not"
                                + " allow it as a class and the OWL 2 profile check reports Does not fit. To fix: delete these"
                                + " statements in Code view. Keep the " + name + " links that belong to real lists." + rough,
                        c.types + c.declarations + c.relations));
            }
            if (c.literals > 0) {
                String advice = RDF.REST.stringValue().equals(iri)
                        ? "Link to the next list cell or rdf:nil." : "Use a property IRI or an inverse property expression.";
                out.add(new Finding(CODE, iri, "LITERAL", name, null,
                        "Literal values found: " + c.literals + ". " + advice + rough, c.literals));
            }
            if (c.numbers > 0) {
                out.add(new Finding(CODE, iri, "NUMBER", name, null, "Invalid counts: " + c.numbers
                        + ". Write each count as a whole number typed xsd:nonNegativeInteger, for example \"2\"^^xsd:nonNegativeInteger."
                        + " Other tools may accept plain text or another type, but the OWL 2 standard requires that one." + rough,
                        c.numbers));
            }
            if (c.conflict) {
                out.add(new Finding(CODE, iri, "OBJECT_PROPERTY", null, null,
                        "Declared as both an object property and a data property. Use separate names for links and literal values.",
                        1L));
            }
            if (c.noProperty + c.noRule > 0) {
                out.add(new Finding(CODE, iri, "RESTRICTION", "owl:Restriction", null,
                        "Incomplete owl:Restriction. Without a property: " + c.noProperty + ". Without a rule (someValuesFrom,"
                                + " allValuesFrom, hasValue, hasSelf or a cardinality): " + c.noRule + ". OWL 2 needs both. To fix:"
                                + " add the missing owl:onProperty and rule, or delete the empty restriction in Code view.",
                        Math.max(c.noProperty, c.noRule)));
            }
            if (out.size() > room) return "TOO_MANY";
        }
        vocabulary.emit(out);
        entities.emit(out);
        if (entities.skipped() || restrictionsSkipped) {
            String skipped = (entities.skipped() ? "undeclared properties, classes and datatypes and properties holding the wrong"
                    + " kind of value" : "") + (entities.skipped() && restrictionsSkipped ? ", " : "")
                    + (restrictionsSkipped ? "incomplete restrictions" : "");
            out.add(new Finding(CODE, "urn:ontocode:health:structure-limit", "CHECK_LIMIT", "Some structure checks skipped", null,
                    "This file has more than " + limit + " names, which is more than this computer's memory budget lets Health"
                            + " track. These checks were skipped: " + skipped + ". The other structure checks ran normally."
                            + " To run them, use a computer with more memory or split the ontology into smaller files."));
        }
        long loops = cyclicCells();
        if (loops > 0) {
            String partial = linksPartial && restLinks.size() >= EDGE_LIMIT ? " Only the first 50,000 list links were examined." : "";
            out.add(new Finding(CODE, RDF.REST.stringValue(), "LIST_CYCLE", "rdf:rest", null,
                    "Circular RDF list. " + loops + " list cells loop back on themselves through rdf:rest, so the list never"
                            + " ends. To fix: make the last cell's rdf:rest point to rdf:nil in Code view." + partial, loops));
        }
        if (out.size() > room) return "TOO_MANY";
        return rowsPartial || linksPartial || entities.skipped() || restrictionsSkipped || vocabulary.partial()
                || seen.overflowed() ? PARTIAL : null;
    }
}
