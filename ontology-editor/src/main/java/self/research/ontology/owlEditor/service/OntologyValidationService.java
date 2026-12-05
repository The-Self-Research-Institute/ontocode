package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service
public class OntologyValidationService {

    private static final String PREFIXES = """
            PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>
            PREFIX owl:<http://www.w3.org/2002/07/owl#>
            PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>
            """;

    private final SparqlDatasetService datasetService;

    public OntologyValidationService(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    public Mono<Map<String, Object>> validateOntology(String projectId) {
        return Mono.zip(
                legacyCheck(projectId, Check.ISOLATED_CLASS, ""),
                legacyCheck(projectId, Check.UNUSED_PROPERTY, ""),
                legacyCheck(projectId, Check.MISSING_LABEL, " LIMIT 100")
        ).map(tuple -> Map.of(
                "orphanClasses", tuple.getT1(),
                "unusedProperties", tuple.getT2(),
                "missingLabels", tuple.getT3(),
                "circularDependencies", List.of(),
                "isValid", tuple.getT1().isEmpty() && tuple.getT2().isEmpty()
        ));
    }

    public HealthFindings inspectSavedGraph(String projectId, int maxIssues, long maxBytes, int timeoutSeconds) {
        long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(timeoutSeconds);
        return inspectGraph(maxIssues, maxBytes, deadline,
                (query, timeout, rows, bytes) -> datasetService.execSelectCapped(projectId, query, timeout, rows, bytes));
    }

    HealthFindings inspectGraph(int maxIssues, long maxBytes, long deadline, Select select) {
        return inspectGraph(maxIssues, maxBytes, deadline, select, null);
    }

    HealthFindings inspectGraph(int maxIssues, long maxBytes, long deadline, Select select, HealthImportEvidence evidence) {
        var scan = new SavedGraphScan(maxIssues, maxBytes, deadline, select);
        scan.inspect("SUBCLASS_CYCLE", scan::cycles);
        scan.inspect("MISSING_LABEL", scan::missingLabels);
        scan.inspect("IMPORT_RESOLUTION", () -> scan.imports(evidence));
        scan.inspect("ISOLATED_CLASS", () -> scan.entities(Check.ISOLATED_CLASS, "BIND(\"CLASS\" AS ?entityType)"));
        scan.inspect("UNUSED_PROPERTY", () -> scan.entities(Check.UNUSED_PROPERTY, PROPERTY_TYPES));
        return new HealthFindings(List.copyOf(scan.findings), List.copyOf(scan.checks));
    }

    private static final String PROPERTY_TYPES = """
            VALUES (?owlType ?entityType) {
                (owl:ObjectProperty "OBJECT_PROPERTY") (owl:DatatypeProperty "DATA_PROPERTY")
            }
            ?entity a ?owlType .
            """;

    private static final String CLASS_AXIOM_USES = """
            FILTER NOT EXISTS {
                ?entity (owl:equivalentClass|^owl:equivalentClass|owl:disjointWith|^owl:disjointWith
                        |owl:complementOf|^owl:complementOf|^rdfs:domain|^rdfs:range
                        |^owl:someValuesFrom|^owl:allValuesFrom|^owl:onClass) ?related .
            }
            FILTER NOT EXISTS {
                ?expression (owl:intersectionOf|owl:unionOf|owl:disjointUnionOf)/rdf:rest*/rdf:first ?entity .
            }
            FILTER NOT EXISTS { ?entity (owl:intersectionOf|owl:unionOf|owl:disjointUnionOf|owl:oneOf) ?members }
            FILTER NOT EXISTS { ?axiom a owl:AllDisjointClasses ; owl:members/rdf:rest*/rdf:first ?entity }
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

    @FunctionalInterface
    interface Select {
        SparqlDatasetService.CappedSparqlResult run(String query, int timeout, int rows, long bytes);
    }

    private static final class SavedGraphScan {
        private final Select select;
        private final int maxIssues;
        private final long maxBytes;
        private final long deadline;
        private final List<Finding> findings = new ArrayList<>();
        private final List<HealthReportService.CheckResult> checks = new ArrayList<>();
        private long retainedBytes;

        private SavedGraphScan(int maxIssues, long maxBytes, long deadline, Select select) {
            this.select = select;
            this.maxIssues = maxIssues;
            this.maxBytes = maxBytes;
            this.deadline = deadline;
        }

        private void inspect(String code, java.util.function.Supplier<String> check) {
            String status = "COMPLETE";
            String reason = null;
            if (deadline - System.nanoTime() <= 0) {
                status = "SKIPPED";
                reason = "DEADLINE";
            } else {
                try {
                    reason = check.get();
                    if ("IMPORT_RESOLUTION_UNVERIFIED".equals(reason)) status = "UNAVAILABLE";
                    else if (reason != null) status = "INCOMPLETE";
                } catch (org.eclipse.rdf4j.query.QueryInterruptedException e) {
                    status = "TIMED_OUT";
                    reason = "DEADLINE";
                } catch (RuntimeException e) {
                    boolean timedOut = e.getCause() instanceof org.eclipse.rdf4j.query.QueryInterruptedException;
                    status = timedOut ? "TIMED_OUT" : "FAILED";
                    reason = timedOut ? "DEADLINE" : "CHECK_FAILED";
                }
            }
            checks.add(new HealthReportService.CheckResult(code, status, reason));
        }

        private SparqlDatasetService.CappedSparqlResult select(String query, int rows) {
            long nanos = deadline - System.nanoTime();
            if (nanos <= 0) throw new org.eclipse.rdf4j.query.QueryInterruptedException("Health check deadline");
            int seconds = Math.ceilDiv(nanos, 1_000_000_000L) > Integer.MAX_VALUE
                    ? Integer.MAX_VALUE : (int) Math.ceilDiv(nanos, 1_000_000_000L);
            return select.run(PREFIXES + query, seconds, rows, maxBytes);
        }

        private String missingLabels() {
            return entities(Check.MISSING_LABEL, """
                    VALUES (?owlType ?entityType) {
                        (owl:Class "CLASS") (owl:ObjectProperty "OBJECT_PROPERTY")
                        (owl:DatatypeProperty "DATA_PROPERTY") (owl:NamedIndividual "INDIVIDUAL")
                    }
                    ?entity a ?owlType .
                    FILTER NOT EXISTS {
                        ?entity <http://www.w3.org/2004/02/skos/core#prefLabel> ?preferred .
                        FILTER(isLiteral(?preferred))
                    }
                    """);
        }

        private String entities(Check check, String types) {
            int remaining = maxIssues - findings.size();
            String pattern = switch (check) {
                case MISSING_LABEL -> "FILTER NOT EXISTS { ?entity rdfs:label ?name . FILTER(isLiteral(?name)) }";
                case ISOLATED_CLASS -> check.pattern + CLASS_AXIOM_USES;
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
                    """ + pattern + types + label + """
                        FILTER(isIRI(?entity))
                    }
                    GROUP BY ?entity ?entityType
                    ORDER BY ?entity ?entityType
                    LIMIT
                    """ + (remaining + 1), Math.max(1, remaining));
            String message = check == Check.MISSING_LABEL
                    ? "This entity has no asserted rdfs:label or skos:prefLabel."
                    : check == Check.ISOLATED_CLASS ? "No asserted class relationship or instance was found." : check.message;
            for (var row : result.rows()) {
                String cap = retain(new Finding(check.name(), row.get("entity"), row.get("entityType"),
                        row.get("entityLabel"), check.propertyIri, message));
                if (cap != null) return cap;
            }
            if (!result.truncated()) return null;
            return "ROW_CAP_EXCEEDED".equals(result.capExceeded()) ? "ROW_LIMIT" : "BYTE_LIMIT";
        }

        private String cycles() {
            var result = select("""
                    SELECT DISTINCT ?child ?parent WHERE {
                        ?child rdfs:subClassOf ?parent .
                        FILTER(isIRI(?child) && isIRI(?parent))
                    }
                    LIMIT 20001
                    """, 20_000);
            if (result.truncated()) return "SUBCLASS_GRAPH_LIMIT";
            for (String iri : NamedSubclassCycles.find(result.rows())) {
                String cap = retain(new Finding("SUBCLASS_CYCLE", iri, "CLASS", null,
                        "http://www.w3.org/2000/01/rdf-schema#subClassOf",
                        "This named class participates in an asserted subclass cycle."));
                if (cap != null) return cap;
            }
            return null;
        }

        private String imports(HealthImportEvidence evidence) {
            int limit = evidence == null ? 1 : HealthImportEvidence.MAX_IMPORTS + 1;
            var result = select("""
                    SELECT DISTINCT ?import (isIRI(?import) AS ?iri)
                    WHERE { ?ontology owl:imports ?import }
                    LIMIT
                    """ + limit, limit);
            if (result.rows().isEmpty() && !result.truncated()) return null;
            if (evidence == null) return "IMPORT_RESOLUTION_UNVERIFIED";

            boolean unverified = result.truncated() || result.rows().size() > HealthImportEvidence.MAX_IMPORTS;
            for (var row : result.rows()) {
                String iri = row.get("import");
                if (!"true".equals(row.get("iri"))) {
                    unverified = true;
                } else if (evidence.failed().contains(iri)) {
                    String cap = retain(new Finding("BROKEN_IMPORT", iri, null, null,
                            "http://www.w3.org/2002/07/owl#imports", "The import could not be loaded for this saved version."));
                    if (cap != null) return cap;
                } else if (!evidence.loaded().contains(iri)) {
                    unverified = true;
                }
            }
            return unverified ? "IMPORT_RESOLUTION_UNVERIFIED" : null;
        }

        private String retain(Finding finding) {
            if (findings.size() >= maxIssues) return "ROW_LIMIT";
            long bytes = (finding.entityIri().length()
                    + (finding.entityLabel() == null ? 0L : finding.entityLabel().length())) * 4 + 512;
            if (bytes > maxBytes - retainedBytes) return "BYTE_LIMIT";
            retainedBytes += bytes;
            findings.add(finding);
            return null;
        }
    }
    private Mono<List<String>> legacyCheck(String projectId, Check check, String limit) {
        return Mono.fromCallable(() -> {
            String query = PREFIXES + "SELECT ?entity WHERE { " + check.pattern + " }" + limit;
            var values = new ArrayList<String>();
            try (TupleQueryResult result = datasetService.execSelect(projectId, query)) {
                while (result.hasNext()) {
                    Value value = result.next().getValue("entity");
                    if (value != null) {
                        values.add(value.isIRI() || value.isLiteral() ? value.stringValue() : value.toString());
                    }
                }
            }
            return values;
        });
    }

    public record Finding(String code, String entityIri, String entityType, String entityLabel, String propertyIri, String message) {
    }

    public record HealthFindings(List<Finding> findings, List<HealthReportService.CheckResult> checks) {
        boolean checkedAtAvailable() {
            return checks.stream().anyMatch(check -> List.of("COMPLETE", "INCOMPLETE", "TIMED_OUT").contains(check.status()));
        }
    }

    private enum Check {
        ISOLATED_CLASS("""
                ?entity a owl:Class .
                FILTER NOT EXISTS { ?entity rdfs:subClassOf ?parent }
                FILTER NOT EXISTS { ?child rdfs:subClassOf ?entity }
                FILTER NOT EXISTS { ?ind a ?entity }
                FILTER(?entity != owl:Thing)
                """, null, "This class has no asserted parent, child, or instance."),
        UNUSED_PROPERTY("""
                { ?entity a owl:ObjectProperty } UNION { ?entity a owl:DatatypeProperty }
                FILTER NOT EXISTS { ?s ?entity ?o . FILTER(?s != ?entity) }
                """, null, "This property is declared but has no asserted use."),
        MISSING_LABEL("""
                { ?entity a owl:Class } UNION
                { ?entity a owl:ObjectProperty } UNION
                { ?entity a owl:DatatypeProperty } UNION
                { ?entity a owl:NamedIndividual }
                FILTER NOT EXISTS { ?entity rdfs:label ?label }
                """, "http://www.w3.org/2000/01/rdf-schema#label", "This entity has no asserted rdfs:label.");

        private final String pattern;
        private final String propertyIri;
        private final String message;

        Check(String pattern, String propertyIri, String message) {
            this.pattern = pattern;
            this.propertyIri = propertyIri;
            this.message = message;
        }
    }
}

