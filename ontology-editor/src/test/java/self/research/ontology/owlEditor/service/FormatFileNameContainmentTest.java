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

import self.research.ontology.owlEditor.model.ExportJob;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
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
import static org.mockito.Mockito.doAnswer;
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

    @Test
    void aMissingFormatStillMeansRdfXml() {
        assertEquals("owl", OntologyExporter.extensionFor(null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", " ", "rdf", "n3", "trig", "unknown"})
    void anUnknownFormatIsRefused(String format) {
        assertThrows(IllegalArgumentException.class, () -> OntologyExporter.extensionFor(format));
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void aFormatWithPathPartsIsRefused(String format) {
        assertThrows(IllegalArgumentException.class, () -> OntologyExporter.extensionFor(format));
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
    void storingTheCodeViewCacheWithABadFormatIsRefusedAndWritesNothing(String format) throws Exception {
        assertThrows(IllegalArgumentException.class, () -> storage.storeCodeViewCache(PROJECT, "attacker text", format));

        assertEquals(CANARY_TEXT, Files.readString(canary));
        assertFalse(Files.exists(projectDir.resolve("codeview-cache").resolve("content.owl")));
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void readingTheCodeViewCacheWithABadFormatIsRefused(String format) {
        assertThrows(IllegalArgumentException.class, () -> storage.getCodeViewCache(PROJECT, format));
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void clearingABadFormatIsRefusedAndDeletesNothing(String format) throws Exception {
        Path neighbour = projectDir.resolve("ontology.current.owl");
        Files.writeString(neighbour, "keep");
        storage.storeCodeViewCache(PROJECT, "owl cache", "rdfxml");

        assertThrows(IllegalArgumentException.class, () -> storage.clearCodeViewCacheFormat(PROJECT, format));

        assertEquals(CANARY_TEXT, Files.readString(canary));
        assertEquals("keep", Files.readString(neighbour));
        assertEquals("owl cache", Files.readString(projectDir.resolve("codeview-cache").resolve("content.owl")));
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void exportingWithABadFormatIsRefusedAndTheOriginalFileIsUntouched(String format) throws Exception {
        Path original = projectDir.resolve("ontology.original.owl");
        Files.writeString(original, "uploaded original");
        when(datasetService.exportDataset(eq(PROJECT), any())).thenReturn("<rdf:RDF/>");

        assertThrows(IllegalArgumentException.class, () -> storage.exportOntology(PROJECT, format));

        assertEquals("uploaded original", Files.readString(original));
        assertEquals(CANARY_TEXT, Files.readString(canary));
    }

    @ParameterizedTest
    @ValueSource(strings = {"rdf", "n3", "trig", "unknown"})
    void exportingWithAnUnknownNameNeverOverwritesTheOriginalFile(String format) throws Exception {
        Path original = projectDir.resolve("ontology.original.owl");
        Files.writeString(original, "uploaded original");
        when(datasetService.exportDataset(eq(PROJECT), any())).thenReturn("<rdf:RDF/>");

        assertThrows(IllegalArgumentException.class, () -> storage.exportOntology(PROJECT, format));

        assertEquals("uploaded original", Files.readString(original));
    }

    @ParameterizedTest
    @MethodSource("attackFormats")
    void aBadFormatCannotCreateADraftCodeViewFile(String format) throws Exception {
        when(datasetService.exportDraftGraphContent(eq(PROJECT), anyString(), any())).thenReturn("<rdf:RDF/>");

        assertThrows(IllegalArgumentException.class, () -> storage.ensureDraftCodeViewFile(PROJECT, "u1", format));

        assertEquals(CANARY_TEXT, Files.readString(canary));
        assertFalse(Files.exists(projectDir.resolve("codeview-cache-draft")));
    }

    @ParameterizedTest
    @CsvSource({"rdfxml,owl", "owl,owl", "xml,owl", "ttl,ttl", "ntriples,nt", "jsonld,jsonld"})
    void publicExportsLeaveBothSavedFilesUntouched(String format, String ext) throws Exception {
        Path original = Files.writeString(projectDir.resolve("ontology.original." + ext), "original");
        Path current = Files.writeString(projectDir.resolve("ontology.current." + ext), "current");
        when(datasetService.exportDataset(eq(PROJECT), any())).thenReturn("generated");
        doAnswer(call -> {
            call.getArgument(2, OutputStream.class).write("streamed".getBytes(StandardCharsets.UTF_8));
            return null;
        }).when(datasetService).exportDatasetToStream(eq(PROJECT), any(), any());

        assertEquals("generated", Files.readString(storage.exportOntology(PROJECT, format)));
        assertEquals("streamed", Files.readString(storage.exportDownload(PROJECT, format)));
        storage.storeCodeViewCache(PROJECT, "cached", format);
        assertEquals("cached", Files.readString(storage.exportDownload(PROJECT, format)));
        assertEquals("original", Files.readString(original));
        assertEquals("current", Files.readString(current));
    }

    @Test
    void backgroundDownloadKeepsTheOriginalAndCachedCitationPositions() throws Exception {
        Path original = Files.writeString(projectDir.resolve("ontology.original.owl"), "saved");
        storage.storeCodeViewCache(PROJECT, "cached citation positions", "rdfxml");
        var jobs = new OntologyExportJobService(Runnable::run, storage, mock(ProjectImportService.class));

        ExportJob submitted = jobs.submit(PROJECT, "rdfxml");
        ExportJob result = jobs.getStatus(submitted.getJobId()).orElseThrow();

        assertEquals(ExportJob.Status.COMPLETED, result.getStatus());
        assertEquals("cached citation positions", Files.readString(result.getResultPath()));
        assertEquals("saved", Files.readString(original));
    }

    @Test
    void convertedExportLeavesFunctionalSyntaxSourceUntouched() throws Exception {
        Path original = Files.writeString(projectDir.resolve("ontology.original.ofn"), "saved");
        try (var in = getClass().getResourceAsStream("/gca/web-export.owl")) {
            when(datasetService.exportDataset(eq(PROJECT), any())).thenReturn(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        }

        Path result = storage.exportDownload(PROJECT, "functional");

        assertTrue(Files.readString(result).contains("Ontology("));
        assertEquals("saved", Files.readString(original));
    }

    @Test
    void explicitRefreshStillUpdatesTheReloadSource() throws Exception {
        Path original = Files.writeString(projectDir.resolve("ontology.original.owl"), "old");
        when(datasetService.exportDataset(eq(PROJECT), any())).thenReturn("saved");

        assertEquals(original, storage.refreshOriginal(PROJECT));
        assertEquals("saved", Files.readString(original));
    }

    @Test
    void rollbackRefreshesSavedFilesWithoutReplacingTheDownload() throws Exception {
        Path original = Files.writeString(projectDir.resolve("ontology.original.owl"), "saved before undo");
        Path current = Files.writeString(projectDir.resolve("ontology.current.owl"), "current before undo");
        Path download = Files.writeString(projectDir.resolve("ontology.export.owl"), "download");
        when(datasetService.exportDataset(eq(PROJECT), any())).thenReturn("restored");
        var actions = new StoredFileRollbackActions(storage, mock(ProjectMetadataService.class),
                mock(OntologyMergeService.class), mock(ProjectImportService.class));

        actions.run(PROJECT, null, false, null);

        assertEquals("restored", Files.readString(original));
        assertEquals("restored", Files.readString(current));
        assertEquals("download", Files.readString(download));
    }

    @Test
    void aFailedStreamCannotPublishPartialContent() throws Exception {
        Path original = Files.writeString(projectDir.resolve("ontology.original.owl"), "original");
        Path previous = Files.writeString(projectDir.resolve("ontology.export.owl"), "previous");
        doAnswer(call -> {
            call.getArgument(2, OutputStream.class).write(1);
            throw new IllegalStateException("stream stopped");
        }).when(datasetService).exportDatasetToStream(eq(PROJECT), any(), any());

        assertThrows(IllegalStateException.class, () -> storage.exportDownload(PROJECT, "rdfxml"));
        assertEquals("original", Files.readString(original));
        assertEquals("previous", Files.readString(previous));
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
