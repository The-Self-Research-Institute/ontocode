package self.research.ontology.owlEditor.service;

import lombok.extern.slf4j.Slf4j;
import org.semanticweb.owlapi.model.OWLDocumentFormat;
import org.semanticweb.owlapi.model.OWLOntology;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

@Slf4j
public final class SpooledOwlExport {

    private SpooledOwlExport() {
    }

    public static Optional<StreamingResponseBody> of(OWLOntology ontology, OWLDocumentFormat format) {
        Path spool = null;
        try {
            spool = Files.createTempFile("ontocode-export", ".rdf");
            try (OutputStream out = Files.newOutputStream(spool)) {
                ontology.getOWLOntologyManager().saveOntology(ontology, format, out);
            }
            return Optional.of(replay(spool));
        } catch (Exception | StackOverflowError e) {
            log.warn("[InternalReasoning] The in-memory ontology could not be exported as {}: {}",
                    format.getKey(), e.getClass().getSimpleName() + " " + e.getMessage());
            discard(spool);
            return Optional.empty();
        }
    }

    private static StreamingResponseBody replay(Path spool) {
        return out -> {
            try (InputStream in = Files.newInputStream(spool)) {
                in.transferTo(out);
            } finally {
                discard(spool);
            }
        };
    }

    private static void discard(Path spool) {
        if (spool == null) {
            return;
        }
        try {
            Files.deleteIfExists(spool);
        } catch (IOException e) {
            spool.toFile().deleteOnExit();
        }
    }
}
