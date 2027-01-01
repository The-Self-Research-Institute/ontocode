package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.query.TupleQuery;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.parameters.Imports;
import org.springframework.stereotype.Service;
import self.research.ontology.common.owl.ManchesterNames;
import self.research.ontology.owlEditor.cache.ProjectOntologyCache;
import self.research.ontology.owlEditor.service.OntologyMutationService.MutationOp;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Predicate;

@Service
public class LabelRenames {

    static final String TYPE = "updateClassLabel";
    private static final String XSD_STRING = "http://www.w3.org/2001/XMLSchema#string";
    private static final int QUERY_SECONDS = 10;

    private final SparqlDatasetService datasetService;
    private final Optional<ProjectOntologyCache> ontologyCache;
    private final Optional<DesktopOwlApiMutationService> desktop;

    public LabelRenames(SparqlDatasetService datasetService, Optional<ProjectOntologyCache> ontologyCache,
                        Optional<DesktopOwlApiMutationService> desktop) {
        this.datasetService = datasetService;
        this.ontologyCache = ontologyCache;
        this.desktop = desktop;
    }

    record Name(String text, String language, String datatype) {
    }

    private record Names(List<Name> own, List<Name> imported) {
    }

    public List<MutationOp> resolve(String projectId, boolean draft, String userId, List<MutationOp> ops) {
        if (ops == null || ops.stream().noneMatch(op -> TYPE.equals(op.type()))) {
            return ops;
        }
        Map<String, Names> known = new HashMap<>();
        List<MutationOp> resolved = new ArrayList<>(ops.size());
        for (MutationOp op : ops) {
            if (!TYPE.equals(op.type()) || op.iri() == null || op.label() == null) {
                resolved.add(op);
                continue;
            }
            Names names = known.computeIfAbsent(op.iri(), iri -> names(projectId, draft, userId, iri));
            Optional<Name> replaced = replaced(op, names);
            replaced.ifPresent(names.own()::remove);
            Name added = new Name(op.label(), replaced.map(Name::language).orElse(""), replaced.map(Name::datatype).orElse(null));
            names.own().add(added);
            resolved.add(withOld(op, replaced));
        }
        return resolved;
    }

    private static Optional<Name> replaced(MutationOp op, Names names) {
        if (names.own().isEmpty()) {
            return Optional.empty();
        }
        String old = op.oldValue();
        if (old == null || old.isBlank()) {
            return best(names.own(), name -> true);
        }
        Optional<Name> match = best(names.own(), name -> name.text().equals(old))
                .or(() -> best(names.own(), name -> name.text().strip().equals(old.strip())));
        if (match.isEmpty() && names.imported().stream().noneMatch(name -> name.text().equals(old))) {
            throw new AxiomNotFoundException("The name \"" + old + "\" has changed in the meantime, so nothing was saved. "
                    + "Refresh and try again.");
        }
        return match;
    }

    private static Optional<Name> best(List<Name> names, Predicate<Name> wanted) {
        return names.stream().filter(wanted).min(ManchesterNames.bestLabelFirst(Name::language, Name::text));
    }

    private static MutationOp withOld(MutationOp op, Optional<Name> old) {
        return new MutationOp(op.type(), op.iri(), op.label(), op.parent(), op.property(), op.value(), op.target(),
                op.classIri(), op.restrictionType(), op.cardinality(), op.axiomType(), old.map(Name::text).orElse(null),
                old.map(Name::language).orElse(null), old.map(Name::datatype).orElse(null), op.ancestorIri());
    }

    private Names names(String projectId, boolean draft, String userId, String iri) {
        if (!draft && desktop.map(service -> service.isAuthoritative(projectId)).orElse(false)) {
            Optional<OWLOntology> ontology = ontologyCache.flatMap(cache -> cache.get(projectId)).map(ProjectOntologyCache.CachedOntology::ontology);
            if (ontology.isPresent()) {
                return new Names(inMemory(ontology.get(), iri, Imports.EXCLUDED), inMemory(ontology.get(), iri, Imports.INCLUDED));
            }
        }
        return new Names(stored(projectId, draft, userId, iri), List.of());
    }

    private static List<Name> inMemory(OWLOntology ontology, String iri, Imports imports) {
        List<Name> found = new ArrayList<>();
        ontology.annotationAssertionAxioms(IRI.create(iri), imports)
                .filter(axiom -> axiom.getProperty().isLabel())
                .flatMap(axiom -> axiom.getValue().asLiteral().stream())
                .forEach(literal -> found.add(new Name(literal.getLiteral(), literal.getLang(), datatype(literal))));
        return found;
    }

    static List<? extends OWLAxiom> oldNames(OWLOntology ontology, MutationOp op) {
        return ontology.annotationAssertionAxioms(IRI.create(op.iri())).filter(axiom -> axiom.getProperty().isLabel()
                && axiom.getValue().asLiteral().filter(name -> isOldName(op, name)).isPresent()).toList();
    }

    private static boolean isOldName(MutationOp op, OWLLiteral literal) {
        String language = op.language() == null ? "" : op.language();
        return literal.getLiteral().equals(op.oldValue()) && literal.getLang().equalsIgnoreCase(language)
                && Objects.equals(datatype(literal), op.datatype());
    }

    private static String datatype(OWLLiteral literal) {
        return literal.isRDFPlainLiteral() || literal.hasLang() ? null : special(literal.getDatatype().getIRI().toString());
    }

    private List<Name> stored(String projectId, boolean draft, String userId, String iri) {
        SparqlDatasetService.ProjectGraphTarget target = datasetService.graphTarget(projectId);
        String graph = draft ? datasetService.getDraftGraphUri(projectId, userId) : target.graphUri();
        List<Name> found = new ArrayList<>();
        try (RepositoryConnection connection = target.repository().getConnection()) {
            TupleQuery query = connection.prepareTupleQuery("SELECT DISTINCT ?name WHERE { GRAPH <" + graph + "> { <" + iri
                    + "> " + EntityTextLookup.LABEL + " ?name . FILTER(isLiteral(?name)) } }");
            query.setMaxExecutionTime(QUERY_SECONDS);
            try (TupleQueryResult rows = query.evaluate()) {
                while (rows.hasNext()) {
                    if (rows.next().getValue("name") instanceof Literal name) {
                        String language = name.getLanguage().orElse("");
                        found.add(new Name(name.stringValue(), language,
                                language.isEmpty() ? special(name.getDatatype().stringValue()) : null));
                    }
                }
            }
        }
        return found;
    }

    private static String special(String datatype) {
        return XSD_STRING.equals(datatype) ? null : datatype;
    }
}
