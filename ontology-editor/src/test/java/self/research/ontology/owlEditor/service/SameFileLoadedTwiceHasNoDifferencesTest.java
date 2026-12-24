package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLOntology;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SameFileLoadedTwiceHasNoDifferencesTest {

    private static final long MAX_BYTES = 8L * 1024 * 1024;

    private OntologyMergeService service;

    @BeforeEach
    void setUp() {
        service = new OntologyMergeService(Mockito.mock(SparqlDatasetService.class), Mockito.mock(ProjectImportService.class),
                Mockito.mock(StorageManager.class), Mockito.mock(ProjectMetadataService.class), Mockito.mock(OntologyHistoryService.class));
    }

    private static List<Path> sampleFiles() throws IOException {
        Path root = Path.of(System.getProperty("user.dir")).getParent().resolve("test-data");
        try (Stream<Path> files = Files.walk(root)) {
            return files.filter(p -> p.toString().endsWith(".owl") || p.toString().endsWith(".rdf") || p.toString().endsWith(".ofn"))
                    .filter(p -> p.toFile().length() <= MAX_BYTES)
                    .sorted()
                    .collect(Collectors.toList());
        }
    }

    @Test
    void everySampleOntologyLoadedTwiceHasIdenticalAxiomsAndNoTouchedItems() throws Exception {
        var problems = new TreeMap<String, String>();
        int checked = 0;
        for (Path file : sampleFiles()) {
            String text = Files.readString(file, StandardCharsets.UTF_8);
            OWLOntology first;
            OWLOntology second;
            try {
                first = service.loadOntologyFromRdf(text);
                second = service.loadOntologyFromRdf(text);
            } catch (Exception e) {
                continue;
            }
            checked++;
            Set<OWLAxiom> onlyFirst = new HashSet<>(first.getAxioms());
            onlyFirst.removeAll(second.getAxioms());
            var touched = service.collectTouchedIris(first, second);
            if (!onlyFirst.isEmpty() || !touched.isEmpty()) {
                var kinds = new ArrayList<String>();
                onlyFirst.stream().limit(3).forEach(a -> kinds.add(a.getAxiomType() + " " + abbreviated(a)));
                problems.put(file.getFileName().toString(),
                        onlyFirst.size() + " axioms differ, " + touched.size() + " items touched; e.g. " + kinds);
            }
        }
        assertTrue(checked >= 15, "expected to check at least 15 sample files, checked " + checked);
        assertFalse(!problems.isEmpty(), "Loading the same file twice gives differences: " + problems);
    }

    private static String abbreviated(OWLAxiom axiom) {
        String text = axiom.toString();
        return text.length() > 160 ? text.substring(0, 160) + "..." : text;
    }
}
