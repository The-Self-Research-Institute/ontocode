package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.util.OWLObjectDuplicator;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

final class StableErrorNames {

    private static final String PREFIX = "http://org.semanticweb.owlapi/error#Error";

    private StableErrorNames() {
    }

    static OWLOntology stabilise(OWLOntology ontology) {
        var affected = new ArrayList<OWLAxiom>();
        var errorNames = new HashSet<IRI>();
        ontology.axioms().forEach(axiom -> {
            var names = errorNamesIn(axiom);
            if (!names.isEmpty()) {
                affected.add(axiom);
                errorNames.addAll(names);
            }
        });
        if (affected.isEmpty()) return ontology;
        var profiles = new HashMap<IRI, TreeSet<String>>();
        for (var axiom : affected) {
            for (var name : errorNamesIn(axiom)) {
                profiles.computeIfAbsent(name, key -> new TreeSet<>()).add(shown(axiom, name));
            }
        }
        var ordered = new ArrayList<>(errorNames);
        ordered.sort(Comparator.comparing((IRI name) -> String.join("\n", profiles.get(name))));
        var renames = new LinkedHashMap<IRI, IRI>();
        for (int i = 0; i < ordered.size(); i++) renames.put(ordered.get(i), IRI.create(PREFIX + (i + 1)));
        var manager = ontology.getOWLOntologyManager();
        var duplicator = new OWLObjectDuplicator(manager, renames);
        var replacements = new HashSet<OWLAxiom>();
        for (var axiom : affected) replacements.add(duplicator.duplicateObject(axiom));
        manager.removeAxioms(ontology, new HashSet<>(affected));
        manager.addAxioms(ontology, replacements);
        return ontology;
    }

    private static Set<IRI> errorNamesIn(OWLAxiom axiom) {
        var names = new HashSet<IRI>();
        axiom.signature().forEach(entity -> {
            if (entity.getIRI().toString().startsWith(PREFIX)) names.add(entity.getIRI());
        });
        return names;
    }

    private static String shown(OWLAxiom axiom, IRI self) {
        String text = axiom.toString();
        var longestFirst = new ArrayList<>(errorNamesIn(axiom));
        longestFirst.sort(Comparator.comparing((IRI name) -> name.toString().length()).reversed());
        for (var other : longestFirst) {
            text = text.replace(other.toString(), other.equals(self) ? "SELF" : "ERR");
        }
        return text;
    }
}
