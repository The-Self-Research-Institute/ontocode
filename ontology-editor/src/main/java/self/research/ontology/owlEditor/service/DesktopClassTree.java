package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLClass;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.parameters.Imports;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Component;
import self.research.ontology.owlEditor.config.FastOpenCondition;
import self.research.ontology.owlEditor.dto.OntologyDto;
import self.research.ontology.owlEditor.hierarchy.HierarchySnapshotBuilder;
import self.research.ontology.owlEditor.service.owlapi.OwlApiOntologyContext;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Component
@Conditional(FastOpenCondition.class)
public class DesktopClassTree {

    private final OwlApiOntologyContext open;
    private final HierarchySnapshotBuilder builder;

    public DesktopClassTree(OwlApiOntologyContext open, HierarchySnapshotBuilder builder) {
        this.open = open;
        this.builder = builder;
    }

    Version version(String projectId) {
        return open.ontology(projectId)
                .map(ontology -> new Version(builder, ontology, DesktopChildrenIndex.revision(projectId, ontology)))
                .orElseThrow(() -> new IllegalStateException("The ontology is not open yet"));
    }

    record Version(HierarchySnapshotBuilder builder, OWLOntology ontology, String revision) {

        ClassTree read() {
            Map<OWLClass, String> labels = builder.listedClasses(ontology, Imports.EXCLUDED);
            Map<String, String> named = new HashMap<>();
            Map<String, String> otherNames = new HashMap<>();
            Map<String, List<String>> parents = new HashMap<>();
            Set<String> deprecated = new HashSet<>();
            labels.forEach((cls, label) -> {
                String iri = cls.getIRI().toString();
                named.put(iri, label);
                parents.put(iri, builder.namedParents(ontology, cls, Imports.EXCLUDED));
                ontology.annotationAssertionAxioms(cls.getIRI()).forEach(axiom -> {
                    if (axiom.isDeprecatedIRIAssertion()) {
                        deprecated.add(iri);
                    } else if (axiom.getProperty().isLabel() || EntityTextLookup.OTHER_NAMES.contains(axiom.getProperty().getIRI().toString())) {
                        axiom.getValue().asLiteral().map(OWLLiteral::getLiteral).filter(name -> !name.equals(label))
                                .ifPresent(name -> otherNames.merge(iri, EntityTextLookup.joined("", name), EntityTextLookup::joined));
                    }
                });
            });
            return ClassTree.of(named, otherNames, parents, deprecated, named.size());
        }

        List<OntologyDto.TreeNode> fill(List<OntologyDto.TreeNode> nodes) {
            return nodes.stream().map(node -> builder.listedClass(ontology,
                    OWLManager.getOWLDataFactory().getOWLClass(IRI.create(node.getId())), node.getLabel(), Imports.EXCLUDED)).toList();
        }
    }
}
