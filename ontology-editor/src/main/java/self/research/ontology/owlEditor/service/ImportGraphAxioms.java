package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.util.OWLFormatConverter;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.semanticweb.owlapi.formats.NTriplesDocumentFormat;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.MissingImportHandlingStrategy;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyLoaderConfiguration;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

final class ImportGraphAxioms {

    private static final Logger log = LoggerFactory.getLogger(ImportGraphAxioms.class);

    private ImportGraphAxioms() {
    }

    static int mergeInto(OWLOntology target, SparqlDatasetService datasetService, String projectId) {
        if (datasetService == null || target == null) {
            return 0;
        }
        java.util.List<String> graphs;
        try {
            graphs = datasetService.mainImportGraphUris(projectId);
        } catch (RuntimeException e) {
            log.warn("[Imports] Could not list import graphs for project {}: {}", projectId, e.getMessage());
            return 0;
        }
        int added = 0;
        for (String graphUri : graphs) {
            try {
                String triples = datasetService.exportNamedGraph(projectId, graphUri, RDFFormat.NTRIPLES);
                if (triples == null || triples.isBlank()) {
                    continue;
                }
                OWLOntologyManager scratch = OWLFormatConverter.createManagerWithAllowedImports();
                scratch.setOntologyLoaderConfiguration(new OWLOntologyLoaderConfiguration()
                        .setMissingImportHandlingStrategy(MissingImportHandlingStrategy.SILENT));
                OWLOntology imported = scratch.loadOntologyFromOntologyDocument(
                        new StringDocumentSource(triples, IRI.create(graphUri), new NTriplesDocumentFormat(), null));
                int before = target.getAxiomCount();
                target.getOWLOntologyManager().addAxioms(target, imported.axioms());
                added += target.getAxiomCount() - before;
            } catch (Exception e) {
                log.warn("[Imports] Could not read import graph {} for project {}: {}", graphUri, projectId, e.getMessage());
            }
        }
        return added;
    }
}
