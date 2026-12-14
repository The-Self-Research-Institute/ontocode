package self.research.ontology.owlEditor.document;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.Map;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class GraphView {

    private String id;
    private String shareCode;
    private String projectId;
    private String name;
    private String createdByUserId;
    private Map<String, Object> state;
    private Instant createdAt;
}
