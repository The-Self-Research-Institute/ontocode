package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.query.QueryInterruptedException;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import self.research.ontology.common.owl.InvalidEscapeException;
import self.research.ontology.common.owl.SafeRdfParsing;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Component
@ConditionalOnProperty(name = "ontocode.desktop.owlapi-first", havingValue = "true")
class DesktopSavedHealthGraph {
    private static final String GRAPH = "urn:ontocode:health:saved";

    private final StorageManager storage;
    private final OntologyValidationService validation;

    DesktopSavedHealthGraph(StorageManager storage, OntologyValidationService validation) {
        this.storage = storage;
        this.validation = validation;
    }

    Optional<SavedFile> file(String projectId) {
        return storage.findCurrentOntology(projectId).flatMap(path -> {
            try {
                var info = Files.readAttributes(path, BasicFileAttributes.class);
                if (!info.isRegularFile()) return Optional.empty();
                String stamp = path.getFileName() + "|" + info.lastModifiedTime() + "|" + info.size()
                        + "|" + info.creationTime() + "|" + info.fileKey();
                return Optional.of(new SavedFile(path,
                        UUID.nameUUIDFromBytes(stamp.getBytes(StandardCharsets.UTF_8)).toString()));
            } catch (IOException e) {
                return Optional.empty();
            }
        });
    }

    OntologyValidationService.HealthFindings inspect(SavedFile file, HealthScanOptions options) {
        return inspectFile(validation, file, options);
    }

    static OntologyValidationService.HealthFindings inspectFile(OntologyValidationService validation, SavedFile file,
                                                                HealthScanOptions options) {
        return inspectFile(validation, file, options, HealthFileLimits.current(), HealthFileLimits.maxNotes());
    }

    static OntologyValidationService.HealthFindings inspectFile(OntologyValidationService validation, SavedFile file,
                                                                HealthScanOptions options, HealthFileLimits limits, int maxNotes) {
        long deadline = options.deadlineNanos();
        RDFFormat format = Rio.getParserFormatForFileName(file.path().getFileName().toString()).orElse(RDFFormat.RDFXML);
        if (!List.of(RDFFormat.RDFXML, RDFFormat.TURTLE, RDFFormat.NTRIPLES).contains(format)) {
            return unavailable("UNSUPPORTED_SAVED_FORMAT", options);
        }
        try {
            if (Files.size(file.path()) > limits.maxBytes()) {
                return HealthStreamScan.inspect(file.path(), format, options, maxNotes);
            }
        } catch (IOException e) {
            return unavailable("SAVED_GRAPH_UNAVAILABLE", options);
        }
        try (var stream = Files.newInputStream(file.path())) {
            byte[] source = stream.readNBytes(limits.maxBytes() + 1);
            if (source.length > limits.maxBytes()) return HealthStreamScan.inspect(file.path(), format, options, maxNotes);
            var repository = new SailRepository(new MemoryStore());
            try (var conn = repository.getConnection()) {
                var context = SimpleValueFactory.getInstance().createIRI(GRAPH);
                var parser = SafeRdfParsing.checked(format);
                parser.setRDFHandler(new AbstractRDFHandler() {
                    private int count;

                    @Override
                    public void handleStatement(Statement statement) {
                        if (++count > limits.maxStatements()) throw new FileLimit();
                        if (System.nanoTime() >= deadline) throw new QueryInterruptedException("Health check deadline");
                        conn.add(statement, context);
                    }
                });
                conn.begin();
                parser.parse(new ByteArrayInputStream(source), file.path().toUri().toString());
                conn.commit();

                return validation.inspectGraph(options,
                        (query, timeout, rows, bytes) ->
                                GraphStatementOps.selectCapped(conn, query, List.of(GRAPH), timeout, rows, bytes), null);
            } finally {
                repository.shutDown();
            }
        } catch (FileLimit e) {
            return HealthStreamScan.inspect(file.path(), format, options, maxNotes);
        } catch (QueryInterruptedException e) {
            return settled("NOT_RUN", HealthScanOptions.TIME_LIMIT, options);
        } catch (InvalidEscapeException e) {
            return unavailable(HealthStreamScan.brokenEscape(e), options);
        } catch (IOException | RuntimeException e) {
            return unavailable("SAVED_GRAPH_UNAVAILABLE", options);
        }
    }

    private static OntologyValidationService.HealthFindings unavailable(String reason, HealthScanOptions options) {
        return settled("UNAVAILABLE", reason, options);
    }

    private static OntologyValidationService.HealthFindings settled(String status, String reason, HealthScanOptions options) {
        return new OntologyValidationService.HealthFindings(List.of(), HealthGraphScan.ORDER.stream()
                .map(code -> options.picked(code) ? new HealthReportService.CheckResult(code, status, reason)
                        : new HealthReportService.CheckResult(code, "NOT_RUN", null)).toList());
    }

    record SavedFile(Path path, String revision) {
    }

    private static final class FileLimit extends RuntimeException {
    }
}
