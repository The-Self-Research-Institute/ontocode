package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.QueryInterruptedException;
import org.eclipse.rdf4j.rio.RDFFormat;
import self.research.ontology.common.owl.InvalidEscapeException;
import self.research.ontology.common.owl.SafeRdfParsing;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

final class HealthStreamScan {

    private HealthStreamScan() {
    }

    static final String BROKEN_ESCAPE = "SAVED_BROKEN_ESCAPE";

    static String brokenEscape(InvalidEscapeException e) {
        return BROKEN_ESCAPE + ":" + e.getLineNumber();
    }

    static OntologyValidationService.HealthFindings inspect(Path file, RDFFormat format, HealthScanOptions options, int maxNotes) {
        HealthStreamFacts.Source source = handler -> {
            var parser = SafeRdfParsing.checked(format);
            parser.setRDFHandler(handler);
            try (var in = new BufferedInputStream(Files.newInputStream(file), 1 << 16)) {
                parser.parse(in, file.toUri().toString());
            }
        };
        return inspect(source, options, maxNotes);
    }

    static OntologyValidationService.HealthFindings inspect(HealthStreamFacts.Source source, HealthScanOptions options, int maxNotes) {
        try {
            var facts = HealthStreamFacts.read(source, options, maxNotes);
            return HealthGraphScan.runStreaming(facts, null, options);
        } catch (HealthStreamFacts.TooBig e) {
            return settled("UNAVAILABLE", "SAVED_INPUT_LIMIT", options);
        } catch (QueryInterruptedException e) {
            return settled("NOT_RUN", HealthScanOptions.TIME_LIMIT, options);
        } catch (InvalidEscapeException e) {
            return settled("UNAVAILABLE", brokenEscape(e), options);
        } catch (org.eclipse.rdf4j.rio.RDFParseException e) {
            return settled("UNAVAILABLE", "SAVED_RDF_PARSE_ERROR", options);
        } catch (IOException | RuntimeException e) {
            return settled("UNAVAILABLE", "SAVED_GRAPH_UNAVAILABLE", options);
        }
    }

    private static OntologyValidationService.HealthFindings settled(String status, String reason, HealthScanOptions options) {
        return new OntologyValidationService.HealthFindings(List.of(), HealthGraphScan.ORDER.stream()
                .map(code -> options.picked(code) ? new HealthReportService.CheckResult(code, status, reason)
                        : new HealthReportService.CheckResult(code, "NOT_RUN", null)).toList());
    }
}
