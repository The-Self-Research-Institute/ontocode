package self.research.ontology.owlEditor.service;

import java.util.Set;

final class StandardWords {

    private static final Set<String> LISTS = Set.of(HealthShaclTrial.SH, "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
            "http://www.w3.org/2000/01/rdf-schema#", "http://www.w3.org/2002/07/owl#");

    private StandardWords() {
    }

    static boolean isStandard(String name) {
        return LISTS.contains(name.endsWith("#") ? name : name + "#");
    }
}
