package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.model.vocabulary.RDFS;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.Mockito;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.cache.ProjectOntologyCache;
import self.research.ontology.owlEditor.controller.OntologyCrudController;
import self.research.ontology.owlEditor.service.OntologyMutationService.MutationOp;
import self.research.ontology.owlEditor.service.collaboration.CollaborativeEditService;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeSet;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class LabelRenamesTest {

    private static final String C = "http://ex/C";
    private static final String MAIN = "urn:main";
    private static final String DRAFT = "urn:draft";
    private static final String PREFIXES = "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n"
            + "PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>\n";

    private final Repository store = new SailRepository(new MemoryStore());
    private final SparqlDatasetService datasets = mock(SparqlDatasetService.class);
    private final SparqlDatasetService injector = mock(SparqlDatasetService.class, Mockito.CALLS_REAL_METHODS);
    private final OntologyMutationService mutations = mock(OntologyMutationService.class, Mockito.CALLS_REAL_METHODS);
    private final ProjectOntologyCache memory = new ProjectOntologyCache(true);
    private final DesktopOwlApiMutationService desktop = mock(DesktopOwlApiMutationService.class);
    private final LabelRenames onWeb = new LabelRenames(datasets, Optional.of(memory), Optional.empty());
    private final LabelRenames onDesktop = new LabelRenames(datasets, Optional.of(memory), Optional.of(desktop));

    @BeforeEach
    void open() {
        store.init();
        when(datasets.graphTarget("p")).thenReturn(new SparqlDatasetService.ProjectGraphTarget(store, MAIN));
        when(datasets.getDraftGraphUri("p", "u")).thenReturn(DRAFT);
        when(desktop.isAuthoritative("p")).thenReturn(true);
    }

    @AfterEach
    void close() {
        store.shutDown();
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', nullValues = "-", value = {
            "Heart@en, Coeur@fr            | Coeur  | Coeur entier | Coeur entier@fr, Heart@en",
            "Heart@en, Coeur@fr            | Heart  | Heart muscle | Coeur@fr, Heart muscle@en",
            "Heart@en, Coeur@fr            | Coeur  | Coeur        | Coeur@fr, Heart@en",
            "Herz@de                       | Herz   | Herzmuskel   | Herzmuskel@de",
            "Heart@en                      | Heart  | Heart muscle | Heart muscle@en",
            "Tumor@en, Tumour@en-gb        | Tumour | Neoplasm     | Neoplasm@en-gb, Tumor@en",
            "Heart, Cardiac organ          | Heart  | Heart muscle | Cardiac organ, Heart muscle",
            "-                             | C      | Heart        | Heart",
            "Radius@de, Radius@en          | Radius | Radius bone  | Radius bone@en, Radius@de",
            "Radius@de, Radius@en, Radius  | Radius | Radius bone  | Radius bone, Radius@de, Radius@en",
            "Heart@en, Coeur@fr            | -      | Heart muscle | Coeur@fr, Heart muscle@en",
            "Herz@de, Coeur@fr             | -      | Herzmuskel   | Coeur@fr, Herzmuskel@de"})
    void webDraftDesktopAndTheCopyInMemoryAllEndWithTheSameNames(String before, String old, String name, String after) throws Exception {
        List<String> names = before == null ? List.of() : List.of(before.split(", "));
        List<String> wanted = sorted(List.of(after.split(", ")));
        for (String graph : List.of(MAIN, DRAFT)) {
            boolean draft = graph.equals(DRAFT);
            save(graph, names);
            remember(names);
            List<MutationOp> exact = onWeb.resolve("p", draft, "u", List.of(rename(old, name)));
            write(graph, exact);
            assertEquals(wanted, saved(graph), graph);
            assertTrue(new OwlApiMutationPatcher(memory).tryPatch("p", exact));
            assertEquals(wanted, remembered(), "copy in memory");
        }
        remember(names);
        assertTrue(new OwlApiMutationPatcher(memory).tryPatch("p", onDesktop.resolve("p", false, "u", List.of(rename(old, name)))));
        assertEquals(wanted, remembered(), "Desktop");
    }

    @Test
    void aNameSomebodyElseChangedIsNotOverwritten() throws Exception {
        save(MAIN, List.of("Heart@en", "Coeur@fr"));
        remember(List.of("Heart@en", "Coeur@fr"));
        List<MutationOp> late = List.of(rename("Hart", "Heart muscle"));
        for (LabelRenames renames : List.of(onWeb, onDesktop)) {
            AxiomNotFoundException refused = assertThrows(AxiomNotFoundException.class, () -> renames.resolve("p", false, "u", late));
            assertTrue(refused.getMessage().contains("Hart") && refused.getMessage().contains("nothing was saved"));
        }
    }

    @Test
    void renamesInOneRequestFollowEachOther() throws Exception {
        save(MAIN, List.of("A@en", "B@fr"));
        remember(List.of("A@en", "B@fr"));
        List<MutationOp> exact = onWeb.resolve("p", false, "u", List.of(rename("A", "A2"), rename("A2", "A3")));
        write(MAIN, exact);
        assertEquals(List.of("A3@en", "B@fr"), saved(MAIN));
        assertTrue(new OwlApiMutationPatcher(memory).tryPatch("p", exact));
        assertEquals(List.of("A3@en", "B@fr"), remembered());
    }

    @Test
    void otherEditsPassThroughWithoutReadingAnything() {
        List<MutationOp> ops = List.of(MutationOp.forTypeAssertion("deleteClass", C, "C"));
        assertEquals(ops, onWeb.resolve("p", false, "u", ops));
        Mockito.verifyNoInteractions(datasets);
    }

    @Test
    void anEmptyNewNameIsRefused() {
        assertTrue(MutationIriGuard.firstProblem(List.of(rename("Heart", " "))).isPresent());
        assertTrue(MutationIriGuard.firstProblem(List.of(rename("Heart", "Heart muscle"))).isEmpty());
    }

    @Test
    void whenTwoPeopleRenameAtTheSameTimeOneIsSavedAndTheOtherIsTold() throws Exception {
        for (boolean draft : new boolean[]{false, true}) {
            String graph = draft ? DRAFT : MAIN;
            for (int round = 0; round < 25; round++) {
                save(graph, List.of("Heart@en", "Coeur@fr"));
                OntologyCrudController controller = controller();
                CyclicBarrier start = new CyclicBarrier(2);
                List<Integer> answers = new ArrayList<>();
                try (ExecutorService people = Executors.newFixedThreadPool(2)) {
                    List<Future<ResponseEntity<?>>> waiting = new ArrayList<>();
                    for (String name : List.of("One", "Two")) {
                        Callable<ResponseEntity<?>> save = () -> {
                            start.await();
                            return controller.mutate("p", new OntologyCrudController.MutationRequest(
                                    List.of(rename("Heart", name)), "u", "User", "s"), draft, null);
                        };
                        waiting.add(people.submit(save));
                    }
                    for (Future<ResponseEntity<?>> answer : waiting) {
                        ResponseEntity<?> response = answer.get();
                        answers.add(response.getStatusCode().value());
                        if (response.getStatusCode().value() == 409) {
                            assertTrue(((Map<?, ?>) response.getBody()).get("message").toString().contains("nothing was saved"));
                        }
                    }
                }
                assertEquals(List.of(200, 409), answers.stream().sorted().toList());
                assertEquals(2, saved(graph).size());
                assertTrue(saved(graph).contains("Coeur@fr"));
            }
        }
    }

    private OntologyCrudController controller() {
        OntologyMutationService writes = mock(OntologyMutationService.class);
        Mockito.doAnswer(call -> write(MAIN, call.getArgument(1))).when(writes).apply(anyString(), any());
        Mockito.doAnswer(call -> write(DRAFT, call.getArgument(2))).when(writes).applyDraft(anyString(), any(), any());
        ExactChangeRecorder recorder = mock(ExactChangeRecorder.class);
        when(recorder.recordGrouped(anyString(), anyBoolean(), any(), any(), any(), any())).thenAnswer(call -> {
            call.<Runnable>getArgument(5).run();
            return "change";
        });
        OntologyCrudController controller = new OntologyCrudController(writes, mock(DraftTrackingService.class),
                mock(CollaborativeEditService.class), mock(ProjectMetadataService.class), new ProjectWriteLockRegistry(), recorder);
        ReflectionTestUtils.setField(controller, "labelRenames", onWeb);
        return controller;
    }

    private static MutationOp rename(String old, String name) {
        return new MutationOp("updateClassLabel", C, name, null, null, null, null, null, null, null, null, old, null, null, null);
    }

    private Object write(String graph, List<MutationOp> ops) {
        for (MutationOp op : ops) {
            String update = ReflectionTestUtils.invokeMethod(mutations, "toUpdate", "p", op);
            String scoped = ReflectionTestUtils.invokeMethod(injector, "injectGraphContext", PREFIXES + update, graph);
            try (RepositoryConnection connection = store.getConnection()) {
                connection.prepareUpdate(scoped).execute();
            }
        }
        return null;
    }

    private void save(String graph, List<String> names) {
        SimpleValueFactory values = SimpleValueFactory.getInstance();
        try (RepositoryConnection connection = store.getConnection()) {
            connection.clear(values.createIRI(graph));
            for (String name : names) {
                String[] parts = name.split("@");
                connection.add(values.createIRI(C), RDFS.LABEL, parts.length == 1 ? values.createLiteral(parts[0])
                        : values.createLiteral(parts[0], parts[1]), values.createIRI(graph));
            }
        }
    }

    private List<String> saved(String graph) {
        try (RepositoryConnection connection = store.getConnection()) {
            List<String> found = new ArrayList<>();
            connection.getStatements(null, RDFS.LABEL, null, SimpleValueFactory.getInstance().createIRI(graph)).forEach(row -> {
                var literal = (org.eclipse.rdf4j.model.Literal) row.getObject();
                found.add(literal.getLabel() + literal.getLanguage().map(tag -> "@" + tag).orElse(""));
            });
            return sorted(found);
        }
    }

    private void remember(List<String> names) throws Exception {
        OWLOntologyManager manager = OWLManager.createConcurrentOWLOntologyManager();
        OWLOntology ontology = manager.createOntology(IRI.create("http://ex/onto"));
        var factory = manager.getOWLDataFactory();
        manager.addAxiom(ontology, factory.getOWLDeclarationAxiom(factory.getOWLClass(IRI.create(C))));
        for (String name : names) {
            String[] parts = name.split("@");
            manager.addAxiom(ontology, factory.getOWLAnnotationAssertionAxiom(factory.getRDFSLabel(), IRI.create(C),
                    factory.getOWLLiteral(parts[0], parts.length == 1 ? "" : parts[1])));
        }
        memory.put("p", ontology, null, manager, true);
    }

    private List<String> remembered() {
        return sorted(memory.get("p").orElseThrow().ontology().annotationAssertionAxioms(IRI.create(C))
                .map(axiom -> axiom.getValue().asLiteral().orElseThrow())
                .map(name -> name.getLiteral() + (name.hasLang() ? "@" + name.getLang() : "")).toList());
    }

    private static List<String> sorted(List<String> names) {
        return new ArrayList<>(new TreeSet<>(names));
    }
}
