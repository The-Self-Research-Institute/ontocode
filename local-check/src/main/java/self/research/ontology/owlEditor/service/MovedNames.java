package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.model.EntityType;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLEntity;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.util.OWLEntityRenamer;

import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;

final class MovedNames {

    private final Map<OWLEntity, IRI> moved = new LinkedHashMap<>();

    private MovedNames() {
    }

    static MovedNames between(OWLOntology before, OWLOntology after) {
        MovedNames names = new MovedNames();
        Set<OWLEntity> left = OntologyComparison.entities(before);
        Set<OWLEntity> right = OntologyComparison.entities(after);
        Set<OWLEntity> shared = new HashSet<>(left);
        shared.retainAll(right);
        left.removeAll(shared);
        right.removeAll(shared);
        names.match(left, right, entity -> Optional.of(OntologyComparison.fragment(entity.getIRI())));
        ReasonSentences wordingBefore = new ReasonSentences(before);
        ReasonSentences wordingAfter = new ReasonSentences(after);
        names.match(left, right, entity -> Optional.ofNullable((before.containsEntityInSignature(entity) ? wordingBefore : wordingAfter).label(entity)));
        return names;
    }

    void applyTo(OWLOntology ontology) {
        if (moved.isEmpty()) return;
        var manager = ontology.getOWLOntologyManager();
        manager.applyChanges(new OWLEntityRenamer(manager, List.of(ontology)).changeIRI(moved));
    }

    String oldAddress(String address) {
        return moved.entrySet().stream().filter(entry -> entry.getValue().toString().equals(address))
                .map(entry -> entry.getKey().getIRI().toString()).findFirst().orElse(address);
    }

    Map<String, Object> describe() {
        Map<String, Object> described = new LinkedHashMap<>();
        described.put("amount", moved.size());
        moved.entrySet().stream().findFirst().ifPresent(first -> {
            described.put("from", first.getKey().getIRI().toString());
            described.put("to", first.getValue().toString());
        });
        return described;
    }

    private void match(Set<OWLEntity> left, Set<OWLEntity> right, Function<OWLEntity, Optional<String>> nameOf) {
        Map<Key, OWLEntity> candidates = unique(right, nameOf);
        unique(left, nameOf).forEach((key, entity) -> {
            OWLEntity target = candidates.get(key);
            if (target == null) return;
            moved.put(entity, target.getIRI());
            left.remove(entity);
            right.remove(target);
        });
    }

    private static Map<Key, OWLEntity> unique(Set<OWLEntity> entities, Function<OWLEntity, Optional<String>> nameOf) {
        Map<Key, OWLEntity> found = new HashMap<>();
        Set<Key> twice = new HashSet<>();
        for (OWLEntity entity : entities) {
            nameOf.apply(entity).filter(name -> !name.isBlank()).map(name -> new Key(entity.getEntityType(), name)).ifPresent(key -> {
                if (found.put(key, entity) != null) twice.add(key);
            });
        }
        found.keySet().removeAll(twice);
        return found;
    }

    private record Key(EntityType<?> type, String name) {
    }
}
