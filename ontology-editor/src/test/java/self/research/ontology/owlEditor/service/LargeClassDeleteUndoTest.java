package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.model.util.Models;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.model.HistoryChange;
import self.research.ontology.owlEditor.repository.HistoryChangeRepository;
import self.research.ontology.owlEditor.service.OntologyMutationService.MutationOp;
import self.research.ontology.owlEditor.service.delta.DeltaSparql;
import self.research.ontology.owlEditor.service.delta.ExactDelta;

import java.io.StringReader;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class LargeClassDeleteUndoTest {

    private static final String G = "urn:test:graph";
    private static final String X = "http://ex/X";
    private static final String HEADER = """
            @prefix : <http://ex/> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            """;
    private static final String AROUND_X = """
            :X a owl:Class ; rdfs:label "X"@en, "eks"@de ; rdfs:subClassOf :P ,
                [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :A ] .
            :P a owl:Class . :A a owl:Class . :B a owl:Class . :p a owl:ObjectProperty .
            :C a owl:Class ; rdfs:subClassOf :X .
            [] a owl:Axiom ; owl:annotatedSource :C ; owl:annotatedProperty rdfs:subClassOf ;
                owl:annotatedTarget :X ; rdfs:comment "why" .
            :O a owl:Class ; rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :X ] ,
                [ a owl:Restriction ; owl:onProperty :p ; owl:allValuesFrom :B ] .
            :E a owl:Class ; owl:equivalentClass [ a owl:Class ; owl:intersectionOf
                ( :A [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :X ] ) ] .
            [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :B ] rdfs:subClassOf :X .
            [] a owl:AllDisjointClasses ; owl:members ( :A :B :P :X ) .
            :D a owl:Class ; owl:disjointUnionOf ( :X :A ) .
            """;

    private Repository repo;
    private ExactChangeRecorder recorder;
    private HistoryChange entry;
    private int[] limits;

    @BeforeEach
    void setUp() throws Exception {
        limits = Limit.resolve(Limit.Profile.STANDARD, Map.of());
        Limit.install(Limit.resolve(Limit.Profile.STANDARD, Map.of(Limit.WHOLE_GRAPH_MAX_TRIPLES, 1_000)));
        repo = new SailRepository(new MemoryStore());
        repo.init();
        StringBuilder filler = new StringBuilder(HEADER).append(AROUND_X);
        for (int i = 0; i < 1_200; i++) {
            filler.append(":Filler").append(i).append(" a owl:Class .\n");
        }
        try (RepositoryConnection c = repo.getConnection()) {
            c.add(new StringReader(filler.toString()), "", RDFFormat.TURTLE, c.getValueFactory().createIRI(G));
        }
        SparqlDatasetService datasets = mock(SparqlDatasetService.class);
        when(datasets.graphTarget("p")).thenReturn(new SparqlDatasetService.ProjectGraphTarget(repo, G));
        HistoryChangeRepository history = mock(HistoryChangeRepository.class);
        entry = new HistoryChange();
        entry.setId("h1");
        entry.setEntityIRI(X);
        entry.setChangeSetId("cs-1");
        when(history.findByProjectIdAndChangeSetIdOrderByTimestampDesc("p", "cs-1"))
                .thenReturn(new ArrayList<>(List.of(entry)));
        recorder = new ExactChangeRecorder(datasets, history, mock(OntologyHistoryService.class));
    }

    @AfterEach
    void tearDown() {
        Limit.install(limits);
        repo.shutDown();
    }

    private static MutationOp delete(String iri) {
        return new MutationOp("deleteClass", iri, null, null, null, null, null, null, null, null, null, null, null,
                null, null);
    }

    private String deleteText() {
        OntologyMutationService service = new OntologyMutationService(mock(SparqlDatasetService.class),
                mock(OntologyIndexService.class), mock(ProjectMetadataService.class),
                mock(GraphGeneratingService.class), mock(TopLevelClassCacheService.class), mock(StorageManager.class),
                Runnable::run);
        String body = ReflectionTestUtils.invokeMethod(service, "opUpdate", "p", delete(X));
        return ReflectionTestUtils.getField(OntologyMutationService.class, "PREFIXES") + "\n" + body;
    }

    private void run(String sparql) {
        String scoped = SparqlUpdateScoper.scope(sparql, G, List.of(), null, SparqlUpdateLimits.defaults());
        try (RepositoryConnection c = repo.getConnection()) {
            c.prepareUpdate(scoped).execute();
        }
    }

    private Model graph() {
        try (RepositoryConnection c = repo.getConnection()) {
            Model model = new LinkedHashModel();
            c.getStatements(null, null, null, false, c.getValueFactory().createIRI(G))
                    .forEach(st -> model.add(st.getSubject(), st.getPredicate(), st.getObject()));
            return model;
        }
    }

    private void deleteRecorded(String text, Runnable also) {
        recorder.recordAround("p", false, "u", List.of(delete(X)), () -> {
            ExactChangeRecorder.noteExecuted(text);
            run(text);
            also.run();
        }, () -> "cs-1");
    }

    @Test
    void aClassDeletedFromALargeOntologyComesBackExactly() {
        Model before = graph();
        deleteRecorded(deleteText(), () -> {
        });
        Model deleted = graph();
        assertFalse(Models.isomorphic(before, deleted));
        assertNotNull(entry.getExactDeleted());

        run(DeltaSparql.reverse(ExactDelta.of(entry.getExactDeleted(), entry.getExactInserted())));

        assertTrue(Models.isomorphic(before, graph()), () -> "after undo: " + graph().size() + " of " + before.size());
    }

    @Test
    @Timeout(value = 60, threadMode = Timeout.ThreadMode.SEPARATE_THREAD)
    void aClassUsedInManyDefinitionsIsCheckedQuicklyAndOnlyItsOwnLeftoversAreRemoved() throws Exception {
        StringBuilder many = new StringBuilder(HEADER)
                .append("[] a owl:Restriction ; owl:onProperty :p .\n");
        for (int i = 0; i < 80; i++) {
            many.append("[] a owl:Restriction ; owl:onProperty :p ; rdfs:comment \"keep ").append(i).append("\" .\n");
        }
        for (int i = 0; i < 60; i++) {
            many.append(":Defined").append(i).append(" a owl:Class ; owl:equivalentClass [ a owl:Class ; ")
                    .append("owl:intersectionOf ( :A [ a owl:Restriction ; owl:onProperty :p ; ")
                    .append("owl:someValuesFrom :X ] ) ] .\n");
        }
        try (RepositoryConnection c = repo.getConnection()) {
            c.add(new StringReader(many.toString()), "", RDFFormat.TURTLE, c.getValueFactory().createIRI(G));
        }
        Model before = graph();
        deleteRecorded(deleteText(), () -> {
        });
        ExactDelta delta = ExactDelta.of(entry.getExactDeleted(), entry.getExactInserted());

        for (String query : DeltaSparql.holds(delta, true, G)) {
            try (RepositoryConnection c = repo.getConnection()) {
                assertTrue(c.prepareBooleanQuery(query).evaluate(), query);
            }
        }
        run(DeltaSparql.reverse(delta));

        assertTrue(Models.isomorphic(before, graph()), () -> "after undo: " + graph().size() + " of " + before.size());
    }

    @Test
    void nothingIsRecordedWhenMoreWasRemovedThanTheCopyShows() {
        deleteRecorded(deleteText(), () -> run("DELETE DATA { <http://ex/Filler7> a <http://www.w3.org/2002/07/owl#Class> }"));

        assertNull(entry.getExactDeleted());
        assertNull(entry.getExactInserted());
    }
}
