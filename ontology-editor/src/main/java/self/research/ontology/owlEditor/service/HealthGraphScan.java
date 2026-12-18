package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.QueryInterruptedException;
import self.research.ontology.owlEditor.service.HealthReportService.CheckResult;
import self.research.ontology.owlEditor.service.OntologyValidationService.Check;
import self.research.ontology.owlEditor.service.OntologyValidationService.Finding;
import self.research.ontology.owlEditor.service.OntologyValidationService.HealthFindings;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.function.IntFunction;
import java.util.function.Supplier;

final class HealthGraphScan {

    static final List<String> ORDER = List.of("SUBCLASS_CYCLE", "MISSING_LABEL", "IMPORT_RESOLUTION",
            HealthTermQueries.DEPRECATED_IN_USE, "UNUSED_PROPERTY", HealthTermQueries.LABEL_LANGUAGE, "ISOLATED_CLASS", HealthStructure.CODE);
    static final String IMPORT_NOT_CHECKED = "IMPORT_NOT_CHECKED";

    private static final String PREFIXES = """
            PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>
            PREFIX owl:<http://www.w3.org/2002/07/owl#>
            PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>
            """;

    private static final String PROPERTY_TYPES = """
            VALUES (?owlType ?entityType) {
                (owl:ObjectProperty "OBJECT_PROPERTY") (owl:DatatypeProperty "DATA_PROPERTY")
            }
            ?entity a ?owlType .
            """;

    private static final String CLASS_AXIOM_USES = """
            FILTER NOT EXISTS {
                ?entity ?out ?related .
                FILTER(?out IN (owl:equivalentClass, owl:disjointWith, owl:complementOf,
                        owl:intersectionOf, owl:unionOf, owl:disjointUnionOf, owl:oneOf))
            }
            FILTER NOT EXISTS {
                ?related ?in ?entity .
                FILTER(?in IN (owl:equivalentClass, owl:disjointWith, owl:complementOf, rdfs:domain, rdfs:range,
                        owl:someValuesFrom, owl:allValuesFrom, owl:onClass))
            }
            FILTER NOT EXISTS {
                ?list rdf:first ?entity .
                ?head rdf:rest* ?list .
                { ?owner owl:intersectionOf|owl:unionOf|owl:disjointUnionOf ?head }
                UNION { ?owner owl:members ?head . ?owner a owl:AllDisjointClasses }
            }
            """;

    private static final String PROPERTY_HEALTH_PATTERN = """
            FILTER NOT EXISTS { ?s ?entity ?o }
            FILTER NOT EXISTS {
                ?entity (rdfs:subPropertyOf|^rdfs:subPropertyOf|owl:equivalentProperty|^owl:equivalentProperty
                        |owl:inverseOf|^owl:inverseOf|owl:propertyDisjointWith|^owl:propertyDisjointWith
                        |rdfs:domain|rdfs:range|owl:propertyChainAxiom|^owl:onProperty) ?related .
            }
            FILTER NOT EXISTS {
                ?entity a ?characteristic .
                VALUES ?characteristic { owl:FunctionalProperty owl:InverseFunctionalProperty owl:TransitiveProperty
                    owl:SymmetricProperty owl:AsymmetricProperty owl:ReflexiveProperty owl:IrreflexiveProperty }
            }
            FILTER NOT EXISTS {
                ?axiom (owl:propertyChainAxiom|owl:hasKey|owl:onProperties)/rdf:rest*/rdf:first ?entity .
            }
            FILTER NOT EXISTS { ?assertion owl:assertionProperty ?entity }
            FILTER NOT EXISTS { ?axiom a owl:AllDisjointProperties ; owl:members/rdf:rest*/rdf:first ?entity }
            """;

    private final OntologyValidationService.Select select;
    private final HealthScanOptions options;
    private final List<Finding> findings = new ArrayList<>();
    private final List<CheckResult> checks = new ArrayList<>();
    private List<Finding> current = new ArrayList<>();

    private HealthGraphScan(OntologyValidationService.Select select, HealthScanOptions options) {
        this.select = select;
        this.options = options;
    }

    static HealthFindings run(OntologyValidationService.Select select, HealthImportEvidence evidence, HealthScanOptions options) {
        var scan = new HealthGraphScan(select, options);
        scan.inspect("SUBCLASS_CYCLE", scan::cycles);
        scan.inspect("MISSING_LABEL", scan::missingLabels);
        scan.inspect("IMPORT_RESOLUTION", () -> scan.imports(evidence));
        scan.inspect(HealthTermQueries.DEPRECATED_IN_USE, () -> scan.terms(HealthTermQueries.DEPRECATED_IN_USE,
                HealthTermQueries::deprecatedInUse, HealthTermQueries::deprecatedMessage, HealthTermQueries.DEPRECATED_PROPERTY));
        scan.inspect("UNUSED_PROPERTY", () -> scan.entities(Check.UNUSED_PROPERTY, PROPERTY_TYPES));
        scan.inspect(HealthTermQueries.LABEL_LANGUAGE, () -> scan.terms(HealthTermQueries.LABEL_LANGUAGE,
                HealthTermQueries::labelLanguage, HealthTermQueries::labelMessage, HealthTermQueries.LABEL_PROPERTY));
        scan.inspect("ISOLATED_CLASS", () -> scan.entities(Check.ISOLATED_CLASS, "BIND(\"CLASS\" AS ?entityType)"));
        int more = HealthEntities.ROW_LIMIT + 1;
        scan.inspect(HealthStructure.CODE, () -> new HealthStructure().entities(
                scan.select(HealthEntities.PROPERTIES + more, more), scan.select(HealthEntities.CLASSES + more, more),
                scan.select(HealthEntities.DATATYPES + more, more), scan.select(HealthEntities.KINDS + more, more),
                scan.select(HealthEntities.IMPORTS + 1, 1), scan.select(HealthEntities.LISTS + more, more)).collect(
                scan.select(HealthStructure.query(scan.room()), scan.room() * 4 + 1),
                scan.select(HealthStructure.REST_LINKS + (HealthStructure.EDGE_LIMIT + 1), HealthStructure.EDGE_LIMIT + 1),
                scan.select(HealthVocabulary.TERMS + (HealthVocabulary.ROW_LIMIT + 1), HealthVocabulary.ROW_LIMIT + 1),
                scan.select(HealthVocabulary.DATATYPES + (HealthVocabulary.ROW_LIMIT + 1), HealthVocabulary.ROW_LIMIT + 1),
                scan.current, scan.room()));
        return new HealthFindings(List.copyOf(scan.findings), List.copyOf(scan.checks));
    }

    static HealthFindings runStreaming(HealthStreamFacts facts, HealthImportEvidence evidence, HealthScanOptions options) {
        var scan = new HealthGraphScan(null, options);
        scan.inspect("SUBCLASS_CYCLE", () -> HealthStreamChecks.cycles(facts, scan.current, scan.room()));
        scan.inspect("MISSING_LABEL", () -> HealthStreamChecks.missingLabels(facts, scan.current, scan.room()));
        scan.inspect("IMPORT_RESOLUTION", () -> HealthStreamChecks.imports(facts, evidence, scan.current));
        scan.inspect(HealthTermQueries.DEPRECATED_IN_USE, () -> HealthStreamChecks.deprecatedInUse(facts, scan.current, scan.room()));
        scan.inspect("UNUSED_PROPERTY", () -> HealthStreamChecks.unusedProperties(facts, scan.current, scan.room()));
        scan.inspect(HealthTermQueries.LABEL_LANGUAGE, () -> HealthStreamChecks.labelLanguages(facts, scan.current, scan.room()));
        scan.inspect("ISOLATED_CLASS", () -> HealthStreamChecks.isolatedClasses(facts, scan.current, scan.room()));
        scan.inspect(HealthStructure.CODE, () -> facts.structure.streaming(facts, scan.current, scan.room(), options));
        return new HealthFindings(List.copyOf(scan.findings), List.copyOf(scan.checks));
    }

    private void inspect(String code, Supplier<String> check) {
        var skipped = options.skip(code);
        if (skipped != null) {
            checks.add(skipped);
            return;
        }
        options.listener().started(code);
        long started = System.nanoTime();
        current = new ArrayList<>();
        String status = "COMPLETE";
        String reason;
        try {
            reason = check.get();
            if ("IMPORT_RESOLUTION_UNVERIFIED".equals(reason) || HealthStructure.PARTIAL.equals(reason)) status = "UNAVAILABLE";
            else if (reason != null) status = "FAILED";
        } catch (QueryInterruptedException e) {
            status = "NOT_RUN";
            reason = HealthScanOptions.TIME_LIMIT;
        } catch (RuntimeException e) {
            boolean late = e.getCause() instanceof QueryInterruptedException || options.outOfTime();
            status = late ? "NOT_RUN" : "FAILED";
            reason = late ? HealthScanOptions.TIME_LIMIT : "CHECK_FAILED";
        }
        List<Finding> kept = status.equals("COMPLETE") || status.equals("UNAVAILABLE") ? List.copyOf(current) : List.of();
        findings.addAll(kept);
        var result = new CheckResult(code, status, reason, (System.nanoTime() - started) / 1_000_000);
        checks.add(result);
        options.listener().finished(result, kept);
    }

    private SparqlDatasetService.CappedSparqlResult select(String query, int rows) {
        long nanos = options.remainingNanos();
        if (nanos <= 0) throw new QueryInterruptedException("Health run limit");
        int seconds = (int) Math.min(Integer.MAX_VALUE, Math.ceilDiv(nanos, 1_000_000_000L));
        return select.run(PREFIXES + query, seconds, rows, Long.MAX_VALUE);
    }

    private int room() {
        return Math.max(0, options.maxIssues() - findings.size());
    }

    private String missingLabels() {
        return entities(Check.MISSING_LABEL, """
                VALUES (?owlType ?entityType) {
                    (owl:Class "CLASS") (owl:ObjectProperty "OBJECT_PROPERTY")
                    (owl:DatatypeProperty "DATA_PROPERTY") (owl:NamedIndividual "INDIVIDUAL")
                }
                ?entity a ?owlType .
                FILTER(!STRSTARTS(STR(?entity), "urn:citation:"))
                FILTER(?entity NOT IN (<http://purl.org/ontology/bibo/Document>, <http://www.w3.org/ns/prov#Entity>))
                FILTER NOT EXISTS {
                    ?entity <http://www.w3.org/2004/02/skos/core#prefLabel> ?preferred .
                    FILTER(isLiteral(?preferred))
                }
                """);
    }

    private String entities(Check check, String types) {
        int room = room();
        String pattern = switch (check) {
            case MISSING_LABEL -> "FILTER NOT EXISTS { ?entity rdfs:label ?name . FILTER(isLiteral(?name)) }";
            case ISOLATED_CLASS -> check.pattern() + CLASS_AXIOM_USES;
            case UNUSED_PROPERTY -> PROPERTY_HEALTH_PATTERN;
        };
        String label = check == Check.MISSING_LABEL ? "" : """
                OPTIONAL {
                    ?entity (rdfs:label|<http://www.w3.org/2004/02/skos/core#prefLabel>) ?name .
                    FILTER(isLiteral(?name))
                    BIND(STR(?name) AS ?display)
                }
                """;
        var result = select("""
                SELECT ?entity ?entityType (MIN(?display) AS ?entityLabel) WHERE {
                    { SELECT DISTINCT ?entity ?entityType WHERE {
                """ + pattern + types + """
                        FILTER(isIRI(?entity))
                    } }
                """ + label + """
                }
                GROUP BY ?entity ?entityType
                ORDER BY ?entity ?entityType
                LIMIT
                """ + (room + 1), room + 1);
        if (result.rows().size() > room) return "TOO_MANY";
        String message = check == Check.MISSING_LABEL
                ? "This entity has no asserted rdfs:label or skos:prefLabel."
                : check == Check.ISOLATED_CLASS ? "No asserted class relationship or instance was found." : check.message();
        for (var row : result.rows()) {
            current.add(new Finding(check.name(), row.get("entity"), row.get("entityType"),
                    row.get("entityLabel"), check.propertyIri(), message));
        }
        return null;
    }

    private String terms(String code, IntFunction<String> query, Function<Map<String, String>, String> message,
                         String propertyIri) {
        int room = room();
        var result = select(query.apply(room + 1), room + 1);
        if (result.rows().size() > room) return "TOO_MANY";
        for (var row : result.rows()) {
            current.add(new Finding(code, row.get("entity"), row.get("entityType"),
                    row.get("entityLabel"), propertyIri, message.apply(row)));
        }
        return null;
    }

    private String cycles() {
        int limit = options.maxEdges();
        var result = select("""
                SELECT DISTINCT ?child ?parent WHERE {
                    ?child rdfs:subClassOf ?parent .
                    FILTER(isIRI(?child) && isIRI(?parent))
                }
                LIMIT
                """ + (limit + 1), limit + 1);
        if (result.rows().size() > limit) return "TOO_BIG";
        var cyclic = NamedSubclassCycles.find(result.rows());
        if (cyclic.size() > room()) return "TOO_MANY";
        for (String iri : cyclic) {
            current.add(new Finding("SUBCLASS_CYCLE", iri, "CLASS", null,
                    "http://www.w3.org/2000/01/rdf-schema#subClassOf",
                    "This named class participates in an asserted subclass cycle."));
        }
        return null;
    }

    private String imports(HealthImportEvidence evidence) {
        int limit = HealthImportEvidence.MAX_IMPORTS + 1;
        var result = select("""
                SELECT DISTINCT ?import (isIRI(?import) AS ?iri)
                WHERE { ?ontology owl:imports ?import }
                LIMIT
                """ + limit, limit);
        if (result.rows().isEmpty() && !result.truncated()) return null;
        boolean unverified = result.truncated() || result.rows().size() > HealthImportEvidence.MAX_IMPORTS;
        for (var row : result.rows()) {
            String iri = row.get("import");
            if (!"true".equals(row.get("iri"))) {
                unverified = true;
            } else if (evidence != null && evidence.failed().contains(iri)) {
                current.add(new Finding("BROKEN_IMPORT", iri, null, null,
                        "http://www.w3.org/2002/07/owl#imports", "The import could not be loaded for this saved version."));
            } else if (evidence == null || !evidence.loaded().contains(iri)) {
                current.add(new Finding(IMPORT_NOT_CHECKED, iri, null, null, "http://www.w3.org/2002/07/owl#imports",
                        "This import was not loaded for this saved version, so it was not checked."));
            }
        }
        return unverified ? "IMPORT_RESOLUTION_UNVERIFIED" : null;
    }
}
