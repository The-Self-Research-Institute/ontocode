package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.ValueFactory;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.query.impl.IteratingTupleQueryResult;
import org.eclipse.rdf4j.query.impl.MapBindingSet;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import self.research.ontology.owlEditor.document.ClassDetailDocument;
import self.research.ontology.owlEditor.repository.ClassDetailRepository;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ClassDetailCacheAnnotationLiteralsTest {

    private static final String PAPER = "http://example.org/research#Paper";

    private ClassDetailCacheService serviceReturning(Map<String, Object> details) {
        ClassDetailRepository repo = mock(ClassDetailRepository.class);
        when(repo.findByProjectIdAndClassIri("p", PAPER))
                .thenReturn(Optional.of(new ClassDetailDocument("p", PAPER, details, false)));
        return new ClassDetailCacheService(repo, mock(SparqlDatasetService.class));
    }

    @Test
    void theFastAnnotationsAnswerKeepsTheLanguageOfEachValue() {
        List<Map<String, String>> literals = List.of(Map.of("property", "http://www.w3.org/2000/01/rdf-schema#label",
                "value", "Paper", "language", "en"));
        ClassDetailCacheService service = serviceReturning(Map.of("id", PAPER, "label", "Paper",
                "annotations", Map.of("http://www.w3.org/2000/01/rdf-schema#label", List.of("Paper")),
                "annotationLiterals", List.of(literals.get(0), literals.get(0))));

        Map<String, Object> answer = service.getAnnotations("p", PAPER).orElseThrow();

        assertEquals(literals, answer.get("annotationLiterals"));
        assertEquals("Paper", answer.get("label"));
    }

    @Test
    void storedDetailsWithoutLanguagesStillAnswerWithoutThem() {
        ClassDetailCacheService service = serviceReturning(Map.of("id", PAPER, "label", "Paper", "annotations", Map.of()));

        Map<String, Object> answer = service.getAnnotations("p", PAPER).orElseThrow();

        assertFalse(answer.containsKey("annotationLiterals"));
    }

    @Test
    void thePrewarmedRowsKeepTheLanguageOfEachValue() {
        ValueFactory vf = SimpleValueFactory.getInstance();
        MapBindingSet row = new MapBindingSet();
        row.addBinding("cls", vf.createIRI(PAPER));
        row.addBinding("prop", vf.createIRI("http://www.w3.org/2000/01/rdf-schema#label"));
        row.addBinding("value", vf.createLiteral("Paper", "en"));
        MapBindingSet frenchRow = new MapBindingSet();
        frenchRow.addBinding("cls", vf.createIRI(PAPER));
        frenchRow.addBinding("prop", vf.createIRI("http://www.w3.org/2000/01/rdf-schema#label"));
        frenchRow.addBinding("value", vf.createLiteral("Paper", "fr"));
        SparqlDatasetService datasets = mock(SparqlDatasetService.class);
        when(datasets.execSelect(anyString(), anyString()))
                .thenReturn(new IteratingTupleQueryResult(List.of("cls", "prop", "value"),
                        List.of(row, row, frenchRow, frenchRow)));
        ClassDetailRepository repo = mock(ClassDetailRepository.class);

        new ClassDetailCacheService(repo, datasets).scheduleBuildAnnotations("p").join();

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<ClassDetailDocument>> saved = ArgumentCaptor.forClass(List.class);
        verify(repo).saveAllIfAbsent(saved.capture());
        Object literals = saved.getValue().get(0).getDetails().get("annotationLiterals");
        assertEquals(List.of(Map.of("property", "http://www.w3.org/2000/01/rdf-schema#label",
                "value", "Paper", "language", "en"), Map.of("property", "http://www.w3.org/2000/01/rdf-schema#label",
                "value", "Paper", "language", "fr")), ((List<Map<String, String>>) literals).stream()
                .map(entry -> Map.of("property", entry.get("property"), "value", entry.get("value"), "language", entry.get("language")))
                .toList());
    }
}
