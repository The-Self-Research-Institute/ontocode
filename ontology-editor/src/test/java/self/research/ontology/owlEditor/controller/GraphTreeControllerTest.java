package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;
import self.research.ontology.common.admission.RefusalReason;
import self.research.ontology.owlEditor.service.BusyException;
import self.research.ontology.owlEditor.service.ClassOutlinePages;
import self.research.ontology.owlEditor.service.GraphMemoryRoute;
import self.research.ontology.owlEditor.service.GraphTreeService;
import self.research.ontology.owlEditor.service.TreeTooLargeException;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class GraphTreeControllerTest {

    private static final String BASE = "/api/ontology/graph/proj-1--file.v2";

    @Mock
    private GraphTreeService graphs;
    @Mock
    private GraphMemoryRoute memory;
    private Object projectSeenByTheAccessCheck;
    private MockMvc mvc;

    @BeforeEach
    void open() {
        lenient().when(memory.route(anyString())).thenReturn(GraphMemoryRoute.Route.DATABASE);
        mvc = MockMvcBuilders.standaloneSetup(new GraphTreeController(graphs, memory)).setControllerAdvice(new BusyExceptionAdvice())
                .addInterceptors(new HandlerInterceptor() {
                    @Override
                    public boolean preHandle(jakarta.servlet.http.HttpServletRequest request,
                                             jakarta.servlet.http.HttpServletResponse response, Object handler) {
                        projectSeenByTheAccessCheck = ((Map<?, ?>) request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE))
                                .get("projectId");
                        return true;
                    }
                }).build();
    }

    private static String body(int count) {
        return "{\"iris\":[" + IntStream.range(0, count).mapToObj(i -> "\"http://x/" + i + "\"").collect(Collectors.joining(",")) + "]}";
    }

    @Test
    void everyAddressNamesTheProjectForTheAccessCheck() throws Exception {
        when(graphs.start(anyString(), anyBoolean())).thenReturn(new GraphTreeService.Start(0, "1", List.of(), List.of(), true));
        when(graphs.named(anyString(), anyBoolean(), any(), anyBoolean())).thenReturn(new GraphTreeService.Named("1", List.of(), List.of(), List.of(), List.of()));
        for (var request : List.of(get(BASE + "/start"), get(BASE + "/branch").param("classIri", "http://x/1"),
                post(BASE + "/nodes").contentType(MediaType.APPLICATION_JSON).content(body(1)), get(BASE + "/outline").param("rows", "0-9"),
                get(BASE + "/outline/shape"), get(BASE + "/outline/find").param("text", "a"),
                get(BASE + "/outline/names").param("classIri", "http://x/1#a"),
                post(BASE + "/outline/places").contentType(MediaType.APPLICATION_JSON).content(places(1)))) {
            projectSeenByTheAccessCheck = null;
            mvc.perform(request).andExpect(status().isOk());
            assertEquals("proj-1--file.v2", projectSeenByTheAccessCheck);
        }
    }

    @Test
    void aClickAsksForTwentyByDefault() throws Exception {
        mvc.perform(get(BASE + "/branch").param("classIri", "http://x/1#a")).andExpect(status().isOk());

        verify(graphs).branch("proj-1--file.v2", false, "http://x/1#a", 0, 20);
    }

    @Test
    void tooManyNamedClassesAreRefused() throws Exception {
        for (String body : List.of(body(501), body(0), "{}")) {
            mvc.perform(post(BASE + "/nodes").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
        }
        verifyNoInteractions(graphs);
    }

    @Test
    void aBusyServerAsksTheBrowserToWait() throws Exception {
        when(graphs.start(anyString(), anyBoolean())).thenThrow(new BusyException(RefusalReason.values()[0], "busy", 3_000));

        mvc.perform(get(BASE + "/start")).andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.retryAfterSeconds").value(3));
    }

    @Test
    void anOntologyThatIsTooLargeSaysSoInsteadOfFailing() throws Exception {
        when(graphs.start(anyString(), anyBoolean())).thenThrow(new TreeTooLargeException());

        mvc.perform(get(BASE + "/start")).andExpect(status().isOk()).andExpect(jsonPath("$.tooLarge").value(true));
    }

    @Test
    void aFailureIsNeverShownAsAnEmptyBranch() throws Exception {
        when(graphs.branch(anyString(), anyBoolean(), anyString(), anyInt(), anyInt())).thenThrow(new IllegalStateException("secret detail"));

        mvc.perform(get(BASE + "/branch").param("classIri", "http://x/1")).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("The graph could not be read. Please try again."))
                .andExpect(jsonPath("$.classes").doesNotExist());
    }

    @Test
    void theOutlineSendsTheRowsAskedForAndRefusesNonsense() throws Exception {
        mvc.perform(get(BASE + "/outline").param("rows", "0-499").param("tops", "true")).andExpect(status().isOk());
        verify(graphs).outline("proj-1--file.v2", false, null, "0-499", true);
        mvc.perform(get(BASE + "/outline").param("rows", "500-999").param("revision", "main:4.1")).andExpect(status().isOk());
        verify(graphs).outline("proj-1--file.v2", false, "main:4.1", "500-999", false);

        when(graphs.outline(anyString(), anyBoolean(), any(), anyString(), anyBoolean())).thenThrow(new IllegalArgumentException("Name the rows"));
        mvc.perform(get(BASE + "/outline").param("rows", "x")).andExpect(status().isBadRequest());
    }

    private static String places(int count) {
        return "{\"classes\":[" + IntStream.range(0, count).mapToObj(i -> "{\"id\":\"http://x/" + i + "\"}").collect(Collectors.joining(",")) + "]}";
    }

    @Test
    void anOutlineSearchWithNothingToLookForAndTooManyPlacesAreRefused() throws Exception {
        for (var request : List.of(get(BASE + "/outline/find"), get(BASE + "/outline/find").param("text", " "))) {
            mvc.perform(request).andExpect(status().isBadRequest());
        }
        for (String body : List.of(places(ClassOutlinePages.MAX_WANTED + 1), places(0), "{}")) {
            mvc.perform(post(BASE + "/outline/places").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
        }
        verifyNoInteractions(graphs);
    }

    @Test
    void aSearchCanAskForTheBestClassesAndForAllNamesBelowOne() throws Exception {
        mvc.perform(get(BASE + "/outline/find").param("text", "cell death").param("ids", "20")).andExpect(status().isOk());
        verify(graphs).outlineFind("proj-1--file.v2", false, null, "cell death", 20);
        mvc.perform(get(BASE + "/outline/names").param("classIri", "http://x/1#a").param("revision", "7")).andExpect(status().isOk());
        verify(graphs).outlineNames("proj-1--file.v2", false, "7", "http://x/1#a");
        mvc.perform(get(BASE + "/outline/names")).andExpect(status().isBadRequest());
    }

    @Test
    void theShapeIsSentAsCompactText() throws Exception {
        when(graphs.outlineShape(anyString(), anyBoolean(), any())).thenReturn(new ClassOutlinePages.Shape("7", 2, new byte[]{0, 5, 1, (byte) 131}));

        mvc.perform(get(BASE + "/outline/shape")).andExpect(status().isOk()).andExpect(jsonPath("$.shape").value("AAUBgw=="))
                .andExpect(jsonPath("$.revision").value("7"));
    }

    @Test
    void anOntologyStillOpeningOnDesktopSaysSo() throws Exception {
        when(memory.route(anyString())).thenReturn(GraphMemoryRoute.Route.WARMING);

        mvc.perform(get(BASE + "/start")).andExpect(status().isAccepted()).andExpect(jsonPath("$.warming").value(true));
        verifyNoInteractions(graphs);
    }
}
