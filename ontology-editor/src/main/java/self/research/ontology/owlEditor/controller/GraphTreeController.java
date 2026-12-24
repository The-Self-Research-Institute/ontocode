package self.research.ontology.owlEditor.controller;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import self.research.ontology.owlEditor.service.BusyException;
import self.research.ontology.owlEditor.service.GraphMemoryRoute;
import self.research.ontology.owlEditor.service.GraphTreeService;
import self.research.ontology.owlEditor.service.TreeTooLargeException;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/ontology/graph")
public class GraphTreeController {

    private static final Logger log = LoggerFactory.getLogger(GraphTreeController.class);

    public record NamedClasses(List<String> iris, Boolean withPaths) {
    }

    private interface Answer {
        Object from(boolean inMemory);
    }

    private final GraphTreeService graphs;
    private final GraphMemoryRoute memory;

    public GraphTreeController(GraphTreeService graphs, GraphMemoryRoute memory) {
        this.graphs = graphs;
        this.memory = memory;
    }

    @GetMapping("/{projectId}/start")
    public ResponseEntity<?> start(@PathVariable String projectId) {
        return answer(projectId, inMemory -> graphs.start(projectId, inMemory));
    }

    @GetMapping("/{projectId}/branch")
    public ResponseEntity<?> branch(@PathVariable String projectId, @RequestParam String classIri,
                                    @RequestParam(defaultValue = "0") int offset,
                                    @RequestParam(defaultValue = "" + GraphTreeService.PER_CLICK) int limit) {
        return answer(projectId, inMemory -> graphs.branch(projectId, inMemory, classIri, offset, limit));
    }

    @PostMapping("/{projectId}/nodes")
    public ResponseEntity<?> nodes(@PathVariable String projectId, @RequestBody NamedClasses wanted) {
        if (wanted.iris() == null || wanted.iris().isEmpty() || wanted.iris().size() > GraphTreeService.MAX_NAMED) {
            return refused(HttpStatus.BAD_REQUEST, "Ask for 1 to " + GraphTreeService.MAX_NAMED + " classes at a time");
        }
        return answer(projectId, inMemory -> graphs.named(projectId, inMemory, wanted.iris(), Boolean.TRUE.equals(wanted.withPaths())));
    }

    private ResponseEntity<?> answer(String projectId, Answer answer) {
        try {
            return switch (memory.route(projectId)) {
                case DATABASE -> ResponseEntity.ok(answer.from(false));
                case MEMORY -> ResponseEntity.ok(answer.from(true));
                case WARMING -> ResponseEntity.status(HttpStatus.ACCEPTED)
                        .body(Map.of("success", true, "warming", true, "message", "The ontology is still opening"));
            };
        } catch (TreeTooLargeException e) {
            return ResponseEntity.ok(Map.of("tooLarge", true));
        } catch (BusyException busy) {
            throw busy;
        } catch (IllegalArgumentException e) {
            return refused(HttpStatus.BAD_REQUEST, e.getMessage());
        } catch (Exception e) {
            log.warn("Graph request failed for project {}", projectId, e);
            return refused(HttpStatus.SERVICE_UNAVAILABLE, "The graph could not be read. Please try again.");
        }
    }

    private static ResponseEntity<?> refused(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(Map.of("success", false, "error", message));
    }
}
