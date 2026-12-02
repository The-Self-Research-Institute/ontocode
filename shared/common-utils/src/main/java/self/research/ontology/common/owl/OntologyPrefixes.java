package self.research.ontology.common.owl;

import org.semanticweb.owlapi.model.OWLDocumentFormat;
import org.semanticweb.owlapi.model.OWLOntology;

import java.util.LinkedHashMap;
import java.util.Map;

public final class OntologyPrefixes {

    private OntologyPrefixes() {
    }

    public static Map<String, String> declared(OWLOntology ontology) {
        Map<String, String> out = new LinkedHashMap<>();
        OWLDocumentFormat format = ontology.getOWLOntologyManager().getOntologyFormat(ontology);
        if (format != null && format.isPrefixOWLDocumentFormat()) {
            format.asPrefixOWLDocumentFormat().getPrefixName2PrefixMap().forEach((name, namespace) -> {
                String prefix = name.endsWith(":") ? name.substring(0, name.length() - 1) : name;
                if (!"xml".equals(prefix) && namespace != null) {
                    out.put(prefix, namespace);
                }
            });
        }
        return out;
    }
}
