package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.semanticweb.owlapi.formats.RDFXMLDocumentFormat;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.model.DraftSession;
import self.research.ontology.owlEditor.repository.DraftSessionRepository;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

class PublishNeverInventsConflictsTest {

    private static final String MAIN_GRAPH = "urn:graph:main";
    private static final String DRAFT_GRAPH = "urn:graph:draft";
    private static final String DRAFT_NEW = "http://pull-check.example/DraftNewClass";
    private static final String PUBLIC_NEW = "http://pull-check.example/PublicNewClass";
    private static final int MIN_FILES = 15;

    @Mock
    private SparqlDatasetService datasetService;
    @Mock
    private StorageManager storageManager;
    @Mock
    private DraftSessionRepository sessionRepository;
    @Mock
    private MainGraphRevisionService revisionService;
    @Mock
    private DraftBaselineStore baselineStore;
    @Mock
    private ProjectImportService importService;
    @Mock
    private ProjectMetadataService metadataService;
    @Mock
    private OntologyHistoryService historyService;

    @TempDir
    Path projectDir;

    private DraftPublishMergeService service;
    private OntologyMergeService mergeService;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        mergeService = new OntologyMergeService(datasetService, importService, storageManager,
                metadataService, historyService);
        service = new DraftPublishMergeService(datasetService, storageManager, mergeService, sessionRepository,
                revisionService);
        ReflectionTestUtils.setField(service, "baselineStore", baselineStore);
        when(storageManager.projectDir("p1")).thenReturn(projectDir);
        when(datasetService.getGraphUri("p1")).thenReturn(MAIN_GRAPH);
        when(datasetService.getDraftGraphUri("p1", "u1")).thenReturn(DRAFT_GRAPH);
        DraftSession session = new DraftSession("p1", "u1", 0, 1);
        when(datasetService.countMainGraphTriples("p1")).thenReturn(1L);
        when(revisionService.getRevision("p1")).thenReturn(0L);
        session.setBaselineSnapshotPath("baselines/u1.owl");
        when(sessionRepository.findByProjectIdAndUserId("p1", "u1")).thenReturn(Optional.of(session));
    }

    @Test
    void nothingChangedOnEitherSideListsNothingToPublishForEverySampleFile() throws Exception {
        List<String> problems = new ArrayList<>();
        for (Path file : sampleFiles()) {
            String same = rdfOf(file, null);
            Map<String, Object> result = analyze(same, same, same);
            if (!Integer.valueOf(0).equals(result.get("totalChanges")) || !Integer.valueOf(0).equals(result.get("conflictCount"))
                    || Boolean.TRUE.equals(result.get("publicChangedSinceDraft"))) {
                problems.add(file.getFileName() + " -> " + summary(result));
            }
        }
        assertTrue(problems.isEmpty(), "publish invented changes on: " + problems);
    }

    @Test
    void aClassAddedOnlyInTheDraftIsOneChangeAndNoConflictForEverySampleFile() throws Exception {
        List<String> problems = new ArrayList<>();
        for (Path file : sampleFiles()) {
            String start = rdfOf(file, null);
            Map<String, Object> result = analyze(start, rdfOf(file, DRAFT_NEW), start);
            if (!Integer.valueOf(1).equals(result.get("totalChanges")) || !Integer.valueOf(0).equals(result.get("conflictCount"))) {
                problems.add(file.getFileName() + " -> " + summary(result));
            }
        }
        assertTrue(problems.isEmpty(), "a draft-only addition was mishandled on: " + problems);
    }

    @Test
    void aClassAddedOnlyToPublicIsNotADraftChangeAndNotAConflictForEverySampleFile() throws Exception {
        List<String> problems = new ArrayList<>();
        for (Path file : sampleFiles()) {
            String start = rdfOf(file, null);
            Map<String, Object> result = analyze(start, start, rdfOf(file, PUBLIC_NEW));
            if (!Integer.valueOf(0).equals(result.get("totalChanges")) || !Integer.valueOf(0).equals(result.get("conflictCount"))
                    || !Boolean.TRUE.equals(result.get("publicChangedSinceDraft"))) {
                problems.add(file.getFileName() + " -> " + summary(result));
            }
        }
        assertTrue(problems.isEmpty(), "a public-only addition was mishandled on: " + problems);
    }

    @Test
    void differentClassesAddedOnEachSideNeverConflictForEverySampleFile() throws Exception {
        List<String> problems = new ArrayList<>();
        for (Path file : sampleFiles()) {
            String start = rdfOf(file, null);
            Map<String, Object> result = analyze(start, rdfOf(file, DRAFT_NEW), rdfOf(file, PUBLIC_NEW));
            if (!Integer.valueOf(0).equals(result.get("conflictCount"))) {
                problems.add(file.getFileName() + " -> " + summary(result));
            }
        }
        assertTrue(problems.isEmpty(), "unrelated edits conflicted on: " + problems);
    }

    @Test
    void theSameClassLabelledDifferentlyOnBothSidesIsExactlyOneConflict() throws Exception {
        Path file = sampleFiles().get(0);
        String start = rdfOf(file, null);
        String draft = rdfOf(file, DRAFT_NEW).replace("</rdf:RDF>", labelOn(DRAFT_NEW, "Mine") + "</rdf:RDF>");
        String publicSide = rdfOf(file, DRAFT_NEW).replace("</rdf:RDF>", labelOn(DRAFT_NEW, "Theirs") + "</rdf:RDF>");

        Map<String, Object> result = analyze(start, draft, publicSide);

        assertEquals(1, result.get("conflictCount"), summary(result));
    }

    private static String labelOn(String iri, String label) {
        return "<rdf:Description rdf:about=\"" + iri + "\"><rdfs:label xmlns:rdfs=\"http://www.w3.org/2000/01/rdf-schema#\">"
                + label + "</rdfs:label></rdf:Description>";
    }

    private Map<String, Object> analyze(String baseline, String draft, String publicSide) throws Exception {
        Path snapshot = projectDir.resolve("baselines");
        if (Files.isDirectory(snapshot)) {
            try (Stream<Path> old = Files.walk(snapshot)) {
                old.sorted(java.util.Comparator.reverseOrder()).forEach(path -> path.toFile().delete());
            }
        }
        when(baselineStore.load("p1", "u1")).thenReturn(Optional.of(baseline));
        when(datasetService.exportNamedGraph("p1", DRAFT_GRAPH, RDFFormat.RDFXML)).thenReturn(draft);
        when(datasetService.exportNamedGraph("p1", MAIN_GRAPH, RDFFormat.RDFXML)).thenReturn(publicSide);
        return service.analyzePublish("p1", "u1");
    }

    private static String summary(Map<String, Object> result) {
        return "totalChanges=" + result.get("totalChanges") + " conflictCount=" + result.get("conflictCount")
                + " publicChanged=" + result.get("publicChangedSinceDraft") + " changes=" + result.get("changes");
    }

    private String rdfOf(Path file, String extraClass) throws Exception {
        OWLOntology ontology = mergeService.loadOntologyFromRdf(Files.readString(file));
        OWLOntologyManager manager = ontology.getOWLOntologyManager();
        if (extraClass != null) {
            manager.addAxiom(ontology, manager.getOWLDataFactory()
                    .getOWLDeclarationAxiom(manager.getOWLDataFactory().getOWLClass(IRI.create(extraClass))));
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        manager.saveOntology(ontology, new RDFXMLDocumentFormat(), out);
        return out.toString(StandardCharsets.UTF_8);
    }

    private List<Path> sampleFiles() throws Exception {
        Path root = Path.of("..", "test-data");
        if (!Files.isDirectory(root)) {
            root = Path.of("test-data");
        }
        List<Path> files;
        try (Stream<Path> walk = Files.walk(root)) {
            files = walk.filter(Files::isRegularFile)
                    .filter(p -> {
                        String name = p.toString();
                        return name.endsWith(".owl") || name.endsWith(".rdf") || name.endsWith(".ofn");
                    })
                    .filter(p -> {
                        try {
                            return Files.size(p) < 5_000_000;
                        } catch (java.io.IOException e) {
                            return false;
                        }
                    })
                    .sorted().toList();
        }
        files = files.stream().filter(this::readable).toList();
        assertTrue(files.size() >= MIN_FILES, "only " + files.size() + " sample files found under " + root);
        return files;
    }

    private boolean readable(Path file) {
        try {
            rdfOf(file, null);
            return true;
        } catch (Exception | StackOverflowError cannotRoundTrip) {
            return false;
        }
    }
}
