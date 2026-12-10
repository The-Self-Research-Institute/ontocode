package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.StringReader;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class OntologyMetadataServiceTest {

    @Mock
    private SparqlDatasetService datasetService;
    @Mock
    private ProjectMetadataService projectMetadataService;
    @Mock
    private OntologyMutationService mutationService;
    @Mock
    private GeneralClassAxiomService generalClassAxiomService;
    @Mock
    private ProjectImportService importService;
    @Mock
    private ManchesterExpressionService manchesterExpressionService;
    @Mock
    private OntologyHistoryService historyService;
    @Mock
    private StorageManager storageManager;

    private OntologyMetadataService service;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        service = new OntologyMetadataService(datasetService, projectMetadataService, mutationService,
                generalClassAxiomService, importService, manchesterExpressionService, storageManager);
        ReflectionTestUtils.setField(service, "historyService", historyService);

        @SuppressWarnings("unchecked")
        java.util.Map<String, String> ontologyIriCache =
                (java.util.Map<String, String>) ReflectionTestUtils.getField(service, "ontologyIriCache");
        ontologyIriCache.put("proj-1", "http://ex.org/onto");
    }

    @AfterEach
    void tearDown() {
        SparqlQueryContext.clear();
    }

    @Test
    void readsTheRootHeaderEvenIfAnImportWasLoadedFirstAndUsesAVersionIri() throws Exception {
        assertEquals("http://ex.org/project", readHeader("<http://ex.org/project>"));
    }

    @Test
    void anAnonymousProjectNeverInheritsItsImportedOntologysIri() throws Exception {
        assertNull(readHeader("[]"));
    }

    private String readHeader(String root) throws Exception {
        var repository = new SailRepository(new MemoryStore());
        try (var connection = repository.getConnection()) {
            connection.add(new StringReader("""
                    @prefix owl: <http://www.w3.org/2002/07/owl#> .
                    <http://ex.org/bfo> a owl:Ontology ; owl:versionIRI <http://ex.org/bfo/v1> ;
                      owl:imports <http://ex.org/external> .
                    <http://ex.org/external> a owl:Ontology .
                    %s a owl:Ontology ; owl:imports <http://ex.org/bfo/v1> .
                    """.formatted(root)), "", RDFFormat.TURTLE);
            when(datasetService.execSelect(eq("fresh-project"), anyString())).thenAnswer(call -> {
                try (var rows = connection.prepareTupleQuery(call.getArgument(1, String.class)).evaluate()) {
                    return new SimpleTupleQueryResult(rows.getBindingNames(), QueryResults.asList(rows));
                }
            });
            return service.currentOntologyIri("fresh-project", false, null);
        } finally {
            repository.shutDown();
        }
    }

    @Test
    void getPrefixesMergesDraftOverridesOverThePublicMapWhenDrafting() {
        when(projectMetadataService.readMeta("proj-1"))
                .thenReturn(Optional.of(Map.of("prefixes", Map.of("ex", "http://ex.org/"))));
        SparqlQueryContext.setUserId("u1");
        when(datasetService.hasActiveDraftOverlay("proj-1", "u1")).thenReturn(true);
        when(datasetService.readProjectPrefixes("proj-1", true, "u1"))
                .thenReturn(Map.of("ex", "http://ex.org/draft/", "new", "http://new.org/"));

        List<Map<String, String>> result = service.getPrefixes("proj-1");

        assertEquals("http://ex.org/draft/",
                result.stream().filter(p -> p.get("prefix").equals("ex")).findFirst().orElseThrow().get("namespace"));
        assertTrue(result.stream().anyMatch(p -> p.get("prefix").equals("new")));
    }

    @Test
    void getPrefixesSkipsDraftOverlayWhenNotDrafting() {
        when(projectMetadataService.readMeta("proj-1"))
                .thenReturn(Optional.of(Map.of("prefixes", Map.of("ex", "http://ex.org/"))));

        List<Map<String, String>> result = service.getPrefixes("proj-1");

        assertEquals("http://ex.org/",
                result.stream().filter(p -> p.get("prefix").equals("ex")).findFirst().orElseThrow().get("namespace"));
    }

    @Test
    void getPrefixesStripsTheColonSuffixFromTheGraphDbFallback() {
        when(projectMetadataService.readMeta("proj-1")).thenReturn(Optional.empty());
        when(datasetService.getPrefixes("proj-1")).thenReturn(Map.of("foaf:", "http://xmlns.com/foaf/0.1/"));

        List<Map<String, String>> result = service.getPrefixes("proj-1");

        assertTrue(result.stream().anyMatch(p -> p.get("prefix").equals("foaf")));
        assertTrue(result.stream().noneMatch(p -> p.get("prefix").equals("foaf:")));
    }

    @Test
    void updatePrefixStripsTheColonSuffixWhenSeedingFromTheGraphDbFallback() {
        when(projectMetadataService.readMeta("proj-1")).thenReturn(Optional.empty());
        when(datasetService.getPrefixes("proj-1")).thenReturn(Map.of("foaf:", "http://xmlns.com/foaf/0.1/"));

        service.updatePrefix("proj-1", "ex", "http://ex.org/", null);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> metaCaptor = ArgumentCaptor.forClass(Map.class);
        verify(projectMetadataService).writeMeta(eq("proj-1"), metaCaptor.capture());
        @SuppressWarnings("unchecked")
        Map<String, String> savedPrefixes = (Map<String, String>) metaCaptor.getValue().get("prefixes");
        assertEquals("http://xmlns.com/foaf/0.1/", savedPrefixes.get("foaf"));
        assertTrue(savedPrefixes.containsKey("ex"));
        assertTrue(savedPrefixes.keySet().stream().noneMatch(k -> k.endsWith(":")));
    }

    @Test
    void updatePrefixInPublicModeInvalidatesTheCodeViewCache() {
        when(projectMetadataService.readMeta("proj-1")).thenReturn(Optional.empty());
        when(datasetService.getPrefixes("proj-1")).thenReturn(Map.of());

        service.updatePrefix("proj-1", "ex", "http://ex.org/", null);

        verify(storageManager).clearCodeViewCache("proj-1");
    }

    @Test
    void deletePrefixInPublicModeInvalidatesTheCodeViewCache() {
        when(projectMetadataService.readMeta("proj-1"))
                .thenReturn(Optional.of(new java.util.HashMap<>(Map.of("prefixes", new java.util.HashMap<>(Map.of("ex", "http://ex.org/"))))));

        service.deletePrefix("proj-1", "ex");

        verify(storageManager).clearCodeViewCache("proj-1");
    }

    @Test
    void updatePrefixInDraftModeRoutesToTheDraftOverridesNotThePublicMetadata() {
        service.updatePrefix("proj-1", "ex", "http://ex.org/", null, true, "u1");

        verify(datasetService).updateDraftPrefix("proj-1", "u1", "ex", "http://ex.org/", null);
        verify(projectMetadataService, never()).writeMeta(anyString(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void updatePrefixInDraftModeInvalidatesTheDraftCodeViewCache() {
        service.updatePrefix("proj-1", "ex", "http://ex.org/", null, true, "u1");

        verify(storageManager).bumpDraftGraphVersion("proj-1", "u1");
    }

    @Test
    void deletePrefixInDraftModeRoutesToTheDraftOverridesNotThePublicMetadata() {
        service.deletePrefix("proj-1", "ex", true, "u1");

        verify(datasetService).deleteDraftPrefix("proj-1", "u1", "ex");
        verify(projectMetadataService, never()).readMeta(anyString());
        verify(projectMetadataService, never()).writeMeta(anyString(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void deletePrefixInDraftModeInvalidatesTheDraftCodeViewCache() {
        service.deletePrefix("proj-1", "ex", true, "u1");

        verify(storageManager).bumpDraftGraphVersion("proj-1", "u1");
    }

    @Test
    void addOntologyAnnotationThreadsUsernameIntoHistoryAwareUpdate() {
        service.addOntologyAnnotation("proj-1", "http://ex.org/prop", "value", null, null,
                false, "u1", "User One");

        verify(mutationService).applyRawUpdateWithHistory(eq("proj-1"), anyString(), eq(false),
                eq("u1"), eq("User One"));
    }

    @Test
    void addGCIFallbackRecordsGroupedMutationWithUsername() throws Exception {
        doThrow(new RuntimeException("manchester parse failed"))
                .when(generalClassAxiomService)
                .addGeneralClassAxiom(anyString(), anyString(), anyString(), eq(false), anyString(), anyString());

        service.addGCI("proj-1", "http://ex.org/A and http://ex.org/B", "http://ex.org/C",
                false, "u1", "User One");

        ArgumentCaptor<List<OntologyMutationService.MutationOp>> opsCaptor = ArgumentCaptor.forClass(List.class);
        verify(historyService).recordGroupedMutations(eq("proj-1"), eq("u1"), eq("User One"),
                opsCaptor.capture(), eq(false));
        assertEquals(1, opsCaptor.getValue().size());
        assertEquals("addGCAIntersection", opsCaptor.getValue().get(0).type());
    }

    @Test
    void addGCIGoesThroughTheExactRecorderSoItCanBeUndone() throws Exception {
        doThrow(new RuntimeException("manchester parse failed"))
                .when(generalClassAxiomService)
                .addGeneralClassAxiom(anyString(), anyString(), anyString(), eq(false), anyString(), anyString());
        ExactChangeRecorder recorder = org.mockito.Mockito.mock(ExactChangeRecorder.class);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "exactRecorder", recorder);
        ArgumentCaptor<Runnable> apply = ArgumentCaptor.forClass(Runnable.class);
        when(recorder.recordGrouped(eq("proj-1"), eq(false), eq("u1"), eq("User One"), org.mockito.ArgumentMatchers.anyList(),
                apply.capture())).thenReturn("cs-1");

        service.addGCI("proj-1", "http://ex.org/A and http://ex.org/B", "http://ex.org/C", false, "u1", "User One");

        verify(recorder).recordGrouped(eq("proj-1"), eq(false), eq("u1"), eq("User One"),
                org.mockito.ArgumentMatchers.anyList(), org.mockito.ArgumentMatchers.any(Runnable.class));
        verify(historyService, never()).recordGroupedMutations(anyString(), anyString(), anyString(),
                org.mockito.ArgumentMatchers.anyList(), org.mockito.ArgumentMatchers.anyBoolean());
        apply.getValue().run();
        verify(mutationService).apply(eq("proj-1"), org.mockito.ArgumentMatchers.anyList());
    }

    @Test
    void refreshingAfterAnUndoReadsTheIriFromTheLiveModelOnDesktopNotFromTheStaleStore() throws Exception {
        var manager = org.semanticweb.owlapi.apibinding.OWLManager.createOWLOntologyManager();
        var ontology = manager.createOntology(new org.semanticweb.owlapi.model.OWLOntologyID(
                java.util.Optional.of(org.semanticweb.owlapi.model.IRI.create("http://ex.org/restored")),
                java.util.Optional.of(org.semanticweb.owlapi.model.IRI.create("http://ex.org/restored/1.0"))));
        var cache = org.mockito.Mockito.mock(self.research.ontology.owlEditor.cache.ProjectOntologyCache.class);
        when(cache.get("proj-1")).thenReturn(Optional.of(
                new self.research.ontology.owlEditor.cache.ProjectOntologyCache.CachedOntology(ontology, null, manager, false)));
        var desktop = org.mockito.Mockito.mock(DesktopOwlApiMutationService.class);
        when(desktop.isAuthoritative("proj-1")).thenReturn(true);
        ReflectionTestUtils.setField(service, "ontologyCache", cache);
        ReflectionTestUtils.setField(service, "desktopProvider", new org.springframework.beans.factory.support.StaticListableBeanFactory(
                java.util.Map.of("desktop", desktop)).getBeanProvider(DesktopOwlApiMutationService.class));
        when(projectMetadataService.readMeta("proj-1")).thenReturn(Optional.of(
                new java.util.HashMap<String, Object>(Map.of("ontologyIRI", "http://ex.org/stale"))));

        service.refreshOntologyMetadata("proj-1");

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> written = ArgumentCaptor.forClass(Map.class);
        verify(projectMetadataService).writeMeta(eq("proj-1"), written.capture());
        assertEquals("http://ex.org/restored", written.getValue().get("ontologyIRI"));
        assertEquals("http://ex.org/restored/1.0", written.getValue().get("versionIRI"));
        verify(datasetService, never()).execSelect(anyString(), anyString());
    }

    @Test
    void theOntologyIriComesFromTheLiveModelOnDesktopEvenWhenTheGraphStoreHasNothingYet() throws Exception {
        var manager = org.semanticweb.owlapi.apibinding.OWLManager.createOWLOntologyManager();
        var ontology = manager.createOntology(org.semanticweb.owlapi.model.IRI.create("http://ex.org/live"));
        var cache = org.mockito.Mockito.mock(self.research.ontology.owlEditor.cache.ProjectOntologyCache.class);
        when(cache.get("proj-1")).thenReturn(Optional.of(
                new self.research.ontology.owlEditor.cache.ProjectOntologyCache.CachedOntology(ontology, null, manager, false)));
        var desktop = org.mockito.Mockito.mock(DesktopOwlApiMutationService.class);
        when(desktop.isAuthoritative("proj-1")).thenReturn(true);
        ReflectionTestUtils.setField(service, "ontologyCache", cache);
        ReflectionTestUtils.setField(service, "desktopProvider", new org.springframework.beans.factory.support.StaticListableBeanFactory(
                java.util.Map.of("desktop", desktop)).getBeanProvider(DesktopOwlApiMutationService.class));

        assertEquals("http://ex.org/live", service.currentOntologyIri("proj-1", false, null));
        verify(datasetService, never()).execSelect(anyString(), anyString());
    }

    @Test
    void theFirstMetadataLoadOnDesktopDoesNotWaitForOrQueryTheGraphStoreWhenTheLiveModelIsLoaded() throws Exception {
        var manager = org.semanticweb.owlapi.apibinding.OWLManager.createOWLOntologyManager();
        var ontology = manager.createOntology(new org.semanticweb.owlapi.model.OWLOntologyID(
                java.util.Optional.of(org.semanticweb.owlapi.model.IRI.create("http://ex.org/live")),
                java.util.Optional.of(org.semanticweb.owlapi.model.IRI.create("http://ex.org/live/2.0"))));
        manager.applyChange(new org.semanticweb.owlapi.model.AddImport(ontology, manager.getOWLDataFactory()
                .getOWLImportsDeclaration(org.semanticweb.owlapi.model.IRI.create("http://ex.org/other"))));
        var cache = org.mockito.Mockito.mock(self.research.ontology.owlEditor.cache.ProjectOntologyCache.class);
        when(cache.get("proj-1")).thenReturn(Optional.of(
                new self.research.ontology.owlEditor.cache.ProjectOntologyCache.CachedOntology(ontology, null, manager, false)));
        var desktop = org.mockito.Mockito.mock(DesktopOwlApiMutationService.class);
        when(desktop.isAuthoritative("proj-1")).thenReturn(true);
        ReflectionTestUtils.setField(service, "ontologyCache", cache);
        ReflectionTestUtils.setField(service, "desktopProvider", new org.springframework.beans.factory.support.StaticListableBeanFactory(
                java.util.Map.of("desktop", desktop)).getBeanProvider(DesktopOwlApiMutationService.class));
        when(projectMetadataService.readMeta("proj-1")).thenReturn(Optional.empty());
        var format = new org.semanticweb.owlapi.formats.RDFXMLDocumentFormat();
        format.setPrefix("ex:", "http://ex.org/");
        manager.setOntologyFormat(ontology, format);

        Map<String, Object> metadata = service.getMetadata("proj-1");

        verify(importService, never()).syncProjectToFuseki(anyString());
        assertTrue(metadata.get("prefixes").toString().contains("http://ex.org/"));
        verify(datasetService, never()).execSelect(anyString(), anyString());
        assertEquals("http://ex.org/live", metadata.get("ontologyIRI"));
        assertEquals("http://ex.org/live/2.0", metadata.get("versionIRI"));
        assertEquals(List.of("http://ex.org/other"), metadata.get("imports"));
    }

    @Test
    void theFirstMetadataLoadOutsideDesktopStillSyncsAndQueriesTheGraphStore() {
        givenPublicPrefixes(Map.of("ex", "http://ex.org/"));

        service.getMetadata("proj-1");

        verify(importService).syncProjectToFuseki("proj-1");
    }

    private void givenPublicPrefixes(Map<String, String> prefixes) {
        when(projectMetadataService.readMeta("proj-1")).thenReturn(Optional.of(
                new java.util.HashMap<String, Object>(Map.of("prefixes", new java.util.HashMap<>(prefixes)))));
    }

    private void verifyHistory(String opType, String label, String oldValue, String newValue, String description,
                               boolean draft) {
        verifyHistory(opType, label, oldValue, newValue, description, null, draft);
    }

    private void verifyHistory(String opType, String label, String oldValue, String newValue, String description,
                               String oldPrefix, boolean draft) {
        verify(historyService).recordEdit(eq("proj-1"), eq("user-7"), eq("Uma"), eq(opType), org.mockito.ArgumentMatchers.isNull(),
                eq(label), eq(oldValue), eq(newValue), eq(description), eq(oldPrefix),
                org.mockito.ArgumentMatchers.isNull(), eq(draft), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void addingAPublicPrefixIsRecordedInTheChangeHistoryWithWhoDidIt() {
        givenPublicPrefixes(Map.of("owl", "http://www.w3.org/2002/07/owl#"));

        service.updatePrefix("proj-1", "ex", "http://ex.org/", null, false, null, "user-7", "Uma");

        verifyHistory("prefixAdded", "ex", null, "http://ex.org/", "added ex: <http://ex.org/>", false);
    }

    @Test
    void changingAPublicPrefixNamespaceRecordsTheOldAndNewValue() {
        givenPublicPrefixes(Map.of("ex", "http://old.org/"));

        service.updatePrefix("proj-1", "ex", "http://new.org/", "ex", false, null, "user-7", "Uma");

        verifyHistory("prefixModified", "ex", "http://old.org/", "http://new.org/",
                "changed ex from <http://old.org/> to <http://new.org/>", false);
    }

    @Test
    void renamingAPublicPrefixIsDescribedAsARename() {
        givenPublicPrefixes(Map.of("old", "http://ex.org/"));

        service.updatePrefix("proj-1", "fresh", "http://ex.org/", "old", false, null, "user-7", "Uma");

        verifyHistory("prefixModified", "fresh", "http://ex.org/", "http://ex.org/",
                "renamed old to fresh: <http://ex.org/>", "old", false);
    }

    @Test
    void savingAPrefixWithoutChangingItRecordsNothing() {
        givenPublicPrefixes(Map.of("ex", "http://ex.org/"));

        service.updatePrefix("proj-1", "ex", "http://ex.org/", "ex", false, null, "user-7", "Uma");

        verify(historyService, never()).recordEdit(anyString(), anyString(), anyString(), anyString(), any(), any(),
                any(), any(), any(), any(), any(), org.mockito.ArgumentMatchers.anyBoolean(), any());
    }

    @Test
    void deletingAPublicPrefixIsRecordedWithTheNamespaceItHad() {
        givenPublicPrefixes(Map.of("ex", "http://ex.org/"));

        service.deletePrefix("proj-1", "ex", false, null, "user-7", "Uma");

        verifyHistory("prefixDeleted", "ex", "http://ex.org/", null, "removed ex", false);
    }

    @Test
    void deletingAPrefixThatDoesNotExistRecordsNothing() {
        givenPublicPrefixes(Map.of("ex", "http://ex.org/"));

        service.deletePrefix("proj-1", "missing", false, null, "user-7", "Uma");

        verify(historyService, never()).recordEdit(anyString(), anyString(), anyString(), anyString(), any(), any(),
                any(), any(), any(), any(), any(), org.mockito.ArgumentMatchers.anyBoolean(), any());
    }

    @Test
    void draftPrefixEditsAreRecordedAsDraftChanges() {
        service.updatePrefix("proj-1", "ex", "http://ex.org/", null, true, "user-7", "user-7", "Uma");
        service.deletePrefix("proj-1", "ex", true, "user-7", "user-7", "Uma");

        verifyHistory("prefixAdded", "ex", null, "http://ex.org/", "added ex: <http://ex.org/>", true);
        verifyHistory("prefixDeleted", "ex", null, null, "removed ex", true);
    }

    @Test
    void aFailureWritingTheHistoryNeverFailsThePrefixEdit() {
        givenPublicPrefixes(Map.of());
        doThrow(new RuntimeException("database down")).when(historyService).recordEdit(anyString(), anyString(),
                anyString(), anyString(), any(), any(), any(), any(), any(), any(), any(),
                org.mockito.ArgumentMatchers.anyBoolean(), any());

        service.updatePrefix("proj-1", "ex", "http://ex.org/", null, false, null, "user-7", "Uma");

        verify(projectMetadataService).writeMeta(eq("proj-1"), any());
    }

    @Test
    void anUnnamedActorIsRecordedAsSystemRatherThanFailing() {
        givenPublicPrefixes(Map.of());

        service.updatePrefix("proj-1", "ex", "http://ex.org/", null, false, null, null, null);

        verify(historyService).recordEdit(eq("proj-1"), eq("anonymous"), eq("System"), eq("prefixAdded"), any(), any(),
                any(), any(), any(), any(), any(), eq(false), any());
    }

    @Test
    void shapeRulesThatCannotBeReadAreRefusedBeforeAnythingIsWrittenOrRecorded() {
        String property = "urn:ontocode:health:shacl-shapes";
        String unclosed = "@prefix sh: <http://www.w3.org/ns/shacl#> .\nsh:S a sh:NodeShape ; sh:property [ sh:path sh:x ;";

        org.junit.jupiter.api.Assertions.assertThrows(HealthShapesWriteGuard.ShapesInvalid.class,
                () -> service.addOntologyAnnotation("proj-1", property, unclosed, null, null, false, "u1", "User"));
        org.junit.jupiter.api.Assertions.assertThrows(HealthShapesWriteGuard.ShapesInvalid.class,
                () -> service.updateOntologyAnnotation("proj-1", property, "old", unclosed, null, null, property, true,
                        "u1", "User"));

        org.mockito.Mockito.verifyNoInteractions(datasetService, mutationService, historyService);
    }
}
