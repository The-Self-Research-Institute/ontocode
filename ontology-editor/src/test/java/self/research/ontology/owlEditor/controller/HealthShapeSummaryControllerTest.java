package self.research.ontology.owlEditor.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.service.DesktopSavedShapes;
import self.research.ontology.owlEditor.service.HealthShapeSummaryService;
import self.research.ontology.owlEditor.service.ProjectAccessService;
import self.research.ontology.owlEditor.service.ProjectAuthorization;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class HealthShapeSummaryControllerTest {
    private static final String URL = "/api/ontology/sample/health-shapes/summary";
    private static final String VERIFIED = EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE;
    private static final String RULE = "@prefix sh: <http://www.w3.org/ns/shacl#> . "
            + "@prefix ex: <http://example.org/v#> . "
            + "ex:S a sh:NodeShape ; sh:targetClass ex:Obs ; sh:property [ sh:path ex:p ; sh:minCount 1 ] .";

    private final ProjectAccessService access = mock(ProjectAccessService.class);
    private final ObjectMapper json = new ObjectMapper();

    private MockMvc mvc(boolean trialOn) {
        return mvc(trialOn, null);
    }

    @SuppressWarnings("unchecked")
    private MockMvc mvc(boolean trialOn, DesktopSavedShapes desktop) {
        ObjectProvider<DesktopSavedShapes> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(desktop);
        return MockMvcBuilders.standaloneSetup(new HealthShapeSummaryController(
                new HealthShapeSummaryService(trialOn), new ProjectAuthorization(access, false), json, provider)).build();
    }

    @BeforeEach
    void allowReader() {
        when(access.hasProjectAccess("sample", "reader", null)).thenReturn(true);
    }

    private String body(String text) throws Exception {
        return json.writeValueAsString(java.util.Map.of("text", text));
    }

    @Test
    void anonymousAndOutsiderRequestsAreRefused() throws Exception {
        mvc(true).perform(post(URL).contentType(MediaType.APPLICATION_JSON).content(body(RULE)))
                .andExpect(status().isUnauthorized());
        mvc(true).perform(post(URL).requestAttr(VERIFIED, "outsider").contentType(MediaType.APPLICATION_JSON)
                .content(body(RULE))).andExpect(status().isForbidden());
    }

    @Test
    void aReaderGetsOneSentencePerRule() throws Exception {
        mvc(true).perform(post(URL).requestAttr(VERIFIED, "reader").contentType(MediaType.APPLICATION_JSON)
                        .content(body(RULE)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETE"))
                .andExpect(jsonPath("$.rules[0].sentences[0]").value("must have at least one value for p"));
    }

    @Test
    void whenTheTrialIsOffTheAnswerIsDisabledAndNothingIsParsed() throws Exception {
        mvc(false).perform(post(URL).requestAttr(VERIFIED, "reader").contentType(MediaType.APPLICATION_JSON)
                        .content(body(RULE)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DISABLED"))
                .andExpect(jsonPath("$.rules").isEmpty());
    }

    @Test
    void anOversizedBodyIsRefusedBeforeItIsParsed() throws Exception {
        mvc(true).perform(post(URL).requestAttr(VERIFIED, "reader").contentType(MediaType.APPLICATION_JSON)
                        .content(body("x".repeat(HealthShapeSummaryController.MAX_BODY_BYTES + 10))))
                .andExpect(status().isPayloadTooLarge());
    }

    @Test
    void aBodyThatIsNotJsonIsABadRequest() throws Exception {
        mvc(true).perform(post(URL).requestAttr(VERIFIED, "reader").contentType(MediaType.APPLICATION_JSON)
                        .content("not json"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void textOverTheCheckSizeLimitComesBackAsAFailedSummaryNotAnError() throws Exception {
        mvc(true).perform(post(URL).requestAttr(VERIFIED, "reader").contentType(MediaType.APPLICATION_JSON)
                        .content(body("# " + "x".repeat(140_000))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("FAILED"))
                .andExpect(jsonPath("$.reason").value("SHAPES_LIMIT"));
    }

    @Test
    void theLongestAllowedTextFitsInTheRequestInAnyLanguage() throws Exception {
        mvc(true).perform(post(URL).requestAttr(VERIFIED, "reader").contentType(MediaType.APPLICATION_JSON)
                        .content(body("# " + "\u0BA4".repeat(131_070))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETE"));
    }

    private static final String SAVED_URL = "/api/ontology/sample/health-shapes/saved";

    @Test
    void savedRulesAreRefusedForAnonymousAndOutsiderRequests() throws Exception {
        var desktop = mock(DesktopSavedShapes.class);
        mvc(true, desktop).perform(get(SAVED_URL)).andExpect(status().isUnauthorized());
        mvc(true, desktop).perform(get(SAVED_URL).requestAttr(VERIFIED, "outsider")).andExpect(status().isForbidden());
        org.mockito.Mockito.verifyNoInteractions(desktop);
    }

    @Test
    void savedRulesDoNotExistOnTheWeb() throws Exception {
        mvc(true, null).perform(get(SAVED_URL).requestAttr(VERIFIED, "reader")).andExpect(status().isNotFound());
    }

    @Test
    void aReaderOnDesktopGetsTheRulesStoredInTheSavedFileWithoutCaching() throws Exception {
        var desktop = mock(DesktopSavedShapes.class);
        when(desktop.read("sample")).thenReturn(new DesktopSavedShapes.Rules(true, "saved rules"));

        mvc(true, desktop).perform(get(SAVED_URL).requestAttr(VERIFIED, "reader"))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.known").value(true))
                .andExpect(jsonPath("$.text").value("saved rules"));
    }

    @Test
    void whenTheSavedFileCannotBeReadTheAnswerSaysUnknownInsteadOfGuessing() throws Exception {
        var desktop = mock(DesktopSavedShapes.class);
        when(desktop.read("sample")).thenReturn(new DesktopSavedShapes.Rules(false, null));

        mvc(true, desktop).perform(get(SAVED_URL).requestAttr(VERIFIED, "reader"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.known").value(false))
                .andExpect(jsonPath("$.text").doesNotExist());
    }
}
