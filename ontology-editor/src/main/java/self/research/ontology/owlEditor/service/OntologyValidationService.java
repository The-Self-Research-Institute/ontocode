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

    public HealthFindings inspectSavedGraph(String projectId, HealthScanOptions options) {
        return inspectGraph(options,
                (query, timeout, rows, bytes) -> datasetService.execSelectCapped(projectId, query, timeout, rows, bytes), null);
    }

    HealthFindings inspectGraph(HealthScanOptions options, Select select, HealthImportEvidence evidence) {
        return HealthGraphScan.run(select, evidence, options);
    }

    @FunctionalInterface
    interface Select {
        SparqlDatasetService.CappedSparqlResult run(String query, int timeout, int rows, long bytes);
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

    public record Finding(String code, String entityIri, String entityType, String entityLabel, String propertyIri, String message,
                          Long occurrences) {
        public Finding(String code, String entityIri, String entityType, String entityLabel, String propertyIri, String message) {
            this(code, entityIri, entityType, entityLabel, propertyIri, message, null);
        }
    }

    public record HealthFindings(List<Finding> findings, List<HealthReportService.CheckResult> checks) {
        boolean checkedAtAvailable() {
            return checks.stream().anyMatch(check -> List.of("COMPLETE", "FAILED").contains(check.status()));
        }
    }

    enum Check {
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
                FILTER(!STRSTARTS(STR(?entity), "urn:citation:"))
                  FILTER(?entity NOT IN (<http://purl.org/ontology/bibo/Document>, <http://www.w3.org/ns/prov#Entity>))
                """, "http://www.w3.org/2000/01/rdf-schema#label", "This entity has no asserted rdfs:label.");

        private final String pattern;
        private final String propertyIri;
        private final String message;

        Check(String pattern, String propertyIri, String message) {
            this.pattern = pattern;
            this.propertyIri = propertyIri;
            this.message = message;
        }

        String pattern() {
            return pattern;
        }

        String propertyIri() {
            return propertyIri;
        }

        String message() {
            return message;
        }
    }
}

