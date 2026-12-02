package self.research.ontology.common.owl;

import org.semanticweb.owlapi.model.EntityType;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLDataProperty;
import org.semanticweb.owlapi.model.OWLDataRange;
import org.semanticweb.owlapi.model.OWLDataPropertyRangeAxiom;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.parameters.Imports;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

public final class ManchesterHints {

    private static final List<EntityType<?>> KINDS = List.of(EntityType.CLASS, EntityType.OBJECT_PROPERTY,
            EntityType.DATA_PROPERTY, EntityType.NAMED_INDIVIDUAL, EntityType.DATATYPE,
            EntityType.ANNOTATION_PROPERTY);

    private final ManchesterNames names;

    public ManchesterHints(ManchesterNames names) {
        this.names = names;
    }

    public record DataPropertyHint(String shown, String range) {
    }

    public Optional<String> caseMatch(String typed) {
        String name = ManchesterNames.unquote(typed);
        boolean quoted = typed.trim().startsWith("'");
        Map<IRI, String> found = new LinkedHashMap<>();
        for (EntityType<?> kind : KINDS) {
            ManchesterBuiltIns.names(kind).forEach((key, iri) -> {
                if (caseOnly(key, name)) {
                    found.putIfAbsent(iri, key);
                }
            });
        }
        int colon = name.indexOf(':');
        if (!quoted && colon > 0) {
            String prefix = name.substring(0, colon);
            String local = name.substring(colon + 1);
            names.prefixes().forEach((declared, namespace) -> {
                if (declared.equalsIgnoreCase(prefix)) {
                    names.shortNames().forEach((key, entities) -> entities.stream()
                            .filter(entity -> key.equalsIgnoreCase(local)
                                    && entity.getIRI().toString().equals(namespace + key)
                                    && caseOnly(declared + ":" + key, name))
                            .forEach(entity -> found.putIfAbsent(entity.getIRI(), declared + ":" + key)));
                }
            });
        }
        names.shortNames().forEach((key, entities) -> {
            if (caseOnly(key, name)) {
                entities.forEach(entity -> found.putIfAbsent(entity.getIRI(), ManchesterNames.quote(key)));
            }
        });
        names.labels().forEach((label, iris) -> {
            if (caseOnly(label, name)) {
                iris.forEach(iri -> found.putIfAbsent(iri, ManchesterNames.quote(label)));
            }
        });
        return found.size() == 1 ? Optional.of(found.values().iterator().next()) : Optional.empty();
    }

    public Optional<String> closeMatch(String typed) {
        String wanted = NameDistance.fold(ManchesterNames.unquote(typed));
        if (wanted.length() < 4) {
            return Optional.empty();
        }
        int limit = wanted.length() >= 8 ? 2 : 1;
        Set<IRI> found = new LinkedHashSet<>();
        names.shortNames().forEach((name, entities) -> {
            if (NameDistance.within(wanted, NameDistance.fold(name), limit)) {
                entities.forEach(entity -> found.add(entity.getIRI()));
            }
        });
        names.labels().forEach((label, iris) -> {
            if (NameDistance.within(wanted, NameDistance.fold(label), limit)) {
                found.addAll(iris);
            }
        });
        if (found.size() != 1) {
            return Optional.empty();
        }
        IRI iri = found.iterator().next();
        return Optional.of(ManchesterNames.preferredLabel(names.ontology(), iri, Imports.INCLUDED)
                .orElseGet(iri::getShortForm));
    }

    public Optional<DataPropertyHint> dataProperty(String typed) {
        OWLDataProperty property = names.getOWLDataProperty(typed);
        if (property == null) {
            return Optional.empty();
        }
        OWLOntology ontology = names.ontology();
        String shown = ManchesterNames.quoteAlways(ManchesterNames.preferredLabel(ontology, property.getIRI(),
                Imports.INCLUDED).orElseGet(property.getIRI()::getShortForm));
        String range = ontology.importsClosure()
                .flatMap(part -> part.dataPropertyRangeAxioms(property))
                .map(OWLDataPropertyRangeAxiom::getRange)
                .filter(OWLDataRange::isOWLDatatype)
                .map(datatype -> prefixed(datatype.asOWLDatatype().getIRI()))
                .findFirst()
                .orElse("xsd:string");
        return Optional.of(new DataPropertyHint(shown, range));
    }

    private String prefixed(IRI iri) {
        return names.prefixes().entrySet().stream()
                .filter(entry -> iri.toString().equals(entry.getValue() + iri.getShortForm()))
                .min(Comparator.comparing((Map.Entry<String, String> entry) -> !"xsd".equals(entry.getKey()))
                        .thenComparing(Map.Entry::getKey))
                .map(entry -> entry.getKey() + ":" + iri.getShortForm())
                .orElseGet(() -> ManchesterNames.quote(iri.getShortForm()));
    }

    private static boolean caseOnly(String known, String typed) {
        return known.equalsIgnoreCase(typed) && !known.equals(typed);
    }
}
