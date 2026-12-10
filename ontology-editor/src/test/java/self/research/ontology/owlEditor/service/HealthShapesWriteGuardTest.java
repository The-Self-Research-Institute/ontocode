package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.impl.IteratingTupleQueryResult;
import org.eclipse.rdf4j.query.impl.MapBindingSet;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.AddOntologyAnnotation;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.cache.ProjectOntologyCache;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class HealthShapesWriteGuardTest {

    private static final String P = "p1";
    private static final String SHAPES = HealthShapesWriteGuard.PROPERTY;
    private static final String TITLE = "http://purl.org/dc/terms/title";
    private static final String VALID = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n"
            + "@prefix ex: <urn:fixture:> .\n"
            + "ex:S a sh:NodeShape ; sh:targetClass ex:Person ; sh:property [ sh:path ex:name ; sh:minCount 1 ] .";

    private final SparqlDatasetService datasets = mock(SparqlDatasetService.class);
    private final List<String> stored = new CopyOnWriteArrayList<>();
    private final HealthShapesWriteGuard guard = new HealthShapesWriteGuard(new ProjectWriteLockRegistry(), datasets);

    HealthShapesWriteGuardTest() {
        when(datasets.execSelect(eq(P), anyString())).thenAnswer(inv -> rows(List.copyOf(stored)));
    }

    @AfterEach
    void tearDown() {
        SparqlQueryContext.clear();
    }

    private static IteratingTupleQueryResult rows(List<String> values) {
        List<BindingSet> sets = new ArrayList<>();
        for (String value : values) {
            MapBindingSet set = new MapBindingSet();
            set.addBinding("shape", SimpleValueFactory.getInstance().createLiteral(value));
            sets.add(set);
        }
        return new IteratingTupleQueryResult(List.of("shape"), sets);
    }

    private String save(HealthShapesWriteGuard.Write write, String text) {
        return HealthShapesWriteGuard.guard(guard, write, () -> {
            stored.removeIf(v -> v.equals(write.oldValue()));
            stored.add(text);
            return "saved";
        });
    }

    private static HealthShapesWriteGuard.Write add() {
        return HealthShapesWriteGuard.Write.add(P, false, null, SHAPES, VALID);
    }

    private static HealthShapesWriteGuard.Write replace(String oldValue) {
        return HealthShapesWriteGuard.Write.replace(P, false, null, SHAPES, SHAPES, oldValue, VALID);
    }

    @Test
    void webContextWithoutDesktopBeanUsesStoredShapeRules() {
        try (var context = new org.springframework.context.annotation.AnnotationConfigApplicationContext()) {
            context.registerBean(ProjectWriteLockRegistry.class);
            context.registerBean(SparqlDatasetService.class, () -> datasets);
            context.registerBean(HealthShapesWriteGuard.class);
            context.refresh();
            stored.add("saved");
            assertEquals(List.of("saved"), context.getBean(HealthShapesWriteGuard.class).current(add()));
        }
    }

    @Test
    void otherAnnotationsAreWrittenWithoutAnyCheck() {
        assertEquals("ok", HealthShapesWriteGuard.guard(guard, HealthShapesWriteGuard.Write.add(P, false, null, TITLE, "x"),
                () -> "ok"));
        assertEquals("ok", HealthShapesWriteGuard.guard(guard,
                HealthShapesWriteGuard.Write.replace(P, false, null, TITLE, null, "gone", "x"), () -> "ok"));
        assertEquals("ok", HealthShapesWriteGuard.guard(null, add(), () -> "ok"));
        verify(datasets, never()).execSelect(anyString(), anyString());
    }

    @Test
    void addingIsAllowedOnlyWhileNoRuleTextExists() {
        assertEquals("saved", save(add(), "v1"));
        assertThrows(HealthShapesWriteGuard.ShapesChanged.class, () -> save(add(), "second"));
        assertEquals(List.of("v1"), stored);
    }

    @Test
    void replacingNeedsExactlyTheTextTheEditorStartedFrom() {
        stored.add("v1");
        assertThrows(HealthShapesWriteGuard.ShapesChanged.class, () -> save(replace("gone"), "v2"));
        assertEquals("saved", save(replace("v1"), "v2"));
        assertEquals(List.of("v2"), stored);

        stored.add("extra");
        assertThrows(HealthShapesWriteGuard.ShapesChanged.class, () -> save(replace("v2"), "v3"));
        stored.clear();
        assertThrows(HealthShapesWriteGuard.ShapesChanged.class, () -> save(replace("v2"), "v3"));
        assertTrue(stored.isEmpty());
    }

    @Test
    void movingAnotherAnnotationIntoTheShapeRulesCountsAsAnAdd() {
        HealthShapesWriteGuard.Write move = HealthShapesWriteGuard.Write.replace(P, false, null, SHAPES, TITLE, "title", VALID);
        assertEquals("saved", HealthShapesWriteGuard.guard(guard, move, () -> "saved"));
        stored.add("v1");
        assertThrows(HealthShapesWriteGuard.ShapesChanged.class, () -> HealthShapesWriteGuard.guard(guard, move, () -> "saved"));

        HealthShapesWriteGuard.Write out = HealthShapesWriteGuard.Write.replace(P, false, null, TITLE, SHAPES, "v1", "x");
        assertEquals("saved", HealthShapesWriteGuard.guard(guard, out, () -> "saved"));
        HealthShapesWriteGuard.Write blank = HealthShapesWriteGuard.Write.replace(P, false, null, SHAPES, " ", "v1", VALID);
        assertEquals(SHAPES, blank.replacedProperty());
    }

    @Test
    void aDraftSaveReadsTheCallersDraftAndPutsTheRequestContextBack() {
        SparqlQueryContext.setUserId("token-user");
        AtomicReference<String> seenUser = new AtomicReference<>();
        AtomicReference<Boolean> seenDraft = new AtomicReference<>();
        when(datasets.execSelect(eq(P), anyString())).thenAnswer(inv -> {
            seenUser.set(SparqlQueryContext.getUserId());
            seenDraft.set(SparqlQueryContext.wantsDraft());
            return rows(List.of());
        });

        HealthShapesWriteGuard.guard(guard, HealthShapesWriteGuard.Write.add(P, true, "u1", SHAPES, VALID), () -> "saved");

        assertEquals("u1", seenUser.get());
        assertTrue(seenDraft.get());
        assertEquals("token-user", SparqlQueryContext.getUserId());
        assertFalse(SparqlQueryContext.wantsDraft());
    }

    @Test
    void aFailedReadIsNeverTakenAsNoRules() {
        when(datasets.execSelect(eq(P), anyString())).thenThrow(new IllegalStateException("store down"));
        List<String> written = new ArrayList<>();

        assertThrows(IllegalStateException.class,
                () -> HealthShapesWriteGuard.guard(guard, add(), () -> written.add("x")));

        assertTrue(written.isEmpty());
        assertNull(SparqlQueryContext.getUserId());
    }

    @Test
    void desktopSavesCheckTheWorkingCopyTheWriteGoesTo() throws Exception {
        OWLOntologyManager manager = OWLManager.createOWLOntologyManager();
        OWLOntology ontology = manager.createOntology(IRI.create("http://ex.org/onto"));
        OWLDataFactory df = manager.getOWLDataFactory();
        manager.applyChange(new AddOntologyAnnotation(ontology,
                df.getOWLAnnotation(df.getOWLAnnotationProperty(IRI.create(SHAPES)), df.getOWLLiteral("desktop rules"))));
        manager.applyChange(new AddOntologyAnnotation(ontology,
                df.getOWLAnnotation(df.getOWLAnnotationProperty(IRI.create(TITLE)), df.getOWLLiteral("Title"))));
        DesktopOwlApiMutationService desktop = mock(DesktopOwlApiMutationService.class);
        when(desktop.isAuthoritative(P)).thenReturn(true);
        ProjectOntologyCache cache = mock(ProjectOntologyCache.class);
        when(cache.get(P)).thenReturn(Optional.of(new ProjectOntologyCache.CachedOntology(ontology, null, manager, true)));
        ReflectionTestUtils.setField(guard, "desktopProvider", new org.springframework.beans.factory.support.StaticListableBeanFactory(
                java.util.Map.of("desktop", desktop)).getBeanProvider(DesktopOwlApiMutationService.class));
        ReflectionTestUtils.setField(guard, "ontologyCache", cache);

        assertEquals(List.of("desktop rules"), guard.current(add()));
        assertEquals("saved", HealthShapesWriteGuard.guard(guard, replace("desktop rules"), () -> "saved"));
        assertThrows(HealthShapesWriteGuard.ShapesChanged.class, () -> save(add(), "second"));
        verify(datasets, never()).execSelect(anyString(), anyString());

        when(cache.get(P)).thenReturn(Optional.empty());
        assertThrows(HealthShapesWriteGuard.ShapesChanged.class, () -> guard.current(add()));
        ReflectionTestUtils.setField(guard, "ontologyCache", null);
        assertThrows(HealthShapesWriteGuard.ShapesChanged.class, () -> guard.current(add()));

        assertEquals(List.of(), guard.current(HealthShapesWriteGuard.Write.add(P, true, "u1", SHAPES, VALID)));
    }

    @Test
    void twoSavesFromTheSameStartingTextLetExactlyOneThrough() throws Exception {
        CountDownLatch firstInside = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<String> first = pool.submit(() -> HealthShapesWriteGuard.guard(guard, add(), () -> {
                firstInside.countDown();
                sleep(300);
                stored.add("from first");
                return "first";
            }));
            assertTrue(firstInside.await(5, TimeUnit.SECONDS));
            Future<String> second = pool.submit(() -> save(add(), "from second"));

            assertEquals("first", first.get(5, TimeUnit.SECONDS));
            Exception refused = assertThrows(Exception.class, () -> second.get(5, TimeUnit.SECONDS));
            assertSame(HealthShapesWriteGuard.ShapesChanged.class, refused.getCause().getClass());
            assertEquals(List.of("from first"), stored);
        } finally {
            pool.shutdownNow();
        }
    }

    private static void sleep(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    @Test
    void aRefusalAnswersConflictWithAReloadMessage() {
        ResponseEntity<Map<String, Object>> response = new HealthShapesWriteGuard.ShapesChanged().response();
        assertEquals(409, response.getStatusCode().value());
        assertEquals(false, response.getBody().get("success"));
        assertEquals("SHAPES_CHANGED", response.getBody().get("error"));
    }

    @Test
    void invalidRuleTextIsRefusedBeforeTheLockOrAnyWriteHappens() {
        String unclosed = "@prefix sh: <http://www.w3.org/ns/shacl#> .\nsh:S a sh:NodeShape ; sh:property [ sh:path sh:x ;";
        HealthShapesWriteGuard.ShapesInvalid added = assertThrows(HealthShapesWriteGuard.ShapesInvalid.class,
                () -> HealthShapesWriteGuard.Write.add(P, false, null, SHAPES, unclosed));
        HealthShapesWriteGuard.ShapesInvalid replaced = assertThrows(HealthShapesWriteGuard.ShapesInvalid.class,
                () -> HealthShapesWriteGuard.Write.replace(P, false, null, SHAPES, SHAPES, "v1", unclosed));
        HealthShapesWriteGuard.ShapesInvalid moved = assertThrows(HealthShapesWriteGuard.ShapesInvalid.class,
                () -> HealthShapesWriteGuard.Write.replace(P, false, null, SHAPES, TITLE, "title", unclosed));
        for (HealthShapesWriteGuard.ShapesInvalid refused : List.of(added, replaced, moved)) {
            ResponseEntity<Map<String, Object>> response = refused.response();
            assertEquals(422, response.getStatusCode().value());
            assertEquals(false, response.getBody().get("success"));
            assertEquals("SHAPES_INVALID", response.getBody().get("error"));
            assertEquals("SHAPES_INVALID", response.getBody().get("reason"));
            assertTrue(response.getBody().get("message").toString().contains("not valid Turtle"));
        }
        verify(datasets, never()).execSelect(anyString(), anyString());
        assertTrue(stored.isEmpty());
    }

    @Test
    void refusedTextNeverReachesTheStoredRulesEvenWhenAnEditorRetries() {
        stored.add("v1");
        for (String bad : new String[]{"", "   ", "not turtle at all", "{ \"@id\": \"urn:x\" }"}) {
            assertThrows(HealthShapesWriteGuard.ShapesInvalid.class,
                    () -> HealthShapesWriteGuard.Write.replace(P, false, null, SHAPES, SHAPES, "v1", bad));
        }
        assertEquals(List.of("v1"), stored);
    }

    @Test
    void validTextStillSavesThroughTheSameGuardWithTheSameConflictRules() {
        assertEquals("saved", save(add(), "v1"));
        assertThrows(HealthShapesWriteGuard.ShapesChanged.class, () -> save(add(), "second"));
        assertEquals("saved", save(replace("v1"), "v2"));
        assertEquals(List.of("v2"), stored);
    }

    @Test
    void invalidAndChangedAreTheSameFamilySoOneCatchHandlesBoth() {
        assertTrue(HealthShapesWriteGuard.ShapesRejected.class.isAssignableFrom(HealthShapesWriteGuard.ShapesInvalid.class));
        assertTrue(HealthShapesWriteGuard.ShapesRejected.class.isAssignableFrom(HealthShapesWriteGuard.ShapesChanged.class));
        assertEquals(409, new HealthShapesWriteGuard.ShapesChanged().response().getStatusCode().value());
    }
}
