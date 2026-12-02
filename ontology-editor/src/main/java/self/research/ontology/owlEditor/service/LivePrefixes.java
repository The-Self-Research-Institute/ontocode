package self.research.ontology.owlEditor.service;

import self.research.ontology.common.owl.OntologyPrefixes;
import self.research.ontology.owlEditor.cache.ProjectOntologyCache;

import java.util.LinkedHashMap;
import java.util.Map;

final class LivePrefixes {

    private LivePrefixes() {
    }

    static Map<String, String> of(ProjectOntologyCache cache, DesktopOwlApiMutationService desktopOwlApi, String projectId) {
        Map<String, String> out = new LinkedHashMap<>();
        if (cache == null || desktopOwlApi == null || !desktopOwlApi.isAuthoritative(projectId)) {
            return out;
        }
        cache.get(projectId).ifPresent(entry -> out.putAll(OntologyPrefixes.declared(entry.ontology())));
        return out;
    }
}
