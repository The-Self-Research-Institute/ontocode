package self.research.ontology.plugins.controller;

import java.util.Map;

final class ClassifyTaskScope {

    static final String PROJECT_KEY = "projectId";

    private ClassifyTaskScope() {
    }

    static Map<String, Object> ownedBy(Map<String, Object> task, String projectId) {
        return task != null && projectId.equals(task.get(PROJECT_KEY)) ? task : null;
    }
}
