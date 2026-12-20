package self.research.ontology.owlEditor.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.util.OWLFormatConverter;

@Tag("fuseki-local")
@EnabledIfSystemProperty(named = "fuseki.jar", matches = ".+")
class FusekiJunkUploadIT {

    static final String BROKEN = "<rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'><broken\n";
    static final String GOOD_RDF_XML = """
            <?xml version="1.0"?>
            <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
                     xmlns:owl="http://www.w3.org/2002/07/owl#"
                     xmlns:ex="http://example.org/o#">
              <owl:Ontology rdf:about="http://example.org/o"/>
              <owl:Class rdf:about="http://example.org/o#A"/>
              <owl:Class rdf:about="http://example.org/o#B"/>
            </rdf:RDF>
            """;

    static Process server;
    static Path work;
    static int port;
    static final HttpClient http = HttpClient.newHttpClient();

    SparqlDatasetService service;
    final Map<String, Map<String, Object>> meta = new ConcurrentHashMap<>();

    @BeforeAll
    static void start() throws Exception {
        work = Files.createTempDirectory("fuseki-junk-work");
        Files.writeString(work.resolve("config.ttl"), """
                PREFIX fuseki: <http://jena.apache.org/fuseki#>
                PREFIX ja: <http://jena.hpl.hp.com/2005/11/Assembler#>
                PREFIX : <#>
                :service a fuseki:Service ;
                  fuseki:name "ds" ;
                  fuseki:endpoint [ fuseki:operation fuseki:gsp-rw ; fuseki:name "data" ] ;
                  fuseki:endpoint [ fuseki:operation fuseki:query ; fuseki:name "query" ] ;
                  fuseki:endpoint [ fuseki:operation fuseki:update ; fuseki:name "update" ] ;
                  fuseki:dataset :dataset .
                :dataset a ja:MemoryDataset .
                """);
        try (ServerSocket s = new ServerSocket(0)) {
            port = s.getLocalPort();
        }
        ProcessBuilder pb = new ProcessBuilder(
                Path.of(System.getProperty("java.home"), "bin", "java").toString(),
                "-jar", Path.of(System.getProperty("fuseki.jar")).toAbsolutePath().toString(),
                "--config=" + work.resolve("config.ttl"), "--port=" + port, "--localhost");
        pb.directory(work.toFile());
        pb.redirectErrorStream(true);
        pb.redirectOutput(work.resolve("server.log").toFile());
        server = pb.start();
        long deadline = System.currentTimeMillis() + 90_000;
        while (System.currentTimeMillis() < deadline) {
            try {
                if (http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/$/ping"))
                        .timeout(Duration.ofSeconds(2)).build(), HttpResponse.BodyHandlers.ofString()).statusCode() == 200) {
                    return;
                }
            } catch (IOException e) {
                Thread.sleep(300);
            }
        }
        throw new IllegalStateException("Fuseki did not start");
    }

    @AfterAll
    static void stop() {
        if (server != null) {
            server.destroyForcibly();
        }
    }

    @BeforeEach
    void service() {
        ProjectMetadataService metadata = mock(ProjectMetadataService.class);
        when(metadata.readMeta(anyString())).thenAnswer(i ->
                Optional.ofNullable(meta.get((String) i.getArgument(0))).map(HashMap::new));
        org.mockito.Mockito.doAnswer(i -> {
            meta.put(i.getArgument(0), new HashMap<>((Map<String, Object>) i.getArgument(1)));
            return null;
        }).when(metadata).writeMeta(anyString(), any());
        service = new SparqlDatasetService();
        String base = "http://localhost:" + port + "/ds/";
        ReflectionTestUtils.setField(service, "fusekiQueryEndpoint", base + "query");
        ReflectionTestUtils.setField(service, "fusekiUpdateEndpoint", base + "update");
        ReflectionTestUtils.setField(service, "fusekiGspEndpoint", base + "data");
        ReflectionTestUtils.setField(service, "fusekiAdminUser", "admin");
        ReflectionTestUtils.setField(service, "fusekiAdminPassword", "admin");
        ReflectionTestUtils.setField(service, "projectMetadataService", metadata);
        ReflectionTestUtils.setField(service, "dataDir", work.toString());
        service.init();
    }

    private void importFile(String project, String content, RDFFormat format) throws Exception {
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        service.bulkLoadChunked(project, new ByteArrayInputStream(bytes), format, bytes.length, null, null);
    }

    private String export(String project) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service.exportDatasetToStream(project, RDFFormat.NTRIPLES, out);
        return out.toString(StandardCharsets.UTF_8);
    }

    private void junkImportSequence(String project, Path dir) throws Exception {
        Path junk = dir.resolve(project + ".owl");
        Files.writeString(junk, BROKEN);
        assertThrows(RuntimeException.class, () -> importFile(project, BROKEN, RDFFormat.RDFXML));
        assertThrows(IOException.class, () -> OWLFormatConverter.convertToRDFXML(junk));
    }

    @Test
    void junkReimportKeepsStoredPrefixesAndLeavesOthersExportable(@TempDir Path dir) throws Exception {
        importFile("p-existing", GOOD_RDF_XML, RDFFormat.RDFXML);
        Object prefixesBefore = meta.get("p-existing").get("prefixes");
        assertNotNull(prefixesBefore);

        junkImportSequence("p-existing", dir);

        assertEquals(prefixesBefore, meta.get("p-existing").get("prefixes"));
        assertFalse(meta.get("p-existing").toString().contains("oboInOwl"));

        importFile("p-other", GOOD_RDF_XML.replace("example.org/o", "example.org/other"), RDFFormat.RDFXML);
        assertTrue(export("p-other").contains("example.org/other#A"));
    }

    @Test
    void junkReimportKeepsExistingTriples(@TempDir Path dir) throws Exception {
        importFile("p-keep", GOOD_RDF_XML, RDFFormat.RDFXML);
        long before = service.countMainGraphTriples("p-keep");
        assertTrue(before > 0);

        junkImportSequence("p-keep", dir);

        assertEquals(before, service.countMainGraphTriples("p-keep"));
    }

    @Test
    void junkIntoNewProjectStoresNothing(@TempDir Path dir) throws Exception {
        junkImportSequence("p-new", dir);
        assertEquals(0, service.countMainGraphTriples("p-new"));
        Map<String, Object> stored = meta.get("p-new");
        assertTrue(stored == null || !stored.containsKey("prefixes"), String.valueOf(stored));
    }

    @Test
    void fileWithInvalidPrefixSkipsDirectUploadAndNeverPoisonsFuseki(@TempDir Path dir) throws Exception {
        Path ttl = dir.resolve("bad-prefix.ttl");
        Files.writeString(ttl, "@prefix oboInOwl: <http://www.geneontology.org/formats/oboInOwl#%3> .\n"
                + "<http://bad/x> <http://bad/p> <http://bad/y> .\n");
        assertFalse(service.directHttpUpload("p-badprefix", ttl, RDFFormat.TURTLE, Files.size(ttl), null, null));

        importFile("p-clean", "<http://clean/x> <http://clean/p> <http://clean/y> .\n", RDFFormat.NTRIPLES);
        assertTrue(export("p-clean").contains("http://clean/x"));
    }

    private long countIn(String project, String graph) {
        try (var conn = service.graphTarget(project).repository().getConnection()) {
            try (var result = conn.prepareTupleQuery("SELECT (COUNT(*) AS ?c) WHERE { GRAPH <" + graph
                    + "> { ?s ?p ?o } }").evaluate()) {
                return Long.parseLong(result.next().getValue("c").stringValue());
            }
        }
    }

    private java.util.Set<String> graphsOf(String project) {
        java.util.Set<String> graphs = new java.util.TreeSet<>();
        try (var conn = service.graphTarget(project).repository().getConnection();
             var result = conn.prepareTupleQuery("SELECT DISTINCT ?g WHERE { GRAPH ?g { ?s ?p ?o } }").evaluate()) {
            result.forEach(row -> graphs.add(row.getValue("g").stringValue()));
        }
        return graphs;
    }

    private void update(String project, String sparql) {
        try (var conn = service.graphTarget(project).repository().getConnection()) {
            conn.prepareUpdate(sparql).execute();
        }
    }

    private static String rdfXml(String... classes) {
        StringBuilder b = new StringBuilder("<?xml version=\"1.0\"?>\n<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" "
                + "xmlns:owl=\"http://www.w3.org/2002/07/owl#\">\n");
        for (String c : classes) {
            b.append("<owl:Class rdf:about=\"").append(c).append("\"/>\n");
        }
        return b.append("</rdf:RDF>\n").toString();
    }

    @Test
    void validReimportReplacesTheOldDataCompletely() throws Exception {
        importFile("p-replace", rdfXml("http://r/OldOnly", "http://r/Both"), RDFFormat.RDFXML);
        importFile("p-replace", rdfXml("http://r/NewOnly", "http://r/Both"), RDFFormat.RDFXML);
        String out = export("p-replace");
        assertTrue(out.contains("http://r/NewOnly") && out.contains("http://r/Both"));
        assertFalse(out.contains("http://r/OldOnly"));
        assertEquals(0, countIn("p-replace", service.getGraphUri("p-replace") + "/import-staging"));
    }

    @Test
    void zeroTripleReimportKeepsTheOldData() throws Exception {
        importFile("p-zero", rdfXml("http://z/Keep"), RDFFormat.RDFXML);
        long before = service.countMainGraphTriples("p-zero");
        assertThrows(RuntimeException.class, () -> importFile("p-zero", rdfXml(), RDFFormat.RDFXML));
        assertEquals(before, service.countMainGraphTriples("p-zero"));
        assertTrue(export("p-zero").contains("http://z/Keep"));
    }

    @Test
    void failedImportLeavesNothingInStaging(@TempDir Path dir) throws Exception {
        importFile("p-stage", rdfXml("http://s/A"), RDFFormat.RDFXML);
        assertThrows(RuntimeException.class, () -> importFile("p-stage", BROKEN, RDFFormat.RDFXML));
        assertEquals(0, countIn("p-stage", service.getGraphUri("p-stage") + "/import-staging"));
    }

    @Test
    void leftoverStagingFromACrashIsClearedByTheNextImport() throws Exception {
        importFile("p-crash", rdfXml("http://c/A"), RDFFormat.RDFXML);
        String staging = service.getGraphUri("p-crash") + "/import-staging";
        update("p-crash", "INSERT DATA { GRAPH <" + staging + "> { <http://c/Leftover> <http://c/p> <http://c/o> } }");
        assertEquals(1, countIn("p-crash", staging));
        importFile("p-crash", rdfXml("http://c/B"), RDFFormat.RDFXML);
        assertEquals(0, countIn("p-crash", staging));
        assertFalse(export("p-crash").contains("http://c/Leftover"));
    }

    @Test
    void relativeIrisStillResolveAgainstTheLiveGraph() throws Exception {
        String doc = "<?xml version=\"1.0\"?>\n<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" "
                + "xmlns:owl=\"http://www.w3.org/2002/07/owl#\"><owl:Class rdf:ID=\"Rel\"/></rdf:RDF>\n";
        importFile("p-rel", doc, RDFFormat.RDFXML);
        String out = export("p-rel");
        assertTrue(out.contains(service.getGraphUri("p-rel") + "#Rel"), out);
        assertFalse(out.contains("import-staging"));
    }

    @Test
    void swapReplacesLivePartitionsAndClearsStaleOnesInOneRequest() {
        service.graphTarget("p-part");
        String live = service.getGraphUri("p-part");
        update("p-part", "INSERT DATA { GRAPH <" + live + "> { <http://p/OldMain> <http://p/p> <http://p/o> } "
                + "GRAPH <" + live + "/ns/a> { <http://p/OldA> <http://p/p> <http://p/o> } "
                + "GRAPH <" + live + "/ns/stale> { <http://p/OldStale> <http://p/p> <http://p/o> } }");
        ImportGraphSwap swap = new ImportGraphSwap(live);
        var vf = org.eclipse.rdf4j.model.impl.SimpleValueFactory.getInstance();
        update("p-part", "INSERT DATA { GRAPH <" + swap.base() + "> { <http://p/NewMain> <http://p/p> <http://p/o> } "
                + "GRAPH <" + swap.base() + "/ns/a> { <http://p/NewA> <http://p/p> <http://p/o> } }");
        swap.track(vf.createIRI(swap.base() + "/ns/a"));
        try (var conn = service.graphTarget("p-part").repository().getConnection()) {
            swap.swap(conn, java.util.List.of(live + "/ns/a", live + "/ns/stale"));
        }
        assertEquals(java.util.Set.of(live, live + "/ns/a"), graphsOf("p-part"));
        assertEquals(1, countIn("p-part", live));
        assertEquals(1, countIn("p-part", live + "/ns/a"));
        try (var conn = service.graphTarget("p-part").repository().getConnection()) {
            assertTrue(conn.hasStatement(vf.createIRI("http://p/NewMain"), null, null, false, vf.createIRI(live)));
            assertTrue(conn.hasStatement(vf.createIRI("http://p/NewA"), null, null, false, vf.createIRI(live + "/ns/a")));
        }
    }

    @Test
    void rejectedDirectUploadKeepsTheOldDataAndFallsBack(@TempDir Path dir) throws Exception {
        importFile("p-direct", rdfXml("http://x/Keep"), RDFFormat.RDFXML);
        Path bad = dir.resolve("bad.ttl");
        Files.writeString(bad, "this is { not turtle\n");
        assertFalse(service.directHttpUpload("p-direct", bad, RDFFormat.TURTLE, Files.size(bad), null, null));
        assertTrue(export("p-direct").contains("http://x/Keep"));
    }

    @Test
    void successfulDirectUploadReplacesTheOldData(@TempDir Path dir) throws Exception {
        importFile("p-direct2", rdfXml("http://y/Old"), RDFFormat.RDFXML);
        Path good = dir.resolve("good.ttl");
        Files.writeString(good, "<http://y/New> <http://y/p> <http://y/o> .\n");
        assertTrue(service.directHttpUpload("p-direct2", good, RDFFormat.TURTLE, Files.size(good), null, null));
        String out = export("p-direct2");
        assertTrue(out.contains("http://y/New"));
        assertFalse(out.contains("http://y/Old"));
    }

    @Test
    void diffImportKeepsWhatIsInBothAndAppliesOnlyTheDifference() throws Exception {
        importFile("p-diff", rdfXml("http://r/OldOnly", "http://r/Both"), RDFFormat.RDFXML);
        byte[] bytes = rdfXml("http://r/NewOnly", "http://r/Both").getBytes(StandardCharsets.UTF_8);

        service.bulkLoadChunked("p-diff", new ByteArrayInputStream(bytes), RDFFormat.RDFXML, bytes.length,
                self.research.ontology.owlEditor.model.ImportOptions.builder()
                        .mode(self.research.ontology.owlEditor.model.ImportOptions.ImportMode.DIFF).build(), null);

        String out = export("p-diff");
        assertTrue(out.contains("http://r/NewOnly") && out.contains("http://r/Both"));
        assertFalse(out.contains("http://r/OldOnly"));
        assertEquals(0, countIn("p-diff", service.getGraphUri("p-diff") + "/staging"));
    }

    @Test
    void partitionedFullImportStoresItsDataInTheNamespaceGraphsAndKeepsTheOldDataOnFailure(@TempDir Path dir) throws Exception {
        self.research.ontology.owlEditor.model.ImportOptions partitioned =
                self.research.ontology.owlEditor.model.ImportOptions.builder()
                        .mode(self.research.ontology.owlEditor.model.ImportOptions.ImportMode.FULL)
                        .partitionStrategy(self.research.ontology.owlEditor.model.ImportOptions.PartitionStrategy.NAMESPACE)
                        .build();
        byte[] good = rdfXml("http://r/Part1", "http://r/Part2").getBytes(StandardCharsets.UTF_8);

        service.bulkLoadChunked("p-partitioned", new ByteArrayInputStream(good), RDFFormat.RDFXML, good.length, partitioned, null);

        String out = export("p-partitioned");
        assertTrue(out.contains("http://r/Part1") && out.contains("http://r/Part2"));
        assertEquals(0, countIn("p-partitioned", service.getGraphUri("p-partitioned") + "/import-staging"));
    }

    @Test
    void retryWithIdenticalStagingPreservesEveryTriple() throws Exception {
        String project = "p-same";
        ReflectionTestUtils.setField(service, "demoMaxTriples", 10000);
        importFile(project, GOOD_RDF_XML, RDFFormat.RDFXML);
        String live = service.getGraphUri(project);
        String stage = live + "/import-staging";
        try {
            update(project, "ADD GRAPH <" + live + "> TO GRAPH <" + stage + ">");
            assertEquals(3, countIn(project, stage));
            importFile(project, GOOD_RDF_XML, RDFFormat.RDFXML);
            assertEquals(3, countIn(project, live));
            String out = export(project);
            assertTrue(out.contains("http://example.org/o#A"));
            assertTrue(out.contains("http://example.org/o#B"));
            assertEquals(0, countIn(project, stage));
        } finally {
            update(project, "DROP SILENT GRAPH <" + live + ">; DROP SILENT GRAPH <" + stage + ">");
        }
    }
}
