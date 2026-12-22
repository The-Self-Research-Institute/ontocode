package self.research.ontology.plugins.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;
import self.research.ontology.common.security.SegmentIds;

import java.util.Map;

@Component
public class EditorSizeProbe {

    private static final Logger log = LoggerFactory.getLogger(EditorSizeProbe.class);

    private final RestTemplate restTemplate = buildRestTemplate();

    @Value("${ontology.editor.url:http://owl-editor:8083}")
    private String editorServiceUrl;

    @Value("${ontocode.internal.token}")
    private String internalToken;

    private static RestTemplate buildRestTemplate() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(5000);
        return new RestTemplate(factory);
    }

    public long tripleCount(String projectId) {
        try {
            String base = editorServiceUrl.endsWith("/") ? editorServiceUrl.substring(0, editorServiceUrl.length() - 1) : editorServiceUrl;
            HttpHeaders headers = new HttpHeaders();
            headers.set("X-Ontocode-Internal-Token", internalToken);
            Map<?, ?> body = restTemplate.exchange(
                    UriComponentsBuilder.fromUriString(base).pathSegment("internal", "reasoning", SegmentIds.require(projectId, "project id"), "triple-count")
                            .build().encode().toUri(),
                    HttpMethod.GET, new HttpEntity<>(headers), Map.class).getBody();
            return body != null && body.get("tripleCount") instanceof Number n ? n.longValue() : -1L;
        } catch (Exception e) {
            log.warn("Could not read the triple count for project {}: {}", projectId, e.getMessage());
            return -1L;
        }
    }
}
