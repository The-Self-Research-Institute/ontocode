package self.research.ontology.swrl.service;

import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import self.research.ontology.common.owl.OntologyImports;
import self.research.ontology.swrl.model.ExecutionResult;

import java.util.ArrayList;
import java.util.List;

final class TolerantOntologyLoading {

    private TolerantOntologyLoading() {
    }

    static OWLOntologyManager manager() {
        return OntologyImports.manager();
    }

    static void noteSkippedImports(ExecutionResult result, OWLOntology ontology) {
        String note = ontology == null ? null
                : OntologyImports.describeSkipped(OntologyImports.skipped(ontology.getOWLOntologyManager()));
        if (note == null) {
            return;
        }
        List<String> notes = new ArrayList<>(result.getLimitations() == null ? List.of() : result.getLimitations());
        notes.add(note);
        result.setLimitations(notes);
        result.setCompletion("completed_with_warnings");
    }
}
