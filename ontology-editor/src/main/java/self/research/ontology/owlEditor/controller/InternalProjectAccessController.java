package self.research.ontology.owlEditor.controller;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import self.research.ontology.owlEditor.service.ProjectAccessService;

import java.util.Map;

@RestController
@RequestMapping("/internal/access")
@RequiredArgsConstructor
public class InternalProjectAccessController {

    private final ProjectAccessService projectAccessService;

    @GetMapping("/{projectId:.+}")
    public ResponseEntity<Map<String, Object>> access(
            @PathVariable String projectId,
            @RequestParam(required = false) String email,
            @RequestParam(required = false) String userId) {
        boolean allowed = projectAccessService.hasProjectAccess(projectId, userId, email);
        return ResponseEntity.ok(Map.of("projectId", projectId, "allowed", allowed));
    }
}
