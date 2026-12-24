package self.research.ontology.owlEditor.dto;

import java.util.List;
import java.util.Map;

public record ClassListPage(List<OntologyDto.TreeNode> classes, long total) {

    public boolean truncated() {
        return total > classes.size();
    }

    public Map<String, Object> toResponse() {
        return Map.of("success", true, "classes", classes, "total", total, "truncated", truncated());
    }
}
