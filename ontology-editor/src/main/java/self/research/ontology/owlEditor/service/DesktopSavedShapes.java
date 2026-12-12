package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import self.research.ontology.common.owl.SafeRdfParsing;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Component
@ConditionalOnProperty(name = "ontocode.desktop.owlapi-first", havingValue = "true")
public class DesktopSavedShapes {
    static final long SCAN_BYTES = 8L * 1024 * 1024;
    private static final String OWL_ONTOLOGY = "http://www.w3.org/2002/07/owl#Ontology";
    private static final String RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";

    public record Rules(boolean known, String text) {
        static Rules unknown() {
            return new Rules(false, null);
        }
    }

    private final DesktopSavedHealthGraph saved;

    DesktopSavedShapes(DesktopSavedHealthGraph saved) {
        this.saved = saved;
    }

    public Rules read(String projectId) {
        return saved.file(projectId).map(file -> read(file.path())).orElseGet(Rules::unknown);
    }

    static Rules read(Path file) {
        RDFFormat format = Rio.getParserFormatForFileName(file.getFileName().toString()).orElse(RDFFormat.RDFXML);
        if (!List.of(RDFFormat.RDFXML, RDFFormat.TURTLE, RDFFormat.NTRIPLES).contains(format)) return Rules.unknown();
        var texts = new HashSet<String>();
        Set<Resource> ontologies = new HashSet<>();
        var byOwner = new java.util.HashMap<Resource, String>();
        var parser = SafeRdfParsing.secure(Rio.createParser(format));
        parser.setRDFHandler(new AbstractRDFHandler() {
            @Override public void handleStatement(Statement row) {
                if (RDF_TYPE.equals(row.getPredicate().stringValue())
                        && OWL_ONTOLOGY.equals(row.getObject().stringValue())) {
                    ontologies.add(row.getSubject());
                } else if (HealthShaclTrial.SHAPES_PROPERTY.equals(row.getPredicate().stringValue())) {
                    if (!(row.getObject() instanceof Literal literal)) throw new IllegalStateException("not text");
                    byOwner.merge(row.getSubject(), literal.getLabel(), (a, b) -> {
                        throw new IllegalStateException("two rule texts");
                    });
                }
            }
        });
        try (InputStream in = new LimitedStream(Files.newInputStream(file), SCAN_BYTES)) {
            parser.parse(in, file.toUri().toString());
        } catch (IOException | RuntimeException e) {
            for (Resource owner : ontologies) if (byOwner.containsKey(owner)) texts.add(byOwner.get(owner));
            return e instanceof IOException && texts.size() == 1 ? new Rules(true, texts.iterator().next()) : Rules.unknown();
        }
        for (Resource owner : ontologies) if (byOwner.containsKey(owner)) texts.add(byOwner.get(owner));
        if (texts.size() > 1) return Rules.unknown();
        return new Rules(true, texts.isEmpty() ? null : texts.iterator().next());
    }

    static boolean differ(String saved, String edits) {
        return !normalise(saved).equals(normalise(edits));
    }

    static String normalise(String text) {
        return text == null ? "" : text.replace("\r\n", "\n").replace('\r', '\n').strip();
    }

    private static final class LimitedStream extends java.io.FilterInputStream {
        private long left;

        LimitedStream(InputStream in, long limit) {
            super(in);
            this.left = limit;
        }

        @Override public int read() throws IOException {
            if (left <= 0) throw new IOException("scan limit");
            int b = super.read();
            if (b >= 0) left--;
            return b;
        }

        @Override public int read(byte[] buffer, int off, int len) throws IOException {
            if (left <= 0) throw new IOException("scan limit");
            int n = super.read(buffer, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }
    }
}
