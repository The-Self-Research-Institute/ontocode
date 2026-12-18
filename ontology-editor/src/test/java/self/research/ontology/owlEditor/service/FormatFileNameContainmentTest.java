package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledOnOs;
import org.junit.jupiter.api.condition.OS;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class FormatFileNameContainmentTest {

    private static final String PROJECT = "proj-1";
    private static final String CANARY_TEXT = "canary must not change";

    @TempDir
    Path root;

    private SparqlDatasetService datasetService;
    private StorageManager storage;
    private Path projectDir;
    private Path canary;

    @BeforeEach
    void setUp() throws Exception {
        datasetService = mock(SparqlDatasetService.class);
        storage = new StorageManager(root.toString(), datasetService);
        projectDir = storage.prepareProjectDir(PROJECT);
        canary = root.resolve("canary.txt");
        Files.writeString(canary, CANARY_TEXT);
    }

    static Stream<String> attackFormats() {
        return Stream.of(
                "/../../../../canary.txt",
                "\\..\\..\\..\\..\\canary.txt",
                "/../../../../projects/other/ontology.current.owl",
                "owl/../../../../canary.txt",
                "ttl\\..\\..\\..\\..\\canary.txt",
                "x/y",
                "%2e%2e%2fcanary.txt",
                "..",
                "\u0000",
                "turtle\u0000.txt");
    }

    @ParameterizedTest
    @CsvSource({
            "rdfxml,owl", "xml,owl", "owl,owl",
            "ttl,ttl", "turtle,ttl", "TURTLE,ttl",
            "nt,nt", "ntriples,nt",
            "jsonld,jsonld",
            "owlxml,owlxml",
            "manchester,omn", "manchestersyntax,omn",
            "functional,ofn", "functionalsyntax,ofn", "FunctionalSyntax,ofn",
            "obo,obo"
    })
    void everySupportedFormatKeepsItsExtension(String format, String extension) {
        assertEquals(extension, OntologyExporter.extensionFor(format));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {" ", "rdf", "n3", "trig", "unknown"})
    void aMissingOrUnknownFormatFallsBackToOwl(String format) {
        assertEquals("owl", OntologyExporter.extensionFor(format));
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void aFormatWithPathPartsBecomesOwl(String format) {
        assertEquals("owl", OntologyExporter.extensionFor(format));
    }

    @Test
    void formatNamesAreReadTheSameUnderATurkishLocale() {
        Locale previous = Locale.getDefault();
        try {
            Locale.setDefault(Locale.forLanguageTag("tr-TR"));
            assertEquals("ofn", OntologyExporter.extensionFor("FUNCTIONAL"));
            assertEquals("nt", OntologyExporter.extensionFor("NTRIPLES"));
            assertEquals("omn", OntologyExporter.extensionFor("MANCHESTERSYNTAX"));
        } finally {
            Locale.setDefault(previous);
        }
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void storingTheCodeViewCacheStaysInTheCacheFolder(String format) throws Exception {
        storage.storeCodeViewCache(PROJECT, "attacker text", format);

        assertEquals(CANARY_TEXT, Files.readString(canary));
        assertEquals(List.of(projectDir.resolve("codeview-cache").resolve("content.owl")), filesUnder(root));
        assertEquals("attacker text", Files.readString(projectDir.resolve("codeview-cache").resolve("content.owl")));
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void readingTheCodeViewCacheNeverReturnsAFileOutsideIt(String format) {
        assertTrue(storage.getCodeViewCache(PROJECT, format).isEmpty());
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void clearingOneCodeViewFormatNeverDeletesAFileOutsideIt(String format) throws Exception {
        Path neighbour = projectDir.resolve("ontology.current.owl");
        Files.writeString(neighbour, "keep");

        storage.clearCodeViewCacheFormat(PROJECT, format);

        assertEquals(CANARY_TEXT, Files.readString(canary));
        assertEquals("keep", Files.readString(neighbour));
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void clearingAFormatWithPathPartsOnlyClearsTheOwlCache(String format) throws Exception {
        storage.storeCodeViewCache(PROJECT, "owl cache", "rdfxml");
        storage.storeCodeViewCache(PROJECT, "turtle cache", "turtle");

        storage.clearCodeViewCacheFormat(PROJECT, format);

        assertFalse(Files.exists(projectDir.resolve("codeview-cache").resolve("content.owl")));
        assertEquals("turtle cache", Files.readString(projectDir.resolve("codeview-cache").resolve("content.ttl")));
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void exportingWithAFormatWithPathPartsWritesOnlyInsideTheProject(String format) throws Exception {
        when(datasetService.exportDataset(eq(PROJECT), any())).thenReturn("<rdf:RDF/>");

        Path written = storage.exportOntology(PROJECT, format);

        assertEquals(projectDir.resolve("ontology.original.owl"), written);
        assertEquals("<rdf:RDF/>", Files.readString(written));
        assertEquals(CANARY_TEXT, Files.readString(canary));
        assertTrue(filesUnder(root).stream().allMatch(path -> path.startsWith(projectDir)));
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void theDraftCodeViewFileStaysInTheUsersDraftFolder(String format) throws Exception {
        when(datasetService.exportDraftGraphContent(eq(PROJECT), anyString(), any())).thenReturn("<rdf:RDF/>");

        Path file = storage.ensureDraftCodeViewFile(PROJECT, "u1", format);

        assertEquals(projectDir.resolve("codeview-cache-draft").resolve("u1").resolve("content.owl"), file);
        assertEquals(CANARY_TEXT, Files.readString(canary));
    }

    @Test
    void ordinaryFormatsStillUseTheirOwnCacheFiles() throws Exception {
        storage.storeCodeViewCache(PROJECT, "t", "turtle");
        storage.storeCodeViewCache(PROJECT, "m", "manchester");

        assertEquals("t", storage.getCodeViewCache(PROJECT, "turtle").orElseThrow());
        assertEquals("m", storage.getCodeViewCache(PROJECT, "manchester").orElseThrow());
        assertTrue(Files.exists(projectDir.resolve("codeview-cache").resolve("content.ttl")));
        assertTrue(Files.exists(projectDir.resolve("codeview-cache").resolve("content.omn")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"content.owl", "ontology.export.ttl", "sub/file.txt"})
    void withinAcceptsAFileInsideTheFolder(String relative) {
        Path base = root.resolve("base");

        Path resolved = ProjectPaths.within(base, relative);

        assertTrue(resolved.startsWith(base));
        assertEquals(base.resolve(relative).normalize(), resolved);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {" ", ".", "..", "../x", "a/../../b", "sub/..", "/etc/passwd", "x\u0000y",
            "content./../../x"})
    void withinRefusesAnythingThatIsNotAFileInsideTheFolder(String relative) {
        Path base = root.resolve("base");

        assertThrows(IllegalArgumentException.class, () -> ProjectPaths.within(base, relative));
    }

    @ParameterizedTest
    @EnabledOnOs(OS.WINDOWS)
    @ValueSource(strings = {"..\\x", "content.\\..\\..\\x", "C:\\Windows\\win.ini", "\\\\server\\share\\x"})
    void withinRefusesWindowsStylePathsOnWindows(String relative) {
        Path base = root.resolve("base");

        assertThrows(IllegalArgumentException.class, () -> ProjectPaths.within(base, relative));
    }

    @Test
    void withinComparesAgainstTheNormalizedFolder() {
        Path base = root.resolve("a").resolve("..").resolve("base");

        assertEquals(root.resolve("base").resolve("f.owl"), ProjectPaths.within(base, "f.owl"));
        assertThrows(IllegalArgumentException.class, () -> ProjectPaths.within(base, "../a/f.owl"));
    }

    private static List<Path> filesUnder(Path dir) throws Exception {
        try (Stream<Path> paths = Files.walk(dir)) {
            return paths.filter(Files::isRegularFile)
                    .filter(path -> !path.getFileName().toString().equals("canary.txt"))
                    .sorted()
                    .toList();
        }
    }
}
