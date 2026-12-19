package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.service.HealthStreamFacts.Note;
import self.research.ontology.owlEditor.service.OntologyValidationService.Check;
import self.research.ontology.owlEditor.service.OntologyValidationService.Finding;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

final class HealthStreamChecks {

    private static final String OWL_THING = "http://www.w3.org/2002/07/owl#Thing";
    private static final String SUBCLASS_OF = "http://www.w3.org/2000/01/rdf-schema#subClassOf";
    private static final String IMPORTS = "http://www.w3.org/2002/07/owl#imports";

    private static final List<Map.Entry<Integer, String>> LABELLED_TYPES = List.of(
            Map.entry(HealthStreamFacts.T_CLASS, "CLASS"), Map.entry(HealthStreamFacts.T_OBJECT, "OBJECT_PROPERTY"),
            Map.entry(HealthStreamFacts.T_DATA, "DATA_PROPERTY"), Map.entry(HealthStreamFacts.T_INDIVIDUAL, "INDIVIDUAL"));
    private static final List<Map.Entry<Integer, String>> PROPERTY_TYPES = List.of(
            Map.entry(HealthStreamFacts.T_OBJECT, "OBJECT_PROPERTY"), Map.entry(HealthStreamFacts.T_DATA, "DATA_PROPERTY"));
    private static final List<Map.Entry<Integer, String>> CLASS_TYPES = List.of(
            Map.entry(HealthStreamFacts.T_CLASS, "CLASS"));
    private static final List<Map.Entry<Integer, String>> ALL_TYPES = List.of(
            Map.entry(HealthStreamFacts.T_CLASS, "CLASS"), Map.entry(HealthStreamFacts.T_OBJECT, "OBJECT_PROPERTY"),
            Map.entry(HealthStreamFacts.T_DATA, "DATA_PROPERTY"), Map.entry(HealthStreamFacts.T_ANNOTATION, "ANNOTATION_PROPERTY"),
            Map.entry(HealthStreamFacts.T_INDIVIDUAL, "INDIVIDUAL"));

    private record Row(String entity, String type, Note note) {
    }

    static final String CITATION_PREFIX = CitationVisibility.RECORD_PREFIX;
    static final List<String> CITATION_TYPES = List.of(CitationVisibility.BIBO_DOCUMENT, CitationVisibility.PROV_ENTITY);

    private HealthStreamChecks() {
    }

    private static List<Row> rows(HealthStreamFacts facts, List<Map.Entry<Integer, String>> types, Predicate<Row> keep) {
        var rows = new ArrayList<Row>();
        facts.notes().forEach((entity, note) -> {
            for (var type : types) {
                if (note.has(type.getKey())) {
                    var row = new Row(entity, type.getValue(), note);
                    if (keep.test(row)) rows.add(row);
                }
            }
        });
        rows.sort(Comparator.comparing(Row::entity).thenComparing(Row::type));
        return rows;
    }

    static String missingLabels(HealthStreamFacts facts, List<Finding> out, int room) {
        var rows = rows(facts, LABELLED_TYPES, row -> !row.entity().startsWith(CITATION_PREFIX) && !CITATION_TYPES.contains(row.entity()) && !row.note().has(HealthStreamFacts.HAS_LABEL)
                && !row.note().has(HealthStreamFacts.HAS_PREFERRED));
        if (rows.size() > room) return "TOO_MANY";
        for (var row : rows) {
            out.add(new Finding(Check.MISSING_LABEL.name(), row.entity(), row.type(), null, Check.MISSING_LABEL.propertyIri(),
                    "This entity has no asserted rdfs:label or skos:prefLabel."));
        }
        return null;
    }

    static String unusedProperties(HealthStreamFacts facts, List<Finding> out, int room) {
        var rows = rows(facts, PROPERTY_TYPES, row -> !row.note().has(HealthStreamFacts.PROPERTY_USED)
                && !facts.predicates().contains(row.entity()));
        return emit(rows, Check.UNUSED_PROPERTY, Check.UNUSED_PROPERTY.message(), out, room);
    }

    static String isolatedClasses(HealthStreamFacts facts, List<Finding> out, int room) {
        var rows = rows(facts, CLASS_TYPES, row -> !row.note().has(HealthStreamFacts.CLASS_USED)
                && !OWL_THING.equals(row.entity()));
        return emit(rows, Check.ISOLATED_CLASS, "No asserted class relationship or instance was found.", out, room);
    }

    private static String emit(List<Row> rows, Check check, String message, List<Finding> out, int room) {
        if (rows.size() > room) return "TOO_MANY";
        for (var row : rows) {
            out.add(new Finding(check.name(), row.entity(), row.type(), row.note().label, check.propertyIri(), message));
        }
        return null;
    }

    static String deprecatedInUse(HealthStreamFacts facts, List<Finding> out, int room) {
        Map<String, java.util.Set<String>> users;
        try {
            users = facts.usersOfDeprecated();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        var rows = rows(facts, ALL_TYPES, row -> row.note().has(HealthStreamFacts.DEPRECATED)
                && users.containsKey(row.entity()));
        if (rows.size() > room) return "TOO_MANY";
        for (var row : rows) {
            String uses = Integer.toString(users.get(row.entity()).size());
            out.add(new Finding(HealthTermQueries.DEPRECATED_IN_USE, row.entity(), row.type(), row.note().label,
                    HealthTermQueries.DEPRECATED_PROPERTY, HealthTermQueries.deprecatedMessage(Map.of("uses", uses))));
        }
        return null;
    }

    static String labelLanguages(HealthStreamFacts facts, List<Finding> out, int room) {
        var rows = rows(facts, ALL_TYPES, row -> {
            Note note = row.note();
            boolean mixed = note.has(HealthStreamFacts.TAGGED) && note.has(HealthStreamFacts.UNTAGGED);
            return mixed || note.has(HealthStreamFacts.LABEL_TWICE) || note.has(HealthStreamFacts.PREFERRED_TWICE);
        });
        if (rows.size() > room) return "TOO_MANY";
        for (var row : rows) {
            Note note = row.note();
            var fields = new HashMap<String, String>();
            fields.put("preferredTwice", note.has(HealthStreamFacts.PREFERRED_TWICE) ? "1" : "0");
            fields.put("labelTwice", note.has(HealthStreamFacts.LABEL_TWICE) ? "1" : "0");
            fields.put("mixedTags", note.has(HealthStreamFacts.TAGGED) && note.has(HealthStreamFacts.UNTAGGED) ? "1" : "0");
            out.add(new Finding(HealthTermQueries.LABEL_LANGUAGE, row.entity(), row.type(), note.label,
                    HealthTermQueries.LABEL_PROPERTY, HealthTermQueries.labelMessage(fields)));
        }
        return null;
    }

    static String cycles(HealthStreamFacts facts, List<Finding> out, int room) {
        if (facts.edgesOver()) return "TOO_BIG";
        var edges = new ArrayList<Map<String, String>>(facts.edgeList().size());
        for (String[] edge : facts.edgeList()) {
            edges.add(Map.of("child", edge[0], "parent", edge[1]));
        }
        var cyclic = NamedSubclassCycles.find(edges);
        if (cyclic.size() > room) return "TOO_MANY";
        for (String iri : cyclic) {
            out.add(new Finding("SUBCLASS_CYCLE", iri, "CLASS", null, SUBCLASS_OF,
                    "This named class participates in an asserted subclass cycle."));
        }
        return null;
    }

    static String imports(HealthStreamFacts facts, HealthImportEvidence evidence, List<Finding> out) {
        if (facts.imports().isEmpty()) return null;
        boolean unverified = facts.imports().size() > HealthImportEvidence.MAX_IMPORTS;
        int seen = 0;
        for (String value : facts.imports()) {
            if (++seen > HealthImportEvidence.MAX_IMPORTS) break;
            if (value.startsWith("\u0001")) {
                unverified = true;
            } else if (evidence != null && evidence.failed().contains(value)) {
                out.add(new Finding("BROKEN_IMPORT", value, null, null, IMPORTS,
                        "The import could not be loaded for this saved version."));
            } else if (evidence == null || !evidence.loaded().contains(value)) {
                out.add(new Finding(HealthGraphScan.IMPORT_NOT_CHECKED, value, null, null, IMPORTS,
                        "This import was not loaded for this saved version, so it was not checked."));
            }
        }
        return unverified ? "IMPORT_RESOLUTION_UNVERIFIED" : null;
    }
}
