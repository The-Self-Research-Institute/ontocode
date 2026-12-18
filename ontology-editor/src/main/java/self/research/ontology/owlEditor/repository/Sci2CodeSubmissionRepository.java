package self.research.ontology.owlEditor.repository;

import self.research.ontology.owlEditor.model.Sci2CodeSubmission;

import java.time.Instant;
import java.util.List;

public interface Sci2CodeSubmissionRepository {

    Sci2CodeSubmission save(Sci2CodeSubmission submission);

    
    List<Sci2CodeSubmission> findByZoteroUserId(String zoteroUserId, int limit);

    long deleteAllByCreatedAtBefore(Instant cutoff);
}