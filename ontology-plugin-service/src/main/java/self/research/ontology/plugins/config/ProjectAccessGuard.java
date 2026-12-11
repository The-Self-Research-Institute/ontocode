package self.research.ontology.plugins.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.util.UriComponentsBuilder;
import self.research.ontology.common.security.InternalToken;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class ProjectAccessGuard implements HandlerInterceptor {

    private static final Logger log = LoggerFactory.getLogger(ProjectAccessGuard.class);
    private static final int MAX_CACHED_DECISIONS = 5000;

    private final ConcurrentHashMap<String, Long> allowedUntil = new ConcurrentHashMap<>();
    private final RestTemplate restTemplate = buildRestTemplate();

    @Value("${ontology.editor.url:http://owl-editor:8083}")
    private String editorServiceUrl;

    @Value("${ontocode.internal.token:ontocode-internal}")
    private String internalToken;

    @Value("${ontocode.desktop.mode:false}")
    private boolean desktopMode;

    @Value("${ontocode.reasoner.access-cache-ms:60000}")
    private long cacheMillis;

    private static RestTemplate buildRestTemplate() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(5000);
        return new RestTemplate(factory);
    }

    @Override
    @SuppressWarnings("unchecked")
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
            throws Exception {
        if (desktopMode) {
            return true;
        }
        Object variables = request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE);
        String projectId = variables instanceof Map<?, ?> map ? (String) ((Map<String, String>) map).get("projectId") : null;
        if (projectId == null) {
            return true;
        }
        Authentication signedIn = SecurityContextHolder.getContext().getAuthentication();
        if (signedIn == null || !signedIn.isAuthenticated() || signedIn instanceof AnonymousAuthenticationToken
                || signedIn.getName() == null || signedIn.getName().isBlank()) {
            return deny(response, HttpServletResponse.SC_FORBIDDEN, "Sign in to use the reasoner");
        }
        String email = signedIn.getName();
        if (JwtAuthenticationFilter.INTERNAL_SERVICE_PRINCIPAL.equals(email)) {
            return true;
        }
        Object verifiedUserId = request.getAttribute(JwtAuthenticationFilter.AUTHENTICATED_USER_ID_ATTRIBUTE);
        String userId = verifiedUserId instanceof String id ? id : null;
        String key = projectId + "|" + email;
        Long until = allowedUntil.get(key);
        if (until != null && until > System.currentTimeMillis()) {
            return true;
        }
        Boolean allowed = askEditor(projectId, email, userId);
        if (allowed == null) {
            return deny(response, HttpServletResponse.SC_SERVICE_UNAVAILABLE, "Project access could not be checked, try again");
        }
        if (!allowed) {
            allowedUntil.remove(key);
            return deny(response, HttpServletResponse.SC_FORBIDDEN, "You do not have access to this project");
        }
        makeRoom();
        allowedUntil.put(key, System.currentTimeMillis() + cacheMillis);
        return true;
    }

    private void makeRoom() {
        if (allowedUntil.size() < MAX_CACHED_DECISIONS) {
            return;
        }
        long now = System.currentTimeMillis();
        allowedUntil.values().removeIf(expiry -> expiry <= now);
        if (allowedUntil.size() >= MAX_CACHED_DECISIONS) {
            allowedUntil.keySet().stream().findFirst().ifPresent(allowedUntil::remove);
        }
    }

    private Boolean askEditor(String projectId, String email, String userId) {
        try {
            String base = editorServiceUrl.endsWith("/") ? editorServiceUrl.substring(0, editorServiceUrl.length() - 1) : editorServiceUrl;
            UriComponentsBuilder uri = UriComponentsBuilder.fromUriString(base)
                    .pathSegment("internal", "access", projectId)
                    .queryParam("email", email);
            if (userId != null) {
                uri.queryParam("userId", userId);
            }
            HttpHeaders headers = new HttpHeaders();
            headers.set(InternalToken.HEADER, internalToken);
            Map<?, ?> body = restTemplate.exchange(uri.build().encode().toUri(), HttpMethod.GET,
                    new HttpEntity<>(headers), Map.class).getBody();
            return body == null ? null : Boolean.TRUE.equals(body.get("allowed"));
        } catch (Exception e) {
            log.warn("Project access check failed for project {}: {}", projectId, e.getMessage());
            return null;
        }
    }

    private static boolean deny(HttpServletResponse response, int status, String message) throws java.io.IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.getWriter().write("{\"success\":false,\"error\":\"" + message + "\"}");
        return false;
    }
}
