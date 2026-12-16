package self.research.ontology.reasoner.service;

import org.semanticweb.owlapi.formats.NTriplesDocumentFormat;
import org.semanticweb.owlapi.io.StreamDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyCreationException;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import self.research.ontology.common.profile.TripleBudgetInputStream;

final class BudgetedParseLoader {

    private BudgetedParseLoader() {
    }

    static OWLOntology load(EditorClient editorClient, OWLOntologyManager manager, String projectId, String userId,
                            long maxTriples) {
        return editorClient.loadOntologyStream(projectId, userId, in -> {
            try {
                StreamDocumentSource source = new StreamDocumentSource(
                        maxTriples > 0 ? new TripleBudgetInputStream(in, maxTriples) : in,
                        IRI.create("urn:ontocode:load:" + projectId),
                        new NTriplesDocumentFormat(),
                        "application/n-triples");
                return manager.loadOntologyFromOntologyDocument(source);
            } catch (OWLOntologyCreationException e) {
                var exceeded = TripleBudgetInputStream.Exceeded.in(e);
                if (exceeded != null) {
                    throw exceeded;
                }
                throw new RuntimeException("Failed to load ontology for project " + projectId + ": " + e.getMessage(), e);
            }
        });
    }
}
