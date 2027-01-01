package self.research.ontology.owlEditor.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.beans.factory.ObjectProvider;
import self.research.ontology.owlEditor.service.DesktopSavedShapes;
import self.research.ontology.owlEditor.service.HealthShapeSummaryService;
import self.research.ontology.owlEditor.service.ProjectAuthorization;

import java.io.IOException;

@RestController
@RequestMapping("/api/ontology/{projectId}/health-shapes")
@CrossOrigin(originPatterns = "*")
public class HealthShapeSummaryController {

    static final int MAX_BODY_BYTES = 1024 * 1024;

    public record SummaryRequest(String text) {}

    private final HealthShapeSummaryService summaries;
    private final ProjectAuthorization authorization;
    private final ObjectMapper mapper;
    private final ObjectProvider<DesktopSavedShapes> savedShapes;

    public HealthShapeSummaryController(HealthShapeSummaryService summaries, ProjectAuthorization authorization,
                                        ObjectMapper mapper, ObjectProvider<DesktopSavedShapes> savedShapes) {
        this.summaries = summaries;
        this.authorization = authorization;
        this.mapper = mapper;
        this.savedShapes = savedShapes;
    }

    public record SavedRules(boolean known, String text) {}

    @GetMapping("/saved")
    public ResponseEntity<?> saved(@PathVariable String projectId, HttpServletRequest request) {
        var denied = authorization.noAccessTo(request, projectId);
        if (denied.isPresent()) return denied.get().toResponse();
        var desktop = savedShapes.getIfAvailable();
        if (desktop == null) return ResponseEntity.status(404).cacheControl(CacheControl.noStore()).build();
        var rules = desktop.read(projectId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new SavedRules(rules.known(), rules.text()));
    }

    @PostMapping("/summary")
    public ResponseEntity<?> summary(@PathVariable String projectId, HttpServletRequest request) throws IOException {
        var denied = authorization.noAccessTo(request, projectId);
        if (denied.isPresent()) return denied.get().toResponse();
        byte[] bytes = request.getInputStream().readNBytes(MAX_BODY_BYTES + 1);
        if (bytes.length > MAX_BODY_BYTES) return ResponseEntity.status(413).cacheControl(CacheControl.noStore()).build();
        SummaryRequest body;
        try {
            body = mapper.readValue(bytes, SummaryRequest.class);
        } catch (IOException e) {
            return ResponseEntity.badRequest().cacheControl(CacheControl.noStore()).build();
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(summaries.summarize(body.text()));
    }
}
