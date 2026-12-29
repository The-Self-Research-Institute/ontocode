package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.impl.IteratingTupleQueryResult;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.document.EntityUsageDocument;
import self.research.ontology.owlEditor.repository.EntityUsageRepository;

import java.io.StringReader;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class EntityUsageIndexServiceTest {
    @Test
    void aRelationInsideAGroupIsFoundWhereverItStandsInTheList() throws Exception {
        var store = new SailRepository(new MemoryStore());
        try (var conn = store.getConnection()) {
            conn.add(new StringReader("""
                    @prefix : <https://example.org/> .
                    @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
                    @prefix owl: <http://www.w3.org/2002/07/owl#> .
                    :First rdfs:subClassOf [ owl:intersectionOf ( [ owl:onProperty :p ; owl:someValuesFrom :A ] :B ) ] .
                    :Last owl:equivalentClass [ owl:unionOf ( :B :C [ owl:onProperty :p ; owl:allValuesFrom :A ] ) ] .
                    :Alone rdfs:subClassOf [ owl:onProperty :p ; owl:onClass :A ] .
                    :Other rdfs:subClassOf [ owl:intersectionOf ( :A [ owl:onProperty :p ; owl:someValuesFrom :B ] ) ] .
                    :Nobody owl:oneOf ( [ owl:onProperty :p ; owl:someValuesFrom :A ] ) .
                    :Both owl:intersectionOf ( :B :A ) .
                    """), "", RDFFormat.TURTLE);
            var datasets = mock(SparqlDatasetService.class);
            when(datasets.execSelect(eq("p"), anyString())).thenAnswer(call -> {
                try (var rows = conn.prepareTupleQuery(call.getArgument(1, String.class)).evaluate()) {
                    return new IteratingTupleQueryResult(rows.getBindingNames(), QueryResults.asList(rows));
                }
            });
            List<EntityUsageDocument> saved = new java.util.ArrayList<>();
            var repo = mock(EntityUsageRepository.class);
            doAnswer(call -> saved.addAll(call.getArgument(0))).when(repo).saveAll(anyList());
            new EntityUsageIndexService(repo, datasets, mock(MainGraphRevisionService.class)).scheduleBuild("p");

            Set<String> expected = Set.of("First SubClassOf p some <this>", "Last SubClassOf p all <this>",
                    "Alone SubClassOf p qualified <this>", "Both Member of intersection");
            var live = new OntologyQueryService(datasets, mock(TopLevelClassCacheService.class)).classUsage("p", "https://example.org/A");
            var indexed = saved.stream().filter(doc -> doc.getEntityIri().equals("https://example.org/A")).findFirst().orElseThrow().getUsages();
            for (var found : List.of(live, indexed)) {
                assertEquals(expected, found.stream().map(row -> row.get("subjectLabel") + " " + row.get("context")).collect(Collectors.toSet()));
                assertEquals(4, found.size());
            }
        } finally {
            store.shutDown();
        }
    }

    @Test
    void anOntologyWithTooManyAnnotationsIsLeftBeforeTheOtherSearches() {
        var datasets = mock(SparqlDatasetService.class);
        var row = new org.eclipse.rdf4j.query.impl.MapBindingSet();
        var values = org.eclipse.rdf4j.model.impl.SimpleValueFactory.getInstance();
        row.setBinding("entity", values.createIRI("https://example.org/A"));
        row.setBinding("prop", values.createIRI("https://example.org/note"));
        row.setBinding("value", values.createLiteral("text"));
        when(datasets.execSelect(eq("p"), anyString())).thenReturn(
                new IteratingTupleQueryResult(List.of("entity", "prop", "value"), java.util.Collections.nCopies(100_001, row)));
        var repo = mock(EntityUsageRepository.class);

        new EntityUsageIndexService(repo, datasets, mock(MainGraphRevisionService.class)).scheduleBuild("p");

        verify(datasets, times(1)).execSelect(eq("p"), anyString());
        verifyNoInteractions(repo);
    }

    @Test
    void indexedCategoriesMatchLiveResultsAndOldRevisionsMiss() throws Exception {
        String entity = "https://example.org/A";
        var store = new SailRepository(new MemoryStore());
        try (var conn = store.getConnection()) {
            conn.add(new StringReader("""
                    @prefix : <https://example.org/> .
                    @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
                    @prefix owl: <http://www.w3.org/2002/07/owl#> .
                    :A a owl:Class ; rdfs:label "Alpha" .
                    :B rdfs:subClassOf :A .
                    :U owl:unionOf (:B :A) .
                    :I owl:intersectionOf (:A :B) .
                    """), "", RDFFormat.TURTLE);
            var datasets = mock(SparqlDatasetService.class);
            when(datasets.execSelect(eq("p"), anyString())).thenAnswer(call -> {
                try (var rows = conn.prepareTupleQuery(call.getArgument(1, String.class)).evaluate()) {
                    return new IteratingTupleQueryResult(rows.getBindingNames(), QueryResults.asList(rows));
                }
            });
            Map<String, EntityUsageDocument> saved = new HashMap<>();
            var repo = mock(EntityUsageRepository.class);
            doAnswer(call -> {
                List<EntityUsageDocument> docs = call.getArgument(0);
                docs.forEach(doc -> saved.put(doc.getEntityIri(), doc));
                return null;
            }).when(repo).saveAll(anyList());
            when(repo.findByProjectIdAndEntityIri("p", entity)).thenAnswer(call -> Optional.ofNullable(saved.get(entity)));
            var revisions = mock(MainGraphRevisionService.class);
            when(revisions.getRevision("p")).thenReturn(7L);
            var index = new EntityUsageIndexService(repo, datasets, revisions);
            index.scheduleBuild("p");
            var live = new OntologyQueryService(datasets, mock(TopLevelClassCacheService.class)).classUsage("p", entity);
            var cached = index.getUsage("p", entity).orElseThrow();
            assertEquals(Set.of("subclass", "union", "intersection", "annotation_on_class"),
                    cached.stream().map(row -> row.get("type")).collect(Collectors.toSet()));
            assertEquals(new HashSet<>(live), new HashSet<>(cached));
            assertEquals(live.size(), cached.size());
            when(revisions.getRevision("p")).thenReturn(8L);
            assertTrue(index.getUsage("p", entity).isEmpty());
        } finally {
            store.shutDown();
        }
    }
}
