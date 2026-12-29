package self.research.ontology.owlEditor.service;

import org.semanticweb.owl.explanation.api.Explanation;
import org.semanticweb.owl.explanation.api.ExplanationGenerator;
import org.semanticweb.owl.explanation.api.ExplanationManager;
import org.semanticweb.owl.explanation.impl.blackbox.checker.InconsistentOntologyExplanationGeneratorFactory;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.*;
import org.semanticweb.owlapi.reasoner.InferenceType;
import org.semanticweb.owlapi.reasoner.OWLReasoner;
import org.semanticweb.owlapi.reasoner.OWLReasonerFactory;
import self.research.ontology.common.JustificationRendering;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class ContradictionSearch {

    private static final int MAX_EXPLAINED = 20;
    private static final long EXPLANATION_MILLIS = 20_000L;

    private final OWLOntology ontology;
    private final ReasonSentences wording;
    private final OWLReasonerFactory reasoners;

    ContradictionSearch(OWLOntology ontology, ReasonSentences wording, OWLReasonerFactory reasoners) {
        this.ontology = ontology;
        this.wording = wording;
        this.reasoners = reasoners;
    }

    record Result(boolean consistent, List<String> impossible, List<Map<String, Object>> why) {
    }

    Result run(boolean explain) {
        OWLReasoner reasoner = reasoners.createReasoner(ontology);
        OWLDataFactory data = ontology.getOWLOntologyManager().getOWLDataFactory();
        if (!reasoner.isConsistent()) {
            OWLAxiom nothingFits = data.getOWLSubClassOfAxiom(data.getOWLThing(), data.getOWLNothing());
            return new Result(false, List.of(), explain ? List.of(because(nothingFits, false, "")) : List.of());
        }
        reasoner.precomputeInferences(InferenceType.CLASS_HIERARCHY);
        List<OWLClass> impossible = reasoner.getUnsatisfiableClasses().entities().filter(c -> !c.isOWLNothing()).toList();
        List<Map<String, Object>> why = !explain ? List.of() : impossible.stream().limit(MAX_EXPLAINED)
                .map(c -> because(data.getOWLSubClassOfAxiom(c, data.getOWLNothing()), true, c.getIRI().toString()))
                .toList();
        return new Result(true, impossible.stream().map(c -> c.getIRI().toString()).toList(), why);
    }

    private Map<String, Object> because(OWLAxiom entailment, boolean consistent, String about) {
        List<Map<String, Object>> reasons = generator(consistent).getExplanations(entailment, 1).stream().findFirst()
                .map(Explanation::getAxioms).orElse(Set.of()).stream()
                .sorted(Comparator.comparing(JustificationRendering::isConflictAxiom).thenComparing(Object::toString))
                .map(axiom -> reason(axiom, about)).toList();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("iri", about);
        result.put("because", reasons);
        return result;
    }

    private ExplanationGenerator<OWLAxiom> generator(boolean consistent) {
        if (consistent) {
            return ExplanationManager.createExplanationGeneratorFactory(reasoners, OWLManager::createOWLOntologyManager)
                    .createExplanationGenerator(ontology);
        }
        return new InconsistentOntologyExplanationGeneratorFactory(reasoners,
                ontology.getOWLOntologyManager().getOWLDataFactory(), OWLManager::createOWLOntologyManager,
                EXPLANATION_MILLIS).createExplanationGenerator(ontology);
    }

    private Map<String, Object> reason(OWLAxiom axiom, String about) {
        Map<String, Object> reason = new LinkedHashMap<>();
        reason.put("text", wording.sentence(axiom, about));
        reason.put("formal", wording.formal(axiom));
        reason.put("iris", iris(axiom));
        ReasonSentences.asStatement(axiom).ifPresent(statement -> reason.put("rm", statement));
        return reason;
    }

    private static List<String> iris(OWLAxiom axiom) {
        Set<String> iris = new LinkedHashSet<>();
        if (axiom instanceof OWLClassAssertionAxiom a && a.getIndividual().isNamed()) {
            iris.add(a.getIndividual().asOWLNamedIndividual().getIRI().toString());
        }
        if (axiom instanceof OWLSubClassOfAxiom a && a.getSubClass().isNamed()) {
            iris.add(a.getSubClass().asOWLClass().getIRI().toString());
        }
        axiom.signature().filter(entity -> !entity.isBuiltIn()).forEach(entity -> iris.add(entity.getIRI().toString()));
        return new ArrayList<>(iris);
    }
}
