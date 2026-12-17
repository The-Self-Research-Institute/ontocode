package self.research.ontology.owlEditor.controller;

import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.JWT;
import self.research.ontology.owlEditor.TestKeys;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.service.DLQueryQueueManager;
import self.research.ontology.owlEditor.service.EditorJobResultRetention;
import self.research.ontology.owlEditor.service.JobAccess;
import self.research.ontology.owlEditor.service.JobOwnerRegistry;
import self.research.ontology.owlEditor.service.ProjectAccessService;
import self.research.ontology.owlEditor.service.ReasonerWorkerClient;
import self.research.ontology.owlEditor.service.ReasoningJobRelayService;
import self.research.ontology.owlEditor.service.RuleRunAccess;
import self.research.ontology.owlEditor.util.JwtIdentityExtractor;

import javax.crypto.SecretKey;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PrivateProfileJobAccessTest {

    private static final SecretKey KEY = TestKeys.fresh();

    private ReasonerWorkerClient worker;
    private DLQueryJobController controller;
    private ReasoningJobRelayService relay;

    @BeforeEach
    void setUp() {
        JwtIdentityExtractor.requireSignature(KEY);
        ProjectAccessService projects = mock(ProjectAccessService.class);
        when(projects.hasProjectAccess(anyString(), anyString())).thenReturn(false);
        for (String email : new String[]{"ann@x.org", "bob@x.org", "owner@x.org"}) {
            when(projects.hasProjectAccess("p1", email)).thenReturn(true);
        }
        when(projects.isProjectOwner("p1", "owner@x.org")).thenReturn(true);
        JobAccess jobAccess = new JobAccess(new RuleRunAccess(projects, false), new JobOwnerRegistry(), projects);
        EditorJobResultRetention retention = mock(EditorJobResultRetention.class);
        Map<String, self.research.ontology.owlEditor.model.DLQueryJob> retained = new java.util.HashMap<>();
        when(retention.get(anyString())).thenAnswer(inv -> Optional.ofNullable(retained.get(inv.getArgument(0))));
        org.mockito.Mockito.doAnswer(inv -> {
            self.research.ontology.owlEditor.model.DLQueryJob job = inv.getArgument(0);
            retained.put(job.getJobId(), job);
            return null;
        }).when(retention).retain(org.mockito.ArgumentMatchers.any());
        relay = new ReasoningJobRelayService(mock(SimpMessagingTemplate.class), retention);
        worker = mock(ReasonerWorkerClient.class);
        when(worker.getJob("draft")).thenReturn(Map.of("jobId", "draft", "jobType", "PROFILE_CHECK", "projectId", "p1",
                "status", "COMPLETED", "scope", "draft", "privateOwner", "u-ann", "requester", "u-ann", "axiomCount", 5));
        when(worker.getJob("saved")).thenReturn(Map.of("jobId", "saved", "jobType", "PROFILE_CHECK", "projectId", "p1",
                "status", "COMPLETED", "scope", "saved", "requester", "u-ann", "axiomCount", 5));
        when(worker.getJob("unstamped")).thenReturn(Map.of("jobId", "unstamped", "jobType", "PROFILE_CHECK", "projectId", "p1",
                "status", "COMPLETED", "axiomCount", 5));
        when(worker.getJob("classify")).thenReturn(Map.of("jobId", "classify", "jobType", "REASONER_CLASSIFY", "projectId", "p1",
                "status", "COMPLETED"));
        when(worker.getJob("running-draft")).thenReturn(Map.of("jobId", "running-draft", "jobType", "PROFILE_CHECK", "projectId", "p1",
                "status", "PROCESSING", "scope", "draft", "privateOwner", "u-ann", "requester", "u-ann"));
        when(worker.cancelJob(anyString())).thenReturn(Map.of("success", true, "cancelled", true));
        controller = new DLQueryJobController(mock(DLQueryQueueManager.class));
        ReflectionTestUtils.setField(controller, "reasonerWorkerClient", worker);
        ReflectionTestUtils.setField(controller, "reasoningJobRelayService", relay);
        ReflectionTestUtils.setField(controller, "reasonerWorkerEnabled", true);
        ReflectionTestUtils.setField(controller, "jobAccess", jobAccess);
    }

    @AfterEach
    void tearDown() {
        JwtIdentityExtractor.requireSignature(null);
    }

    private static MockHttpServletRequest as(String email, String userId) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("10.0.0.5");
        request.addHeader("Authorization", "Bearer "
                + JWT.create().withSubject(email).withClaim("email", email).withClaim("userId", userId).sign(Algorithm.HMAC256(KEY.getEncoded())));
        return request;
    }

    @Test
    void theOwnerReadsTheirPrivateResultWithoutTheOwnerFieldLeaking() {
        var response = controller.getJob("draft", as("ann@x.org", "u-ann"));

        assertEquals(200, response.getStatusCode().value());
        assertEquals(5, response.getBody().get("axiomCount"));
        assertFalse(response.getBody().containsKey("privateOwner"));
    }

    @Test
    void anotherProjectMemberCannotReadSomeoneElsesPrivateResult() {
        assertEquals(404, controller.getJob("draft", as("bob@x.org", "u-bob")).getStatusCode().value());
    }

    @Test
    void evenTheProjectOwnerCannotReadAMembersPrivateResult() {
        assertEquals(404, controller.getJob("draft", as("owner@x.org", "u-owner")).getStatusCode().value());
    }

    @Test
    void aStrangerAndAnAnonymousCallerAreRefused() {
        assertEquals(404, controller.getJob("draft", as("eve@x.org", "u-eve")).getStatusCode().value());
        assertEquals(401, controller.getJob("draft", new MockHttpServletRequest()).getStatusCode().value());
    }

    @Test
    void aFinishedPrivateResultKeptInTheEditorsOwnCopyIsStillOnlyForItsOwner() {
        relay.applyWorkerEvent(Map.of("jobId", "kept", "projectId", "p1", "status", "COMPLETED",
                "result", Map.of("scope", "draft", "privateOwner", "u-ann", "profiles", java.util.List.of(), "axiomCount", 5)));

        assertEquals(404, controller.getJob("kept", as("bob@x.org", "u-bob")).getStatusCode().value());
        assertEquals(404, controller.getJob("kept", as("owner@x.org", "u-owner")).getStatusCode().value());
        var own = controller.getJob("kept", as("ann@x.org", "u-ann"));
        assertEquals(200, own.getStatusCode().value());
        assertFalse(own.getBody().containsKey("privateOwner"));
        assertEquals(5, own.getBody().get("axiomCount"));
    }

    @Test
    void aSavedResultStaysReadableByEveryProjectMember() {
        assertEquals(200, controller.getJob("saved", as("bob@x.org", "u-bob")).getStatusCode().value());
        assertEquals(200, controller.getJob("saved", as("ann@x.org", "u-ann")).getStatusCode().value());
    }

    @Test
    void onlyTheOwnerCanStopAPrivateJobAndTheStopReachesTheWorker() {
        assertEquals(404, controller.cancelJob("draft", as("bob@x.org", "u-bob")).getStatusCode().value());
        verify(worker, never()).cancelJob("draft");

        assertEquals(200, controller.cancelJob("draft", as("ann@x.org", "u-ann")).getStatusCode().value());
        verify(worker).cancelJob("draft");
    }

    @Test
    void aStopForAJobTheEditorNeverRelayedStillResolvesItsProjectFromTheWorker() {
        assertEquals(200, controller.cancelJob("saved", as("ann@x.org", "u-ann")).getStatusCode().value());
        assertEquals(404, controller.cancelJob("saved", as("eve@x.org", "u-eve")).getStatusCode().value());
    }

    @Test
    void stopIsRefusedAndNotForwardedWhenTheWorkerCannotSayWhoOwnsTheJob() {
        when(worker.getJob("saved")).thenReturn(null);
        assertEquals(404, controller.cancelJob("saved", as("ann@x.org", "u-ann")).getStatusCode().value());
        assertEquals(404, controller.cancelJob("saved", as("bob@x.org", "u-bob")).getStatusCode().value());
        verify(worker, never()).cancelJob("saved");
    }

    @Test
    void aMemberCannotStopAColleaguesSavedProfileCheck() {
        assertEquals(404, controller.cancelJob("saved", as("bob@x.org", "u-bob")).getStatusCode().value());
        verify(worker, never()).cancelJob("saved");
    }

    @Test
    void aProfileJobWithoutPositiveScopeIsRefusedToEveryMember() {
        assertEquals(404, controller.getJob("unstamped", as("bob@x.org", "u-bob")).getStatusCode().value());
        assertEquals(404, controller.getJob("unstamped", as("ann@x.org", "u-ann")).getStatusCode().value());
        assertEquals(404, controller.cancelJob("unstamped", as("ann@x.org", "u-ann")).getStatusCode().value());
    }

    @Test
    void aRelayedProfileResultWithoutScopeIsRefused() {
        relay.applyWorkerEvent(Map.of("jobId", "old", "projectId", "p1", "status", "COMPLETED",
                "result", Map.of("profiles", java.util.List.of(), "axiomCount", 5)));

        assertEquals(404, controller.getJob("old", as("bob@x.org", "u-bob")).getStatusCode().value());
    }

    @Test
    void aRunningPrivateJobIsAlsoHiddenFromOtherMembers() {
        assertEquals(404, controller.getJob("running-draft", as("bob@x.org", "u-bob")).getStatusCode().value());
        assertEquals(404, controller.cancelJob("running-draft", as("bob@x.org", "u-bob")).getStatusCode().value());
        assertEquals(200, controller.getJob("running-draft", as("ann@x.org", "u-ann")).getStatusCode().value());
    }

    @Test
    void otherKindsOfJobKeepTheirOldAccessRules() {
        assertEquals(200, controller.getJob("classify", as("bob@x.org", "u-bob")).getStatusCode().value());
        assertEquals(200, controller.cancelJob("classify", as("bob@x.org", "u-bob")).getStatusCode().value());
    }

    @Test
    void aStopThatCancelledNothingIsNotReportedAsSuccess() {
        when(worker.cancelJob("saved")).thenReturn(Map.of("success", true, "cancelled", false, "status", "COMPLETED"));

        var response = controller.cancelJob("saved", as("ann@x.org", "u-ann"));

        assertEquals(200, response.getStatusCode().value());
        assertEquals(false, response.getBody().get("success"));
        assertEquals(false, response.getBody().get("cancelled"));
    }

    @Test
    void aStopForAJobNobodyKnowsIsRefusedAndNeverForwarded() {
        when(worker.getJob("ghost")).thenReturn(Map.of("success", false, "error", "404"));

        assertEquals(404, controller.cancelJob("ghost", as("ann@x.org", "u-ann")).getStatusCode().value());
        verify(worker, never()).cancelJob("ghost");
    }

    @Test
    void aFinishedSavedReportStopsClaimingToBeCurrentOnceTheProjectMovesOn() {
        when(worker.getJob("old")).thenReturn(Map.of("jobId", "old", "jobType", "PROFILE_CHECK", "projectId", "p1",
                "status", "COMPLETED", "scope", "saved", "requester", "u-ann", "ontologyRevision", 5L,
                "revisionCurrent", true));
        self.research.ontology.owlEditor.service.MainGraphRevisionService revisions =
                mock(self.research.ontology.owlEditor.service.MainGraphRevisionService.class);
        when(revisions.getRevision("p1")).thenReturn(6L);
        self.research.ontology.owlEditor.service.ProfileFreshness freshness =
                new self.research.ontology.owlEditor.service.ProfileFreshness();
        ReflectionTestUtils.setField(freshness, "revisions", revisions);
        ReflectionTestUtils.setField(controller, "profileFreshness", freshness);

        var response = controller.getJob("old", as("ann@x.org", "u-ann"));

        assertEquals(200, response.getStatusCode().value());
        assertEquals(false, response.getBody().get("revisionCurrent"));
    }
}
