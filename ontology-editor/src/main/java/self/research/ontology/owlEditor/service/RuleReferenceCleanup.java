package self.research.ontology.owlEditor.service;

import lombok.extern.slf4j.Slf4j;
import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDFS;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQuery;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import self.research.ontology.owlEditor.service.delta.DeltaSparql;
import self.research.ontology.owlEditor.service.delta.ExactDelta;
import self.research.ontology.owlEditor.util.SparqlSafety;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Slf4j
final class RuleReferenceCleanup {

    private static final Set<String> ENTITY_DELETES = Set.of("deleteClass", "deleteObjectProperty",
            "deleteDataProperty", "deleteIndividual", "deleteDatatype");
    private static final String PREFIXES = "PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
            + "PREFIX owl: <http://www.w3.org/2002/07/owl#>\n"
            + "PREFIX swrl: <http://www.w3.org/2003/11/swrl#>\n";
    private static final String ATOMS = "(swrl:body|swrl:head)/rdf:rest*/rdf:first";
    private static final String EXPRESSION_STEPS = "owl:someValuesFrom|owl:allValuesFrom|owl:onProperty|owl:onProperties"
            + "|owl:hasValue|owl:onClass|owl:onDataRange|owl:intersectionOf|owl:unionOf|owl:complementOf"
            + "|owl:datatypeComplementOf|owl:oneOf|owl:inverseOf|owl:onDatatype|owl:withRestrictions|rdf:first|rdf:rest";
    private static final String STRUCTURE_STEPS = "swrl:body|swrl:head|swrl:arguments|swrl:classPredicate"
            + "|swrl:propertyPredicate|swrl:dataRange|" + EXPRESSION_STEPS;

    record RuleUse(Resource node, String name, Model triples) {
    }

    private final SparqlDatasetService datasetService;

    RuleReferenceCleanup(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    static boolean appliesTo(String opType) {
        return opType != null && ENTITY_DELETES.contains(opType);
    }

    String deleteSparql(String projectId, String opType, String iri, String draftGraphUri) {
        if (!appliesTo(opType) || iri == null || iri.isBlank()) {
            return "";
        }
        try {
            SparqlDatasetService.ProjectGraphTarget target = datasetService.graphTarget(projectId);
            String graph = draftGraphUri != null && !draftGraphUri.isBlank() ? draftGraphUri : target.graphUri();
            try (RepositoryConnection connection = TolerantRdfParsing.apply(target.repository().getConnection())) {
                List<RuleUse> uses = rulesUsing(connection, iri, graph);
                if (uses.isEmpty()) {
                    return "";
                }
                Model delete = new LinkedHashModel();
                uses.forEach(use -> delete.addAll(use.triples()));
                if (delete.size() >= Limit.MAX_DELTA_TRIPLES.value() || !DeltaSparql.isRenderable(delete)
                        || !fitsExactHistory(connection, graph)) {
                    log.warn("[MUTATION] {} rule(s) use {} but removing them could not be undone exactly; they are left in place",
                            uses.size(), iri);
                    return "";
                }
                log.info("[MUTATION] Deleting {} rule(s) that use {}: {}", uses.size(), iri,
                        uses.stream().map(RuleUse::name).toList());
                return DeltaSparql.forward(new ExactDelta(delete, new LinkedHashModel()));
            }
        } catch (RuntimeException e) {
            log.warn("[MUTATION] Could not look up rules that use {} in project {}: {}", iri, projectId, e.getMessage());
            return "";
        }
    }

    static List<RuleUse> rulesUsing(RepositoryConnection connection, String iri, String graphUri) {
        IRI entity = SimpleValueFactory.getInstance().createIRI(SparqlSafety.safeIri(iri));
        Map<Resource, Model> found = new LinkedHashMap<>();
        TupleQuery query = connection.prepareTupleQuery(closureQuery(entity.stringValue(), graphUri));
        query.setIncludeInferred(false);
        try (TupleQueryResult rows = query.evaluate()) {
            while (rows.hasNext()) {
                BindingSet row = rows.next();
                if (row.getValue("imp") instanceof Resource imp && row.getValue("s") instanceof Resource s
                        && row.getValue("p") instanceof IRI p && row.getValue("o") != null) {
                    found.computeIfAbsent(imp, key -> new LinkedHashModel()).add(s, p, row.getValue("o"));
                }
            }
        }
        List<RuleUse> uses = new ArrayList<>();
        for (Map.Entry<Resource, Model> entry : found.entrySet()) {
            Resource imp = entry.getKey();
            Model rule = AnonymousAxiomDelete.subtree(entry.getValue(), imp);
            if (!mentions(rule, imp, entity)) {
                continue;
            }
            for (Resource reification : entry.getValue().filter(null, OWL.ANNOTATEDSOURCE, imp).subjects()) {
                rule.addAll(AnonymousAxiomDelete.subtree(entry.getValue(), reification));
            }
            uses.add(new RuleUse(imp, name(rule, imp), rule));
        }
        return uses;
    }

    static String closureQuery(String iri, String graphUri) {
        String from = graphUri == null || graphUri.isBlank() ? "" : "FROM <" + graphUri + ">\n";
        String anchor = "?imp a swrl:Imp . FILTER EXISTS { ?imp " + ATOMS + " ?m . { ?m ?mp <" + iri + "> } UNION "
                + "{ ?m ?mp ?me . FILTER(isBlank(?me)) ?me (" + EXPRESSION_STEPS + ")+ <" + iri + "> } } ";
        return PREFIXES + "SELECT DISTINCT ?imp ?s ?p ?o\n" + from + "WHERE {\n"
                + "  { " + anchor + "?imp ?p ?o . BIND(?imp AS ?s) }\n"
                + "  UNION { " + anchor + "?imp (" + STRUCTURE_STEPS + ")+ ?s . FILTER(isBlank(?s)) ?s ?p ?o }\n"
                + "  UNION { " + anchor + "?s owl:annotatedSource ?imp . ?s ?p ?o }\n"
                + "}";
    }

    private static boolean mentions(Model rule, Resource imp, IRI entity) {
        for (Statement statement : rule.filter(null, null, entity)) {
            if (!statement.getSubject().equals(imp)) {
                return true;
            }
        }
        return false;
    }

    private static String name(Model rule, Resource imp) {
        for (Statement statement : rule.filter(imp, RDFS.LABEL, null)) {
            if (statement.getObject() instanceof Literal literal) {
                return literal.getLabel();
            }
        }
        return null;
    }

    private static boolean fitsExactHistory(RepositoryConnection connection, String graphUri) {
        String query = "SELECT ?s FROM <" + graphUri + "> WHERE { ?s ?p ?o } OFFSET "
                + Limit.WHOLE_GRAPH_MAX_TRIPLES.value() + " LIMIT 1";
        TupleQuery tuple = connection.prepareTupleQuery(query);
        tuple.setIncludeInferred(false);
        try (TupleQueryResult rows = tuple.evaluate()) {
            return !rows.hasNext();
        }
    }
}
