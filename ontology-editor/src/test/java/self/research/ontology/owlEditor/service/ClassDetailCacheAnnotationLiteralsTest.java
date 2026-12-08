package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.document.ClassDetailDocument;
import self.research.ontology.owlEditor.repository.ClassDetailRepository;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.Mockito.mock;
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
                "annotationLiterals", literals));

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
}
