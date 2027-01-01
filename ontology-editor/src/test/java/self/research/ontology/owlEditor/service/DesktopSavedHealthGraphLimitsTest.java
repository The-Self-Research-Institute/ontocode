package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DesktopSavedHealthGraphLimitsTest {

    private final OntologyValidationService validation = new OntologyValidationService(Mockito.mock(SparqlDatasetService.class));

    private static Path write(Path dir, String name, byte[] content) throws IOException {
        Path file = dir.resolve(name);
        Files.write(file, content);
        return file;
    }

    private static byte[] turtle(int statements) {
        StringBuilder sb = new StringBuilder("@prefix owl: <http://www.w3.org/2002/07/owl#> .\n");
        for (int i = 0; i < statements; i++) {
            sb.append("<urn:c:").append(i).append("> a owl:Class .\n");
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static byte[] rdfXml(int targetBytes) {
        StringBuilder sb = new StringBuilder("<?xml version=\"1.0\"?>\n<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" "
                + "xmlns:rdfs=\"http://www.w3.org/2000/01/rdf-schema#\" xmlns:owl=\"http://www.w3.org/2002/07/owl#\" xmlns:ex=\"http://ex.org/inf#\">\n"
                + "<owl:Ontology rdf:about=\"http://ex.org/inf\"/>\n");
        for (int c = 0; c < 200; c++) {
            sb.append("<owl:Class rdf:about=\"http://ex.org/inf#C").append(c).append("\"><rdfs:label>Class ").append(c).append("</rdfs:label></owl:Class>\n");
        }
        sb.append("<owl:ObjectProperty rdf:about=\"http://ex.org/inf#related\"/>\n<owl:DatatypeProperty rdf:about=\"http://ex.org/inf#hasValue\"/>\n");
        int i = 0;
        while (sb.length() < targetBytes) {
            sb.append("<owl:NamedIndividual rdf:about=\"http://ex.org/inf#ind").append(i).append("\"><rdf:type rdf:resource=\"http://ex.org/inf#C")
                    .append(i % 200).append("\"/><ex:hasValue rdf:datatype=\"http://www.w3.org/2001/XMLSchema#integer\">").append(i % 97)
                    .append("</ex:hasValue><ex:related rdf:resource=\"http://ex.org/inf#ind").append(i + 1)
                    .append("\"/><rdfs:label>Individual number ").append(i).append("</rdfs:label></owl:NamedIndividual>\n");
            i++;
        }
        sb.append("</rdf:RDF>\n");
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private OntologyValidationService.HealthFindings inspect(Path file, HealthFileLimits limits) {
        return DesktopSavedHealthGraph.inspectFile(validation, new DesktopSavedHealthGraph.SavedFile(file, "r1"),
                HealthScanOptions.all(), limits, 1);
    }

    private static List<String> statuses(OntologyValidationService.HealthFindings found) {
        return found.checks().stream().map(check -> check.status() + "/" + check.reason()).distinct().toList();
    }

    @Test
    void aBrokenCharacterEscapeIsReportedWithItsLineHoweverTheFileIsRead(@TempDir Path dir) throws IOException {
        Path file = write(dir, "broken.ttl", (new String(turtle(3), StandardCharsets.UTF_8)
                + "<urn:c:9> <urn:p> \"C:\\zoo\" .\n").getBytes(StandardCharsets.UTF_8));
        List<String> expected = List.of("UNAVAILABLE/SAVED_BROKEN_ESCAPE:5");
        assertEquals(expected, statuses(inspect(file, HealthFileLimits.current())));
        assertEquals(expected, statuses(HealthStreamScan.inspect(file, RDFFormat.TURTLE, HealthScanOptions.all(), 1000)));
        var shapes = new HealthShaclTrial(true).inspect(null, file, HealthScanOptions.all());
        assertEquals("SAVED_BROKEN_ESCAPE:5", shapes.check().reason());
    }

    @Test
    void aFileWithExactlyTheAllowedStatementsIsRead(@TempDir Path dir) throws IOException {
        var found = inspect(write(dir, "a.ttl", turtle(3)), new HealthFileLimits(1_000_000, 3));
        assertTrue(found.checks().stream().noneMatch(check -> "SAVED_INPUT_LIMIT".equals(check.reason())), statuses(found).toString());
    }

    @Test
    void oneStatementOverTheLimitIsRefusedWithAClearReason(@TempDir Path dir) throws IOException {
        var found = inspect(write(dir, "a.ttl", turtle(4)), new HealthFileLimits(1_000_000, 3));
        assertEquals(List.of("UNAVAILABLE/SAVED_INPUT_LIMIT"), statuses(found));
        assertTrue(found.findings().isEmpty());
    }

    @Test
    void aFileOverTheByteLimitIsRefusedEvenWithFewStatements(@TempDir Path dir) throws IOException {
        byte[] content = turtle(2);
        var found = inspect(write(dir, "a.ttl", content), new HealthFileLimits(content.length - 1, 1_000_000));
        assertEquals(List.of("UNAVAILABLE/SAVED_INPUT_LIMIT"), statuses(found));
    }

    @Test
    void aFileExactlyAtTheByteLimitIsRead(@TempDir Path dir) throws IOException {
        byte[] content = turtle(2);
        var found = inspect(write(dir, "a.ttl", content), new HealthFileLimits(content.length, 1_000_000));
        assertTrue(found.checks().stream().noneMatch(check -> "SAVED_INPUT_LIMIT".equals(check.reason())), statuses(found).toString());
    }

    @Test
    void theOldFourMegabyteCapWouldHaveRefusedThisTenMegabyteFileButTheScaledCapReadsIt(@TempDir Path dir) throws IOException {
        Path file = write(dir, "inference-test.owl", rdfXml(10 * 1024 * 1024));
        assertTrue(Files.size(file) > 10_000_000);

        var old = inspect(file, new HealthFileLimits(4 * 1024 * 1024, 50_000));
        assertEquals(List.of("UNAVAILABLE/SAVED_INPUT_LIMIT"), statuses(old));
        var streamed = DesktopSavedHealthGraph.inspectFile(validation, new DesktopSavedHealthGraph.SavedFile(file, "r1"),
                HealthScanOptions.all(), new HealthFileLimits(4 * 1024 * 1024, 50_000), 1_000_000);
        assertTrue(streamed.checks().stream().allMatch(check -> "COMPLETE".equals(check.status())), statuses(streamed).toString());

        long started = System.nanoTime();
        var scaled = inspect(file, HealthFileLimits.forHeap(4416L * 1024 * 1024));
        long ms = (System.nanoTime() - started) / 1_000_000;
        System.out.println("MEASURE 10MB full Health run on the file path: " + ms + " ms, checks=" + statuses(scaled));
        assertTrue(scaled.checks().stream().noneMatch(check -> "SAVED_INPUT_LIMIT".equals(check.reason())), statuses(scaled).toString());
        assertTrue(scaled.checks().stream().allMatch(check -> "COMPLETE".equals(check.status())), statuses(scaled).toString());
    }

    @Test
    void theFormatCheckStillComesBeforeTheSizeCheck(@TempDir Path dir) throws IOException {
        var found = inspect(write(dir, "a.omn", turtle(4)), new HealthFileLimits(1_000_000, 3));
        assertEquals(List.of("UNAVAILABLE/UNSUPPORTED_SAVED_FORMAT"), statuses(found));
    }
}
