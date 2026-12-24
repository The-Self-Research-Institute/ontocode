package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HealthStreamLargeFileTest {

    private static final String BIG_MB_PROPERTY = "healthBigMb";
    private static final int ALL_EIGHT_CHECKS = 8;

    @TempDir
    Path dir;

    @Test
    void malformedFileHasADistinctReasonAndNoPartialClaims() throws Exception {
        Path file = dir.resolve("broken.owl");
        Files.writeString(file, "<broken>");
        var report = HealthStreamScan.inspect(file, RDFFormat.RDFXML, HealthScanOptions.all(), 1000);
        assertEquals(ALL_EIGHT_CHECKS, report.checks().size());
        assertTrue(report.findings().isEmpty());
        assertTrue(report.checks().stream().allMatch(c -> "UNAVAILABLE".equals(c.status())
                && "SAVED_RDF_PARSE_ERROR".equals(c.reason())));
    }

    private static long write(Path file, long targetBytes) throws IOException {
        long items = 0;
        try (BufferedWriter out = Files.newBufferedWriter(file, StandardCharsets.UTF_8)) {
            out.write("<?xml version=\"1.0\"?><rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" "
                    + "xmlns:rdfs=\"http://www.w3.org/2000/01/rdf-schema#\" xmlns:owl=\"http://www.w3.org/2002/07/owl#\">"
                    + "<owl:Ontology rdf:about=\"http://ex.org/big\"/>");
            for (int c = 0; c < 200; c++) {
                out.write("<owl:Class rdf:about=\"http://ex.org/C" + c + "\"><rdfs:label xml:lang=\"en\">Class " + c + "</rdfs:label></owl:Class>");
            }
            out.write("<owl:ObjectProperty rdf:about=\"http://ex.org/relatesTo\"><rdfs:label xml:lang=\"en\">relates to</rdfs:label></owl:ObjectProperty>");
            long written = 0;
            while (written < targetBytes) {
                String row = "<owl:NamedIndividual rdf:about=\"http://ex.org/i" + items + "\"><rdfs:label xml:lang=\"en\">individual "
                        + items + "</rdfs:label><rdf:type rdf:resource=\"http://ex.org/C" + (items % 200) + "\"/></owl:NamedIndividual>";
                out.write(row);
                written += row.length();
                items++;
            }
            out.write("</rdf:RDF>");
        }
        return items;
    }

    private static void assertAllChecksComplete(OntologyValidationService.HealthFindings found) {
        List<String> notComplete = found.checks().stream()
                .filter(check -> !"COMPLETE".equals(check.status()))
                .map(check -> check.code() + ":" + check.status() + ":" + check.reason())
                .toList();
        assertEquals(ALL_EIGHT_CHECKS, found.checks().size(), String.valueOf(found.checks()));
        assertTrue(notComplete.isEmpty(), "checks that did not complete: " + notComplete);
    }

    @Test
    void aSmallGeneratedFileCompletesAllEightChecksThroughTheStreamingPath() throws Exception {
        Path file = dir.resolve("small.owl");
        write(file, 1_000_000);

        assertAllChecksComplete(HealthStreamScan.inspect(file, RDFFormat.RDFXML, HealthScanOptions.all(), 5_000_000));
    }

    @Test
    void aGeneratedFileOfTheRequestedSizeCompletesAllEightChecksWithinTheLimits() throws Exception {
        String requested = System.getProperty(BIG_MB_PROPERTY);
        Assumptions.assumeTrue(requested != null, "set -D" + BIG_MB_PROPERTY + "=<megabytes> to run the large file check");
        long megabytes = Long.parseLong(requested);
        Path file = dir.resolve("big.owl");
        long items = write(file, megabytes * 1_000_000L);
        long actualMb = Files.size(file) / 1_000_000L;

        long started = System.nanoTime();
        var found = HealthStreamScan.inspect(file, RDFFormat.RDFXML, HealthScanOptions.all(), 5_000_000);
        long seconds = (System.nanoTime() - started) / 1_000_000_000L;

        long heapMb = Runtime.getRuntime().maxMemory() / 1_000_000L;
        System.out.println("MEASURE health stream: file " + actualMb + " MB, " + items + " individuals, heap cap " + heapMb
                + " MB, " + seconds + " s, checks " + found.checks().stream().map(c -> c.code() + "=" + c.status()).toList());
        assertAllChecksComplete(found);
        assertTrue(seconds < 120, "health took " + seconds + " s");
    }
}
