package self.research.ontology.owlEditor.controller;

import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import self.research.ontology.owlEditor.config.CallerIdentity;
import self.research.ontology.owlEditor.document.GraphView;
import self.research.ontology.owlEditor.repository.GraphViewRepository;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Map;

@Slf4j
@RestController
@RequestMapping("/api/ontology/{projectId}/graph-views")
@RequiredArgsConstructor
@CrossOrigin(originPatterns = "*")
public class SharedGraphViewController {

    static final long MAX_STATE_BYTES = 16L * 1024 * 1024;
    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    private static final int CODE_LENGTH = 12;
    private static final int MAX_CODE_ATTEMPTS = 3;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final GraphViewRepository graphViews;

    @Value("${app.web-url:}")
    private String webUrl;

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(@PathVariable String projectId,
                                                      @RequestBody Map<String, Object> body,
                                                      HttpServletRequest request) {
        CallerIdentity caller = CallerIdentity.of(request);
        String userId = caller.userIdOr(caller.email());
        if (userId == null || userId.isBlank()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
        }
        if (request.getContentLengthLong() > MAX_STATE_BYTES) {
            return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE).body(Map.of("error", "Graph view is too large to share"));
        }
        Object state = body == null ? null : body.get("state");
        if (!(state instanceof Map<?, ?> stateMap) || stateMap.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing graph view state"));
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> typedState = (Map<String, Object>) stateMap;

        for (int attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
            GraphView view = new GraphView();
            view.setShareCode(newShareCode());
            view.setProjectId(projectId);
            view.setCreatedByUserId(userId);
            view.setState(typedState);
            try {
                graphViews.insert(view);
                Map<String, Object> result = new HashMap<>();
                result.put("shareCode", view.getShareCode());
                String link = shareLink(projectId, view.getShareCode());
                if (link != null) {
                    result.put("link", link);
                }
                return ResponseEntity.ok(result);
            } catch (DuplicateKeyException e) {
                log.debug("Share code clash for project {}, retrying", projectId);
            }
        }
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("error", "Could not create share code"));
    }

    @GetMapping("/{shareCode}")
    public ResponseEntity<Map<String, Object>> get(@PathVariable String projectId, @PathVariable String shareCode) {
        return graphViews.findByShareCode(shareCode)
                .filter(view -> projectId.equals(view.getProjectId()))
                .<ResponseEntity<Map<String, Object>>>map(view -> ResponseEntity.ok(Map.of("state", view.getState())))
                .orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Graph view not found")));
    }

    String shareLink(String projectId, String shareCode) {
        if (webUrl == null || webUrl.isBlank()) {
            return null;
        }
        String base = webUrl.trim().replaceAll("/+$", "");
        return base + "/?graphProject=" + URLEncoder.encode(projectId, StandardCharsets.UTF_8)
                + "&graphCode=" + URLEncoder.encode(shareCode, StandardCharsets.UTF_8);
    }

    static String newShareCode() {
        StringBuilder code = new StringBuilder(CODE_LENGTH);
        for (int i = 0; i < CODE_LENGTH; i++) {
            code.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
        }
        return code.toString();
    }
}
