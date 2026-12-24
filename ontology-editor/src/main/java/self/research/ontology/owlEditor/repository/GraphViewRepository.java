package self.research.ontology.owlEditor.repository;

import self.research.ontology.owlEditor.document.GraphView;

import java.util.Optional;

public interface GraphViewRepository {

    GraphView insert(GraphView view);

    Optional<GraphView> findByShareCode(String shareCode);
}
