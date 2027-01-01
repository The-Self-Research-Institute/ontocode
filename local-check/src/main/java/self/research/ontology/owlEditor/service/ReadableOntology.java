package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFParseException;
import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.RDFWriter;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;
import org.eclipse.rdf4j.rio.jsonld.JSONLDSettings;
import org.semanticweb.owlapi.formats.NTriplesDocumentFormat;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyCreationException;
import org.semanticweb.owlapi.model.OWLOntologyStorageException;
import self.research.ontology.owlEditor.util.SharedFileDocumentSource;

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

final class ReadableOntology implements AutoCloseable {

    private static final int HEAD_BYTES = 8_192;
    private static final List<String> OWL_ONLY = List.of(".ofn", ".omn", ".owx", ".obo");
    private static final Map<String, RDFFormat> CONVERTED = Map.of(".n3", RDFFormat.N3, ".nq", RDFFormat.NQUADS, ".trig", RDFFormat.TRIG,
            ".trix", RDFFormat.TRIX, ".jsonld", RDFFormat.JSONLD, ".rj", RDFFormat.RDFJSON);

    private final Path file;
    private final String head;
    private Path folder;
    private Path triples;
    private boolean loadsOriginal = true;

    private ReadableOntology(Path file) throws IOException {
        this.file = file;
        try (InputStream in = Files.newInputStream(file)) {
            String text = new String(in.readNBytes(HEAD_BYTES), StandardCharsets.UTF_8);
            this.head = (text.startsWith("\uFEFF") ? text.substring(1) : text).stripLeading();
        }
    }

    static ReadableOntology of(Path file) throws IOException {
        ReadableOntology readable = new ReadableOntology(file);
        try {
            readable.prepare();
            return readable;
        } catch (IOException | RuntimeException e) {
            readable.close();
            throw e;
        }
    }

    boolean converted() {
        return triples == null || !triples.equals(file);
    }

    boolean needsOntologyFirst() {
        return triples == null;
    }

    OWLOntology load(NearbyOntologies nearby) throws OWLOntologyCreationException {
        var manager = isObo() ? nearby.offlineOboManager() : nearby.offlineManager();
        return manager.loadOntologyFromOntologyDocument(SharedFileDocumentSource.of(loadsOriginal ? file : triples));
    }

    Path triples(OWLOntology ontology) throws IOException, OWLOntologyStorageException {
        if (triples == null) {
            Path target = temporary();
            try (OutputStream out = new BufferedOutputStream(Files.newOutputStream(target))) {
                ontology.saveOntology(new NTriplesDocumentFormat(), out);
            }
            triples = target;
        }
        return triples;
    }

    static Path triplesOf(ReadableOntology readable, Path original) throws IOException {
        if (!readable.needsOntologyFirst()) return readable.triples;
        try {
            return readable.triples(readable.load(NearbyOntologies.around(original)));
        } catch (OWLOntologyCreationException | OWLOntologyStorageException e) {
            throw new IOException(e.getMessage(), e);
        }
    }

    @Override
    public void close() throws IOException {
        if (folder == null) return;
        try (var files = Files.list(folder)) {
            for (Path each : files.toList()) Files.deleteIfExists(each);
        }
        Files.deleteIfExists(folder);
    }

    private void prepare() throws IOException {
        String ending = ending();
        RDFFormat format = CONVERTED.get(ending);
        if (format != null) {
            convert(format);
            loadsOriginal = false;
        } else if (OWL_ONLY.contains(ending) || isObo() || isOwlText()) {
            triples = null;
        } else if (isTurtle() && !Set.of(".ttl", ".nt").contains(ending)) {
            convert(RDFFormat.TURTLE);
        } else {
            triples = file;
        }
    }

    private void convert(RDFFormat format) throws IOException {
        Path target = temporary();
        RDFParser parser = Rio.createParser(format);
        if (format.equals(RDFFormat.JSONLD)) {
            parser.set(JSONLDSettings.SECURE_MODE, true);
            parser.set(JSONLDSettings.WHITELIST, Set.of());
        }
        try (InputStream in = Files.newInputStream(file); OutputStream out = new BufferedOutputStream(Files.newOutputStream(target))) {
            RDFWriter writer = Rio.createWriter(RDFFormat.NTRIPLES, out);
            writer.startRDF();
            parser.setRDFHandler(new AbstractRDFHandler() {
                @Override
                public void handleStatement(Statement statement) {
                    writer.handleStatement(statement);
                }
            });
            parser.parse(in, file.toUri().toString());
            writer.endRDF();
        } catch (RDFParseException e) {
            throw new Unreadable(e);
        }
        triples = target;
    }

    private Path temporary() throws IOException {
        if (folder == null) folder = Files.createTempDirectory("ontocode-check-");
        return folder.resolve("ontology.nt");
    }

    private String ending() {
        String name = file.getFileName().toString().toLowerCase(Locale.ROOT);
        return name.substring(Math.max(0, name.lastIndexOf('.')));
    }

    private boolean isObo() {
        return head.startsWith("format-version:") || ending().equals(".obo");
    }

    private boolean isOwlText() {
        return head.startsWith("Prefix(") || head.startsWith("Ontology(") || head.startsWith("Prefix:") || head.startsWith("Ontology:")
                || (head.contains("<Ontology") && !head.contains("rdf:RDF"));
    }

    private boolean isTurtle() {
        return !head.startsWith("<?xml") && !head.contains("<rdf:RDF") && (head.contains("@prefix") || head.contains("PREFIX "));
    }

    static final class Unreadable extends IOException {

        private static final long serialVersionUID = 1L;
        private final long line;

        Unreadable(RDFParseException cause) {
            super(cause.getMessage(), cause);
            this.line = cause.getLineNumber();
        }

        long line() {
            return line;
        }
    }
}
