package self.research.ontology.owlEditor.service;

import lombok.extern.slf4j.Slf4j;
import org.eclipse.rdf4j.query.parser.sparql.ast.ASTOperationContainer;
import org.eclipse.rdf4j.query.parser.sparql.ast.ParseException;
import org.eclipse.rdf4j.query.parser.sparql.ast.SyntaxTreeBuilder;
import org.springframework.stereotype.Component;

import java.util.regex.Pattern;

@Slf4j
@Component
public class SparqlQueryBase {

    private static final int MAX_BASE_LENGTH = 2_000;
    private static final int MAX_TEXT_LENGTH = 1_000_000;
    private static final Pattern RELATIVE_ADDRESS =
            Pattern.compile("<(?![A-Za-z][A-Za-z0-9+.\\-]*:)[^<>\"{}|^`\\x00-\\x20]*+>");
    private static final Pattern USABLE_BASE = Pattern.compile(
            "[A-Za-z][A-Za-z0-9+.\\-]*://[^<>\"{}|\\\\^`\\x00-\\x20/?#]+[^<>\"{}|\\\\^`\\x00-\\x20]*+");
    private static final Pattern DOT_SEGMENT = Pattern.compile("/\\.{1,2}(?:[/?]|$)");

    @FunctionalInterface
    private interface FirstOperation {
        ASTOperationContainer of(String text) throws ParseException;
    }

    private static final FirstOperation QUERY = SyntaxTreeBuilder::parseQuery;
    private static final FirstOperation UPDATE = text -> {
        var operations = SyntaxTreeBuilder.parseUpdateSequence(text).getUpdateContainers();
        return operations.isEmpty() ? null : operations.get(0);
    };

    private final OntologyMetadataService metadata;
    private final SparqlDatasetService datasets;
    private final HeavyWorkAdmission admission;

    public SparqlQueryBase(OntologyMetadataService metadata, SparqlDatasetService datasets, HeavyWorkAdmission admission) {
        this.metadata = metadata;
        this.datasets = datasets;
        this.admission = admission;
    }

    public String query(String projectId, String text) {
        return query(projectId, text, SparqlQueryContext.wantsDraft(), SparqlQueryContext.getUserId());
    }

    String query(String projectId, String text, boolean draft, String userId) {
        return needsBase(decoded(text), QUERY) ? withBase(text, ontologyIri(projectId, draft, userId)) : text;
    }

    public String update(String projectId, String text, boolean draft, String userId) {
        return needsBase(text, UPDATE) ? withBase(text, ontologyIri(projectId, draft, userId)) : text;
    }

    public static String queryWithBase(String text, String ontologyIri) {
        return needsBase(decoded(text), QUERY) ? withBase(text, ontologyIri) : text;
    }

    public static String updateWithBase(String text, String ontologyIri) {
        return needsBase(text, UPDATE) ? withBase(text, ontologyIri) : text;
    }

    private static String withBase(String text, String ontologyIri) {
        String base = usableBase(ontologyIri);
        return base == null ? text : "BASE <" + base + "> " + text;
    }

    private static boolean needsBase(String readable, FirstOperation parser) {
        if (!mayNeedBase(readable)) {
            return false;
        }
        try {
            ASTOperationContainer first = parser.of(readable);
            return first != null && first.getBaseDecl() == null;
        } catch (OutOfMemoryError e) {
            throw e;
        } catch (ParseException | RuntimeException | Error e) {
            return false;
        }
    }

    private static String decoded(String text) {
        return text == null || text.length() > MAX_TEXT_LENGTH ? text : SparqlQueryGuard.decodeUnicodeEscapes(text);
    }

    private static boolean mayNeedBase(String text) {
        return text != null && text.length() <= MAX_TEXT_LENGTH && RELATIVE_ADDRESS.matcher(text).find();
    }

    static String usableBase(String ontologyIri) {
        if (ontologyIri == null || ontologyIri.length() > MAX_BASE_LENGTH || !USABLE_BASE.matcher(ontologyIri).matches()) {
            return null;
        }
        int fragment = ontologyIri.indexOf('#');
        String base = fragment < 0 ? ontologyIri : ontologyIri.substring(0, fragment);
        if (DOT_SEGMENT.matcher(base).find()) {
            return null;
        }
        try {
            return new org.eclipse.rdf4j.common.net.ParsedIRI(base).isAbsolute()
                    && org.apache.jena.irix.IRIx.create(base).isAbsolute() ? base : null;
        } catch (java.net.URISyntaxException | RuntimeException e) {
            return null;
        }
    }

    private String ontologyIri(String projectId, boolean draft, String userId) {
        try (var hold = admission.admitSparql(userId)) {
            return declaredOntologyIri(projectId, draft, userId);
        }
    }

    private String declaredOntologyIri(String projectId, boolean draft, String userId) {
        var scope = new StorageManager.ContentScope(draft, userId);
        try (AssistantReadScope ignored = AssistantReadScope.enter(scope)) {
            String iri = metadata.currentOntologyIri(projectId, draft, userId);
            return usableBase(iri) != null && datasets.execAsk(projectId,
                    "ASK { <" + iri + "> a <http://www.w3.org/2002/07/owl#Ontology> }") ? iri : null;
        } catch (RuntimeException e) {
            log.warn("Could not read the ontology IRI of project {} for a query with short addresses: {}",
                    projectId, e.getMessage());
            return null;
        }
    }
}
