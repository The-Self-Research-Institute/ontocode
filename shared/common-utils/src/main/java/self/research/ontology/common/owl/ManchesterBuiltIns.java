package self.research.ontology.common.owl;

import org.semanticweb.owlapi.model.EntityType;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.vocab.OWL2Datatype;
import org.semanticweb.owlapi.vocab.OWLRDFVocabulary;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

final class ManchesterBuiltIns {

    private static final Map<String, String> STANDARD = Map.of(
            "owl", "http://www.w3.org/2002/07/owl#",
            "rdf", "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
            "rdfs", "http://www.w3.org/2000/01/rdf-schema#",
            "xsd", "http://www.w3.org/2001/XMLSchema#");
    private static final Map<EntityType<?>, Map<String, IRI>> BY_NAME = new HashMap<>();

    static {
        add(EntityType.CLASS, OWLRDFVocabulary.OWL_THING.getIRI(), OWLRDFVocabulary.OWL_NOTHING.getIRI());
        add(EntityType.OBJECT_PROPERTY, OWLRDFVocabulary.OWL_TOP_OBJECT_PROPERTY.getIRI(),
                OWLRDFVocabulary.OWL_BOTTOM_OBJECT_PROPERTY.getIRI());
        add(EntityType.DATA_PROPERTY, OWLRDFVocabulary.OWL_TOP_DATA_PROPERTY.getIRI(),
                OWLRDFVocabulary.OWL_BOTTOM_DATA_PROPERTY.getIRI());
        for (OWL2Datatype datatype : OWL2Datatype.values()) {
            add(EntityType.DATATYPE, datatype.getIRI());
        }
        OWLRDFVocabulary.BUILT_IN_AP_IRIS.forEach(iri -> add(EntityType.ANNOTATION_PROPERTY, iri));
    }

    private ManchesterBuiltIns() {
    }

    static IRI byName(EntityType<?> kind, String name) {
        return BY_NAME.getOrDefault(kind, Map.of()).get(name);
    }

    static Map<String, IRI> names(EntityType<?> kind) {
        return BY_NAME.getOrDefault(kind, Map.of());
    }

    static boolean isBuiltIn(EntityType<?> kind, IRI iri) {
        return BY_NAME.getOrDefault(kind, Map.of()).containsValue(iri);
    }

    static Map<String, String> prefixes(OWLOntology ontology) {
        Map<String, String> prefixes = new HashMap<>(OntologyPrefixes.declared(ontology));
        prefixes.putAll(STANDARD);
        return prefixes;
    }

    static String plural(EntityType<?> kind) {
        return switch (kind.getName()) {
            case "Class" -> "classes";
            case "ObjectProperty" -> "object properties";
            case "DataProperty" -> "data properties";
            case "NamedIndividual" -> "individuals";
            case "Datatype" -> "datatypes";
            default -> "annotation properties";
        };
    }

    private static void add(EntityType<?> kind, IRI... iris) {
        Map<String, IRI> names = BY_NAME.computeIfAbsent(kind, key -> new HashMap<>());
        for (IRI iri : List.of(iris)) {
            names.put(iri.getShortForm(), iri);
            STANDARD.forEach((prefix, namespace) -> {
                if (iri.getNamespace().equals(namespace)) {
                    names.put(prefix + ":" + iri.getShortForm(), iri);
                }
            });
        }
    }
}
