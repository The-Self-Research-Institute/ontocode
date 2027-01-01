package self.research.ontology.plugins.service;

import org.semanticweb.owlapi.formats.NTriplesDocumentFormat;
import org.semanticweb.owlapi.io.StreamDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyCreationException;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpMethod;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;
import self.research.ontology.common.security.SegmentIds;
import self.research.ontology.common.owl.OntologyImports;
import self.research.ontology.common.profile.OntologyHeaderWatch;
import self.research.ontology.common.profile.TripleBudgetInputStream;

@Component
public class LocalProfileLoader {

    public static class NotFound extends RuntimeException {
        public NotFound(String message) {
            super(message);
        }
    }

    private final RestTemplate restTemplate = buildRestTemplate();
    private final String editorServiceUrl;
    private final String internalToken;
    private final long maxTriples;

    public LocalProfileLoader(@Value("${ontology.editor.url:http://owl-editor:8083}") String editorServiceUrl,
                              @Value("${ontocode.internal.token}") String internalToken,
                              @Value("${ontocode.profile.max-triples:5000000}") long maxTriples) {
        this.editorServiceUrl = editorServiceUrl;
        this.internalToken = internalToken;
        this.maxTriples = maxTriples;
    }

    private static RestTemplate buildRestTemplate() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5000);
        factory.setReadTimeout(120000);
        return new RestTemplate(factory);
    }

    public OWLOntology load(String projectId, String userId) {
        String base = editorServiceUrl.endsWith("/") ? editorServiceUrl.substring(0, editorServiceUrl.length() - 1) : editorServiceUrl;
        UriComponentsBuilder uri = UriComponentsBuilder.fromUriString(base)
                .pathSegment("internal", "reasoning", SegmentIds.require(projectId, "project id"), "export.nt");
        if (userId != null && !userId.isBlank()) {
            uri.queryParam("userId", userId);
        }
        try {
            return restTemplate.execute(uri.build().encode().toUri(), HttpMethod.GET,
                    request -> request.getHeaders().set("X-Ontocode-Internal-Token", internalToken),
                    response -> parse(projectId, response.getBody()));
        } catch (HttpClientErrorException.NotFound e) {
            throw new NotFound("Ontology not found for project: " + projectId);
        }
    }

    private OWLOntology parse(String projectId, java.io.InputStream in) {
        OWLOntologyManager manager = OntologyImports.manager();
        try {
            OntologyHeaderWatch watched = new OntologyHeaderWatch(
                    maxTriples > 0 ? new TripleBudgetInputStream(in, maxTriples) : in);
            StreamDocumentSource source = new StreamDocumentSource(
                    watched, IRI.create("urn:ontocode:load:" + projectId), new NTriplesDocumentFormat(), "application/n-triples");
            OWLOntology ontology = manager.loadOntologyFromOntologyDocument(source);
            watched.recordOn(ontology);
            return ontology;
        } catch (OWLOntologyCreationException e) {
            TripleBudgetInputStream.Exceeded exceeded = TripleBudgetInputStream.Exceeded.in(e);
            if (exceeded != null) {
                throw exceeded;
            }
            throw new IllegalStateException("Failed to load ontology for project " + projectId, e);
        }
    }

    public void release(OWLOntology ontology) {
        if (ontology != null) {
            ontology.getOWLOntologyManager().clearOntologies();
        }
    }
}
