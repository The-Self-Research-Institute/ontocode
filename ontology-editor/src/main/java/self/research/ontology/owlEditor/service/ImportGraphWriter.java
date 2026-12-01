package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.StringWriter;

@Service
public class ImportGraphWriter {

    private final SparqlDatasetService datasetService;
    private final boolean desktopMode;

    public ImportGraphWriter(SparqlDatasetService datasetService,
                             @Value("${ontocode.desktop.mode:false}") boolean desktopMode) {
        this.datasetService = datasetService;
        this.desktopMode = desktopMode;
    }

    public boolean store(String projectId, String importIri, Model model) {
        if (desktopMode || !datasetService.separateImportGraphsEnabled() || model == null || model.isEmpty() || importIri == null
                || !importIri.matches("(?i)^(https?|ftp|file)://.+")) {
            return false;
        }
        StringWriter triples = new StringWriter();
        Rio.write(model, triples, RDFFormat.NTRIPLES);
        datasetService.replaceNamedGraphFromRdf(projectId, datasetService.importGraphUri(projectId, importIri),
                triples.toString(), RDFFormat.NTRIPLES);
        datasetService.evictPublicReadCache(projectId);
        return true;
    }
}
