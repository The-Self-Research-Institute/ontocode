package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.repository.SparqlQueryRepository;
import self.research.ontology.owlEditor.service.OntologyMutationService;
import self.research.ontology.owlEditor.service.RequestActor;
import self.research.ontology.owlEditor.service.SparqlDatasetService;
import self.research.ontology.owlEditor.service.SparqlQueryBase;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class EndpointActorTest {

    private static MockHttpServletRequest signedIn(String email) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        String payload = Base64.getUrlEncoder().withoutPadding().encodeToString(
                ("{\"email\":\"" + email + "\",\"userId\":\"user-1\"}").getBytes(StandardCharsets.UTF_8));
        request.addHeader("Authorization", "Bearer h." + payload + ".s");
        return request;
    }

    @Test
    void aSparqlUpdateIsRecordedUnderTheSignedInUserNotAnonymous() {
        OntologyMutationService mutations = mock(OntologyMutationService.class);
        SparqlQueryController controller = new SparqlQueryController(mock(SparqlDatasetService.class),
                mock(SimpMessagingTemplate.class), mock(SparqlQueryRepository.class), mutations);

        controller.update("proj", new SparqlQueryController.SparqlRequest("INSERT DATA { <http://x/a> <http://x/p> 1 }"),
                "anonymous", "Anonymous", false, signedIn("real@x.org"));

        ArgumentCaptor<String> user = ArgumentCaptor.forClass(String.class);
        verify(mutations).applyRawUpdateWithHistory(eq("proj"), anyString(), eq(false), user.capture(), anyString());
        assertEquals("real@x.org", user.getValue());
    }

    @Test
    void shortAddressesAreResolvedBeforeAQueryOrUpdateIsCheckedAndRun() {
        String full = "BASE <http://ex.org/o> ";
        SparqlDatasetService datasets = mock(SparqlDatasetService.class);
        OntologyMutationService mutations = mock(OntologyMutationService.class);
        InferredQueryHandler inferred = mock(InferredQueryHandler.class);
        SparqlQueryBase base = mock(SparqlQueryBase.class);
        when(base.query(eq("proj"), anyString())).thenAnswer(call -> full + call.getArgument(1));
        when(base.update(eq("proj"), anyString(), eq(true), eq("user-1"))).thenAnswer(call -> full + call.getArgument(1));
        SparqlQueryController controller = new SparqlQueryController(datasets,
                mock(SimpMessagingTemplate.class), mock(SparqlQueryRepository.class), mutations);
        ReflectionTestUtils.setField(controller, "queryBase", base);
        ReflectionTestUtils.setField(controller, "inferredQueryHandler", inferred);

        controller.query("proj", new SparqlQueryController.SparqlRequest("ASK { <#a> <#b> 1 }"), null);
        verify(datasets).execUserQuery(eq("proj"), eq(full + "ASK { <#a> <#b> 1 }"), anyInt());
        controller.query("proj", new SparqlQueryController.SparqlRequest("ASK { <#c> <#b> 1 }", null, true, false), null);
        verify(inferred).handle(eq("proj"), eq(full + "ASK { <#c> <#b> 1 }"), any(), eq(false), any());
        controller.update("proj", new SparqlQueryController.SparqlRequest("INSERT DATA { <#a> <#b> 1 }"),
                "someone-else", "Anonymous", true, signedIn("real@x.org"));
        verify(mutations).applyRawUpdateWithHistory(eq("proj"), eq(full + "INSERT DATA { <#a> <#b> 1 }"), eq(true),
                eq("user-1"), anyString());
    }

    @Test
    void aDraftBelongsToTheSignedInUserWhateverIdWasSent() {
        MockHttpServletRequest request = signedIn("real@x.org");
        assertEquals("user-1", RequestActor.forScope(request, "owner-id", true));
        assertEquals("user-1", RequestActor.forScope(request, "anonymous", true));
        assertEquals("real@x.org", RequestActor.forScope(request, "owner-id", false));
        assertEquals("u1", RequestActor.forScope(new MockHttpServletRequest(), "u1", false));
        assertEquals("anonymous", RequestActor.forScope(null, "anonymous", true));
    }
}
