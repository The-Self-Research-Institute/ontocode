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
    private static final int MAX_BYTES = 4 * 1024 * 1024;
    private static final int MAX_STATEMENTS = 50_000;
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

    OntologyValidationService.HealthFindings inspect(SavedFile file, int maxIssues, long maxBytes, int seconds) {
        return inspectFile(validation, file, maxIssues, maxBytes, seconds);
    }

    static OntologyValidationService.HealthFindings inspectFile(OntologyValidationService validation, SavedFile file,
                                                                int maxIssues, long maxBytes, int seconds) {
        long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(seconds);
        RDFFormat format = Rio.getParserFormatForFileName(file.path().getFileName().toString()).orElse(RDFFormat.RDFXML);
        if (!List.of(RDFFormat.RDFXML, RDFFormat.TURTLE, RDFFormat.NTRIPLES).contains(format)) {
            return unavailable("UNSUPPORTED_SAVED_FORMAT");
        }
        try (var stream = Files.newInputStream(file.path())) {
            byte[] source = stream.readNBytes(MAX_BYTES + 1);
            if (source.length > MAX_BYTES) return unavailable("SAVED_INPUT_LIMIT");
            var repository = new SailRepository(new MemoryStore());
            try (var conn = repository.getConnection()) {
                var context = SimpleValueFactory.getInstance().createIRI(GRAPH);
                var parser = SafeRdfParsing.secure(Rio.createParser(format));
                parser.setRDFHandler(new AbstractRDFHandler() {
                    private int count;

                    @Override
                    public void handleStatement(Statement statement) {
                        if (++count > MAX_STATEMENTS) throw new FileLimit();
                        if (System.nanoTime() >= deadline) throw new QueryInterruptedException("Health check deadline");
                        conn.add(statement, context);
                    }
                });
                conn.begin();
                parser.parse(new ByteArrayInputStream(source), file.path().toUri().toString());
                conn.commit();

                return validation.inspectGraph(maxIssues, maxBytes, deadline,
                        (query, timeout, rows, bytes) ->
                                GraphStatementOps.selectCapped(conn, query, List.of(GRAPH), timeout, rows, bytes));
            } finally {
                repository.shutDown();
            }
        } catch (FileLimit e) {
            return unavailable("SAVED_INPUT_LIMIT");
        } catch (QueryInterruptedException e) {
            return unavailable("DEADLINE");
        } catch (IOException | RuntimeException e) {
            return unavailable("SAVED_GRAPH_UNAVAILABLE");
        }
    }

    private static OntologyValidationService.HealthFindings unavailable(String reason) {
        return new OntologyValidationService.HealthFindings(List.of(), HealthReportService.CHECK_CODES.stream()
                .map(code -> new HealthReportService.CheckResult(code, "UNAVAILABLE", reason)).toList());
    }

    record SavedFile(Path path, String revision) {
    }

    private static final class FileLimit extends RuntimeException {
    }
}
