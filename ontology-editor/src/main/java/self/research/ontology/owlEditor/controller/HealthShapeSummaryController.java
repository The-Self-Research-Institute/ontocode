package self.research.ontology.owlEditor.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import self.research.ontology.owlEditor.service.HealthShapeSummaryService;
import self.research.ontology.owlEditor.service.ProjectAuthorization;

import java.io.IOException;

@RestController
@RequestMapping("/api/ontology/{projectId}/health-shapes")
@CrossOrigin(originPatterns = "*")
public class HealthShapeSummaryController {

    static final int MAX_BODY_BYTES = 256 * 1024;

    public record SummaryRequest(String text) {}

    private final HealthShapeSummaryService summaries;
    private final ProjectAuthorization authorization;
    private final ObjectMapper mapper;

    public HealthShapeSummaryController(HealthShapeSummaryService summaries, ProjectAuthorization authorization,
                                        ObjectMapper mapper) {
        this.summaries = summaries;
        this.authorization = authorization;
        this.mapper = mapper;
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
