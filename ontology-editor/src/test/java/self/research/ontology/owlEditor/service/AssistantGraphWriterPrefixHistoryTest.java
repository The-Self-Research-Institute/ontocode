package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import self.research.ontology.owlEditor.document.AssistantApplyOperationDocument;
import self.research.ontology.owlEditor.document.AssistantEditGroupDocument;
import self.research.ontology.owlEditor.util.PerfPhases;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AssistantGraphWriterPrefixHistoryTest {

    private static final String BEFORE = """
            @prefix : <http://ex.org/pizza#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .

            :Pizza a owl:Class .
            """;

    private static final String AFTER = """
            @prefix : <http://ex.org/pizza#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix order: <http://ex.org/Order#> .
            @prefix pay: <http://ex.org/Payment#> .

            :Pizza a owl:Class .
            :Order a owl:Class .
            """;

    @TempDir
    Path dir;

    private AssistantApplyOperationService operations;
    private CodeViewReimportPipeline pipeline;
    private SparqlDatasetService dataset;
    private AssistantGraphWriter writer;
    private Path source;
    private Path spliced;

    @BeforeEach
    void setUp() throws Exception {
        operations = mock(AssistantApplyOperationService.class);
        pipeline = mock(CodeViewReimportPipeline.class);
        dataset = mock(SparqlDatasetService.class);
        writer = new AssistantGraphWriter(operations, pipeline, dataset, mock(AssistantApplyFailureHandler.class));
        source = Files.writeString(dir.resolve("code-view.ttl"), BEFORE);
        spliced = Files.writeString(dir.resolve("spliced.ttl"), AFTER);
        when(operations.prepare(any(), anyString())).thenReturn(new AssistantApplyOperationDocument());
        when(operations.snapshotOf(any())).thenReturn(dir.resolve("snapshot.ttl"));
        when(dataset.getDraftGraphUri(anyString(), anyString())).thenReturn("urn:draft");
        when(pipeline.reimport(any())).thenAnswer(inv -> {
            Files.delete(source);
            return new CodeViewReimportPipeline.ReimportResult("turtle", RDFFormat.TURTLE, 7L);
        });
    }

    private static AssistantEditGroupDocument group(boolean draft, String newText) {
        AssistantEditGroupDocument.EditEntry edit = AssistantEditGroupDocument.EditEntry.builder()
                .startLine(4).lineCount(0).originalText("").newText(newText).lineDelta(2).build();
        return AssistantEditGroupDocument.builder().id("g1").projectId("p").targetPath("turtle")
                .draft(draft).draftUserId(draft ? "u1" : null).edits(List.of(edit)).build();
    }

    private static Map<String, String> before() {
        Map<String, String> prefixes = new LinkedHashMap<>();
        prefixes.put("", "http://ex.org/pizza#");
        prefixes.put("owl", "http://www.w3.org/2002/07/owl#");
        prefixes.put("rdfs", "http://www.w3.org/2000/01/rdf-schema#");
        return prefixes;
    }

    private static Map<String, String> after() {
        Map<String, String> prefixes = before();
        prefixes.put("order", "http://ex.org/Order#");
        prefixes.put("pay", "http://ex.org/Payment#");
        return prefixes;
    }

    @Test
    void prefixesAddedByAnAiEditAreComparedWithTheFileAsItWasBeforeTheReimportClearedIt() {
        AssistantGraphWriter.Outcome outcome = writer.write(group(false, "@prefix order: <http://ex.org/Order#> ."),
                source, spliced, "u@x.com", false, new PerfPhases(), null);

        assertNull(outcome.failure());
        verify(pipeline).recordPrefixChanges(eq("p"), eq("u@x.com"), eq("u@x.com"), eq(false), any(),
                eq(before()), eq(after()));
    }

    @Test
    void theDraftPathAlsoComparesWithThePrefixesFromBeforeTheEdit() {
        writer.write(group(true, "@prefix order: <http://ex.org/Order#> ."), source, spliced, "u@x.com", false,
                new PerfPhases(), null);

        verify(pipeline).recordPrefixChanges(eq("p"), eq("u1"), eq("u@x.com"), eq(true), any(), eq(before()), eq(after()));
    }

    @Test
    void anEditThatDoesNotTouchPrefixDeclarationsRecordsNoPrefixChange() {
        writer.write(group(false, ":Order a owl:Class ."), source, spliced, "u@x.com", false, new PerfPhases(), null);

        verify(pipeline, never()).recordPrefixChanges(anyString(), anyString(), anyString(), anyBoolean(), any(),
                anyMap(), anyMap());
    }
}
