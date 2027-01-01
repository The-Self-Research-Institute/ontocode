package self.research.ontology.common.owl;

import org.eclipse.rdf4j.model.Statement;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFHandlerException;
import org.eclipse.rdf4j.rio.RDFParseException;
import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

final class ImportProbe {

    static final long CHECK_WAIT_MS = 3_000;
    static final long MAX_COUNTED = 5_000_000;
    private static final int MAX_ADDRESS_LENGTH = 2_000;
    private static final int MAX_IRI_LENGTH = 300;
    private static final Pattern WINDOWS_PATH = Pattern.compile("^[A-Za-z]:[\\\\/].*");

    private ImportProbe() {
    }

    private static final class Counter extends AbstractRDFHandler {
        private long statements;
        private String ontologyIri;
        private final Set<String> imports = new HashSet<>();

        @Override
        public void handleStatement(Statement statement) {
            statements++;
            if (ontologyIri == null && RDF.TYPE.equals(statement.getPredicate())
                    && OWL.ONTOLOGY.equals(statement.getObject()) && statement.getSubject().isIRI()) {
                ontologyIri = statement.getSubject().stringValue();
            }
            if (OWL.IMPORTS.equals(statement.getPredicate()) && imports.size() < 10_000) {
                imports.add(statement.getObject().stringValue());
            }
            if (statements >= MAX_COUNTED) {
                throw new RDFHandlerException("enough");
            }
        }
    }

    static ImportCheck check(ImportFetcher fetcher, String rawAddress) {
        String address = rawAddress == null ? "" : rawAddress.trim();
        if (address.isEmpty() || address.length() > MAX_ADDRESS_LENGTH
                || address.chars().anyMatch(Character::isWhitespace)) {
            return ImportCheck.of(ImportCheck.Status.INVALID);
        }
        if (WINDOWS_PATH.matcher(address).matches()) {
            return ImportCheck.of(ImportCheck.Status.LOCAL_FILE);
        }
        URI uri;
        try {
            uri = URI.create(address);
        } catch (IllegalArgumentException e) {
            return ImportCheck.of(ImportCheck.Status.INVALID);
        }
        String scheme = uri.getScheme() == null ? null : uri.getScheme().toLowerCase(Locale.ROOT);
        if (scheme == null || scheme.equals("file")) {
            return ImportCheck.of(ImportCheck.Status.LOCAL_FILE);
        }
        if (!scheme.equals("http") && !scheme.equals("https")) {
            return ImportCheck.of(ImportCheck.Status.NAME_ONLY);
        }
        if (uri.getHost() == null || uri.getUserInfo() != null) {
            return ImportCheck.of(ImportCheck.Status.INVALID);
        }
        ImportFetcher.Outcome outcome = fetcher.fetch(address, CHECK_WAIT_MS);
        if (outcome.file() == null) {
            return ImportCheck.of(statusOf(outcome.failure()), outcome.detail());
        }
        return inspect(outcome.file());
    }

    private static ImportCheck.Status statusOf(ImportFetcher.Failure failure) {
        return switch (failure) {
            case NOT_WEB -> ImportCheck.Status.NAME_ONLY;
            case NOT_ALLOWED -> ImportCheck.Status.NOT_ALLOWED;
            case BLOCKED -> ImportCheck.Status.BLOCKED;
            case TOO_LARGE -> ImportCheck.Status.TOO_LARGE;
            case BUSY -> ImportCheck.Status.BUSY;
            case UNREACHABLE -> ImportCheck.Status.UNREACHABLE;
        };
    }

    static ImportCheck inspect(Path file) {
        String head;
        try {
            head = head(file);
        } catch (IOException e) {
            return ImportCheck.of(ImportCheck.Status.UNREACHABLE, "The download could not be read");
        }
        String lower = head.toLowerCase(Locale.ROOT);
        if (lower.startsWith("<!doctype html") || lower.startsWith("<html")
                || (lower.contains("<html") && !lower.contains("rdf:rdf") && !lower.contains("<ontology"))) {
            return ImportCheck.of(ImportCheck.Status.NOT_ONTOLOGY, "The address returned a web page");
        }
        if (lower.startsWith("prefix(") || lower.startsWith("ontology(") || lower.startsWith("prefix:")
                || lower.startsWith("ontology:") || head.contains("<Ontology ") || head.contains("<Ontology>")) {
            return new ImportCheck(ImportCheck.Status.FOUND, null, -1, false, null, 0);
        }
        RDFFormat format = head.startsWith("{") || head.startsWith("[") ? RDFFormat.JSONLD
                : head.startsWith("<?xml") || head.startsWith("<rdf") || head.startsWith("<!") ? RDFFormat.RDFXML
                : RDFFormat.TURTLE;
        Counter counter = new Counter();
        RDFParser parser = SafeRdfParsing.checked(format);
        parser.setRDFHandler(counter);
        try (InputStream in = Files.newInputStream(file)) {
            parser.parse(in, "http://import.invalid/");
        } catch (RDFHandlerException e) {
            if (counter.statements < MAX_COUNTED) {
                return ImportCheck.of(ImportCheck.Status.NOT_ONTOLOGY, "The file isn't valid RDF");
            }
        } catch (InvalidEscapeException e) {
            return ImportCheck.of(ImportCheck.Status.NOT_ONTOLOGY,
                    "The file has a broken character escape (a wrong code after a backslash) on line " + e.getLineNumber());
        } catch (RDFParseException e) {
            String line = e.getLineNumber() > 0 ? " (line " + e.getLineNumber() + ")" : "";
            return ImportCheck.of(ImportCheck.Status.NOT_ONTOLOGY, "The file isn't valid RDF" + line);
        } catch (IOException | RuntimeException e) {
            return ImportCheck.of(ImportCheck.Status.NOT_ONTOLOGY, "The file isn't valid RDF");
        }
        if (counter.statements == 0) {
            return ImportCheck.of(ImportCheck.Status.NOT_ONTOLOGY, "The file contains no RDF statements");
        }
        String iri = counter.ontologyIri == null ? null
                : counter.ontologyIri.substring(0, Math.min(MAX_IRI_LENGTH, counter.ontologyIri.length()));
        return new ImportCheck(ImportCheck.Status.FOUND, null, counter.statements,
                counter.statements >= MAX_COUNTED, iri, counter.imports.size());
    }

    private static String head(Path file) throws IOException {
        byte[] buffer = new byte[4096];
        int read;
        try (InputStream in = Files.newInputStream(file)) {
            read = in.readNBytes(buffer, 0, buffer.length);
        }
        String text = new String(buffer, 0, Math.max(0, read), StandardCharsets.UTF_8);
        if (text.startsWith("﻿")) {
            text = text.substring(1);
        }
        return text.stripLeading();
    }
}
