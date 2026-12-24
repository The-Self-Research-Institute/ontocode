package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.BNode;
import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.ValueFactory;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.model.util.Models;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.model.vocabulary.RDFS;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import self.research.ontology.owlEditor.service.delta.DeltaSparql;
import self.research.ontology.owlEditor.service.delta.ExactDelta;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

final class AnonymousAxiomDelete {

    enum Kind {
        SUB_CLASS_OF(RDFS.SUBCLASSOF, "subClassOfAxioms"),
        EQUIVALENT_TO(OWL.EQUIVALENTCLASS, "equivalentClassesAxioms"),
        DISJOINT_WITH(OWL.DISJOINTWITH, "disjointClassesAxioms"),
        GENERAL_CLASS_AXIOM(null, "generalClassAxioms");

        final IRI predicate;
        final String detailsKey;

        Kind(IRI predicate, String detailsKey) {
            this.predicate = predicate;
            this.detailsKey = detailsKey;
        }

        static Kind forAxiomType(String axiomType) {
            if ("EquivalentTo".equals(axiomType)) {
                return EQUIVALENT_TO;
            }
            if ("DisjointWith".equals(axiomType)) {
                return DISJOINT_WITH;
            }
            if ("GeneralClassAxiom".equals(axiomType)) {
                return GENERAL_CLASS_AXIOM;
            }
            return SUB_CLASS_OF;
        }
    }

    static final int DEPTH = 16;
    private static final String LOCAL_PROJECT = "local-anonymous-axiom";
    private static final String GCA_MENTION_PATH =
            "(rdf:first|rdf:rest|owl:intersectionOf|owl:unionOf|owl:complementOf|owl:someValuesFrom|owl:allValuesFrom|owl:onClass)+";
    private static final String PREFIXES = "PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
            + "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n"
            + "PREFIX owl: <http://www.w3.org/2002/07/owl#>\n";
    private static final Set<String> VOCABULARY = Set.of(RDF.NAMESPACE, RDFS.NAMESPACE, OWL.NAMESPACE,
            "http://www.w3.org/2001/XMLSchema#");
    private static final ValueFactory VF = SimpleValueFactory.getInstance();

    private final SparqlDatasetService datasetService;

    AnonymousAxiomDelete(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    String deleteSparql(String projectId, String classIri, Kind kind, String definition, String graphUri) {
        if (classIri == null || classIri.isBlank() || definition == null || definition.isBlank()) {
            throw new AxiomNotFoundException("Nothing identifies the axiom to delete. Refresh the class and try again.");
        }
        Catalog catalog = read(projectId, classIri, kind, graphUri);
        Model context = labelsAndTypes(projectId, classIri, catalog.axioms.values(), graphUri);
        List<Model> matched = new ArrayList<>();
        for (Model axiom : catalog.axioms.values()) {
            if (complete(axiom) && rendersAs(classIri, kind, axiom, context, definition.trim())) {
                matched.add(axiom);
            }
        }
        if (matched.isEmpty()) {
            throw new AxiomNotFoundException("\"" + definition + "\" was not found on this class. It may have been changed "
                    + "already; refresh the class and try again.");
        }
        Model first = withoutAnchor(matched.get(0), classIri, kind);
        for (Model other : matched.subList(1, matched.size())) {
            if (!Models.isomorphic(first, withoutAnchor(other, classIri, kind))) {
                throw new AxiomNotFoundException("More than one different axiom shows as \"" + definition
                        + "\". Delete it from Code View instead.");
            }
        }
        Model delete = new LinkedHashModel();
        matched.forEach(delete::addAll);
        for (Model reification : catalog.reifications.values()) {
            Value target = reification.filter(null, OWL.ANNOTATEDTARGET, null).objects().stream().findFirst().orElse(null);
            if (target instanceof Resource resource && Models.isomorphic(subtree(reification, resource), first)) {
                delete.addAll(reification);
            }
        }
        return DeltaSparql.forward(new ExactDelta(delete, new LinkedHashModel()));
    }

    private record Catalog(Map<String, Model> axioms, Map<String, Model> reifications) {}

    private Catalog read(String projectId, String classIri, Kind kind, String graphUri) {
        Map<String, Model> axioms = new LinkedHashMap<>();
        Map<String, Model> reifications = new LinkedHashMap<>();
        IRI anchorClass = VF.createIRI(classIri);
        try (TupleQueryResult rows = datasetService.execSelect(projectId, catalogQuery(classIri, kind, graphUri))) {
            while (rows.hasNext()) {
                BindingSet row = rows.next();
                Value root = row.getValue("root");
                Value subject = row.getValue("s");
                Value predicate = row.getValue("p");
                Value object = row.getValue("o");
                if (!(root instanceof BNode rootNode) || !(subject instanceof Resource s) || !(predicate instanceof IRI p) || object == null) {
                    continue;
                }
                boolean reification = "reification".equals(String.valueOf(row.getValue("role") == null ? "" : row.getValue("role").stringValue()));
                Map<String, Model> target = reification ? reifications : axioms;
                Model model = target.computeIfAbsent(rootNode.getID(), id -> {
                    Model created = new LinkedHashModel();
                    if (!reification && kind.predicate != null) {
                        created.add(anchorClass, kind.predicate, rootNode);
                    }
                    return created;
                });
                model.add(s, p, object);
            }
        }
        return new Catalog(axioms, reifications);
    }

    static String catalogQuery(String classIri, Kind kind, String graphUri) {
        String from = graphUri == null || graphUri.isBlank() ? "" : "FROM <" + graphUri + ">\n";
        List<String> anchors = new ArrayList<>();
        if (kind.predicate != null) {
            anchors.add("<" + classIri + "> <" + kind.predicate + "> ?root . FILTER(isBlank(?root)) BIND(\"axiom\" AS ?role)");
            anchors.add("?root owl:annotatedSource <" + classIri + "> ; owl:annotatedProperty <" + kind.predicate
                    + "> . FILTER(isBlank(?root)) BIND(\"reification\" AS ?role)");
        } else {
            anchors.add("?root rdfs:subClassOf <" + classIri + "> . FILTER(isBlank(?root)) BIND(\"axiom\" AS ?role)");
            anchors.add("?root " + GCA_MENTION_PATH + " <" + classIri + "> . ?root rdfs:subClassOf ?gcaSuper . "
                    + "FILTER(isBlank(?root)) BIND(\"axiom\" AS ?role)");
        }
        return PREFIXES + "SELECT ?root ?role ?s ?p ?o\n" + from + "WHERE {\n" + closure(anchors) + "\n}";
    }

    static String ownExpressionsDelete(String classIri) {
        return "DELETE { ?s ?p ?o }\nWHERE {\n" + closure(List.of(
                "<" + classIri + "> (rdfs:subClassOf|owl:equivalentClass|owl:disjointWith) ?root . FILTER(isBlank(?root))",
                "?root (rdfs:subClassOf|owl:annotatedSource) <" + classIri + "> . FILTER(isBlank(?root))")) + "\n}";
    }

    static String logicalExpressionsDelete(String iri, List<String> ownPredicates, List<String> sharedPredicates) {
        String own = String.join("|", ownPredicates);
        String ownList = String.join(", ", ownPredicates);
        String sharedList = String.join(", ", sharedPredicates);
        return "DELETE { ?s ?p ?o }\nWHERE {\n" + closure(List.of(
                "<" + iri + "> (" + own + ") ?root . FILTER(isBlank(?root))",
                "?root owl:annotatedSource <" + iri + "> ; owl:annotatedProperty ?ap . FILTER(isBlank(?root) && ?ap IN (" + ownList + "))",
                "?root owl:annotatedTarget <" + iri + "> ; owl:annotatedProperty ?ap . FILTER(isBlank(?root) && ?ap IN (" + sharedList + "))"))
                + "\n}";
    }

    private static String closure(List<String> anchors) {
        StringBuilder where = new StringBuilder();
        for (String anchor : anchors) {
            for (int depth = 0; depth <= DEPTH; depth++) {
                if (!where.isEmpty()) {
                    where.append("\n  UNION\n");
                }
                where.append("  { ").append(anchor).append(' ');
                String previous = "?root";
                for (int level = 1; level <= depth; level++) {
                    String node = "?n" + level;
                    where.append(previous).append(" ?e").append(level).append(' ').append(node)
                            .append(" . FILTER(isBlank(").append(node).append(")) ");
                    previous = node;
                }
                where.append(previous).append(" ?p ?o . BIND(").append(previous).append(" AS ?s) }");
            }
        }
        return where.toString();
    }

    private Model labelsAndTypes(String projectId, String classIri, Iterable<Model> axioms, String graphUri) {
        Set<String> iris = new LinkedHashSet<>();
        iris.add(classIri);
        for (Model axiom : axioms) {
            for (Statement statement : axiom) {
                collect(iris, statement.getSubject());
                collect(iris, statement.getObject());
            }
        }
        Model context = new LinkedHashModel();
        if (iris.isEmpty()) {
            return context;
        }
        StringBuilder values = new StringBuilder();
        for (String iri : iris) {
            values.append(" <").append(iri).append('>');
        }
        String from = graphUri == null || graphUri.isBlank() ? "" : "FROM <" + graphUri + ">\n";
        String query = PREFIXES + "SELECT ?x ?p ?o\n" + from + "WHERE { VALUES ?x {" + values + " } ?x ?p ?o . "
                + "FILTER(?p IN (rdf:type, rdfs:label)) }";
        try (TupleQueryResult rows = datasetService.execSelect(projectId, query)) {
            while (rows.hasNext()) {
                BindingSet row = rows.next();
                if (row.getValue("x") instanceof IRI x && row.getValue("p") instanceof IRI p && row.getValue("o") != null) {
                    context.add(x, p, row.getValue("o"));
                }
            }
        }
        return context;
    }

    private static void collect(Set<String> iris, Value value) {
        if (value instanceof IRI iri && VOCABULARY.stream().noneMatch(ns -> iri.stringValue().startsWith(ns))) {
            iris.add(iri.stringValue());
        }
    }

    static boolean complete(Model axiom) {
        Set<Resource> subjects = new HashSet<>(axiom.subjects());
        for (Statement statement : axiom) {
            if (statement.getObject() instanceof BNode node && !subjects.contains(node)) {
                return false;
            }
        }
        return true;
    }

    private static boolean rendersAs(String classIri, Kind kind, Model axiom, Model context, String definition) {
        Model local = new LinkedHashModel(context);
        local.addAll(axiom);
        try (LocalGraphDatasetService store = new LocalGraphDatasetService(local)) {
            Object entries = new OntologyQueryService(store, null).classDetails(LOCAL_PROJECT, classIri).get(kind.detailsKey);
            if (!(entries instanceof List<?> list)) {
                return false;
            }
            for (Object entry : list) {
                if (entry instanceof Map<?, ?> map && definition.equals(Objects.toString(map.get("definition"), "").trim())) {
                    return true;
                }
            }
            return false;
        }
    }

    private static Model withoutAnchor(Model axiom, String classIri, Kind kind) {
        Model copy = new LinkedHashModel(axiom);
        if (kind.predicate != null) {
            copy.remove(VF.createIRI(classIri), kind.predicate, null);
        }
        return copy;
    }

    static Model subtree(Model model, Resource root) {
        Model out = new LinkedHashModel();
        Deque<Resource> pending = new ArrayDeque<>();
        Set<Resource> seen = new HashSet<>();
        pending.add(root);
        while (!pending.isEmpty()) {
            Resource node = pending.poll();
            if (!seen.add(node)) {
                continue;
            }
            for (Statement statement : model.filter(node, null, null)) {
                out.add(statement);
                if (statement.getObject() instanceof BNode child) {
                    pending.add(child);
                }
            }
        }
        return out;
    }
}
