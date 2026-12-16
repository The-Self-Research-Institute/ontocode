package self.research.ontology.owlEditor.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

@Component
public class ProfileFreshness {

    static final String CURRENT = "revisionCurrent";

    @Autowired(required = false) @Nullable
    private MainGraphRevisionService revisions;

    @Autowired(required = false) @Nullable
    private StorageManager storageManager;

    @Autowired(required = false) @Nullable
    private SparqlDatasetService datasetService;

    public Map<String, Object> refresh(Map<String, Object> body) {
        if (body == null || !PrivateJobOwner.isProfileJob(body) || !(body.get("projectId") instanceof String project)) {
            return body;
        }
        Map<String, Object> fresh = new LinkedHashMap<>(body);
        Boolean current = "draft".equals(body.get("scope")) ? draftIsCurrent(project, body) : savedIsCurrent(project, body);
        if (current == null) {
            fresh.remove(CURRENT);
        } else {
            fresh.put(CURRENT, current);
        }
        return fresh;
    }

    private Boolean savedIsCurrent(String project, Map<String, Object> body) {
        if (revisions == null || !(body.get("ontologyRevision") instanceof Number checked)) {
            return null;
        }
        try {
            return revisions.getRevision(project) == checked.longValue();
        } catch (RuntimeException e) {
            return null;
        }
    }

    private Boolean draftIsCurrent(String project, Map<String, Object> body) {
        if (storageManager == null || datasetService == null || !(body.get("draftVersion") instanceof String checked)
                || !(body.get(PrivateJobOwner.FIELD) instanceof String owner)) {
            return null;
        }
        try {
            return InstanceStamp.draftVersion(storageManager.getDraftGraphVersion(project, owner),
                    datasetService.getDraftWriteStamp(project, owner)).equals(checked);
        } catch (RuntimeException e) {
            return null;
        }
    }
}
