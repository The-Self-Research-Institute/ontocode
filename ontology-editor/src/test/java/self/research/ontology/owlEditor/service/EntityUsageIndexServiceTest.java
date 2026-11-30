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
