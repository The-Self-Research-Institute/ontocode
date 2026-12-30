package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.dlsyntax.parser.DLSyntaxOWLParserFactory;
import org.semanticweb.owlapi.krss2.parser.KRSS2OWLParserFactory;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntologyIRIMapper;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.semanticweb.owlapi.oboformat.OBOFormatOWLAPIParserFactory;
import self.research.ontology.owlEditor.util.OWLFormatConverter;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

final class NearbyOntologies {

    private static final int MAX_FILES = 500;
    private static final int HEAD_BYTES = 65_536;
    private static final Set<String> ENDINGS = Set.of(".ttl", ".turtle", ".owl", ".owx", ".ofn", ".omn", ".rdf", ".rdfs", ".nt");
    private static final List<Pattern> NAMES = List.of(
            Pattern.compile("<([^>]+)>\\s+(?:a|rdf:type)\\s+owl:Ontology"),
            Pattern.compile("<owl:Ontology[^>]*rdf:about=\"([^\"]+)\""),
            Pattern.compile("<([^>\\s]+)>\\s+<http://www\\.w3\\.org/1999/02/22-rdf-syntax-ns#type>\\s+<http://www\\.w3\\.org/2002/07/owl#Ontology>"),
            Pattern.compile("(?m)^\\s*Ontology\\s*[:(]\\s*<([^>]+)>"),
            Pattern.compile("<Ontology[^>]*ontologyIRI=\"([^\"]+)\""));
    private static final Set<Class<?>> GUESSING_PARSERS = Set.of(OBOFormatOWLAPIParserFactory.class,
            DLSyntaxOWLParserFactory.class, KRSS2OWLParserFactory.class);
    private static final IRI NOT_HERE = IRI.create("file:///intentionally-missing-import");
    private static final Pattern WITH_SCHEME = Pattern.compile("(?i)[a-z][a-z0-9+.-]+:.*");

    private final Map<String, Path> files = new HashMap<>();
    private final Set<String> used = new LinkedHashSet<>();
    private final Set<String> missing = new LinkedHashSet<>();

    static NearbyOntologies around(Path file) {
        NearbyOntologies nearby = new NearbyOntologies();
        Path folder = file.toAbsolutePath().getParent();
        if (folder == null) return nearby;
        nearby.readQuietly(file, () -> nearby.readCatalog(folder));
        nearby.readQuietly(file, () -> nearby.readFolder(folder));
        return nearby;
    }

    List<String> used() {
        return List.copyOf(used);
    }

    List<String> missing() {
        return List.copyOf(missing);
    }

    boolean foundEverything() {
        return !used.isEmpty() && missing.isEmpty();
    }

    OWLOntologyManager offlineOboManager() {
        OWLOntologyManager manager = offlineManager();
        manager.getOntologyParsers().set(Set.of(new OBOFormatOWLAPIParserFactory()));
        return manager;
    }

    OWLOntologyManager offlineManager() {
        OWLOntologyManager manager = OWLFormatConverter.createManagerWithSilentImports();
        manager.getIRIMappers().clear();
        manager.getIRIMappers().add((OWLOntologyIRIMapper) this::locate);
        var parsers = StreamSupport.stream(manager.getOntologyParsers().spliterator(), false)
                .filter(parser -> !GUESSING_PARSERS.contains(parser.getClass())).collect(Collectors.toSet());
        manager.getOntologyParsers().set(parsers);
        return manager;
    }

    private IRI locate(IRI iri) {
        Path file = files.get(iri.toString());
        if (file == null) {
            missing.add(iri.toString());
            return NOT_HERE;
        }
        used.add(file.toString());
        return IRI.create(file.toUri());
    }

    private interface Reading {
        void run() throws IOException;
    }

    private void readQuietly(Path file, Reading reading) {
        try {
            reading.run();
        } catch (IOException | UncheckedIOException e) {
            System.err.println("Files next to " + file.getFileName() + " could not all be read: " + e.getMessage());
        }
    }

    private void readCatalog(Path folder) throws IOException {
        for (Path at = folder; at != null; at = at.getParent()) {
            Path catalog = at.resolve(OntologyCatalog.FILE_NAME);
            if (!Files.isRegularFile(catalog)) continue;
            for (OntologyCatalog.Entry entry : OntologyCatalog.entries(catalog)) {
                Path target = resolve(at, entry.uri());
                if (target != null && Files.isRegularFile(target)) files.putIfAbsent(entry.name(), target);
            }
            return;
        }
    }

    private void readFolder(Path folder) throws IOException {
        List<Path> candidates;
        try (var listed = Files.list(folder)) {
            candidates = listed.filter(NearbyOntologies::isOntologyFile).limit(MAX_FILES).toList();
        }
        for (Path file : candidates) {
            String head = head(file);
            for (Pattern name : NAMES) {
                Matcher found = name.matcher(head);
                if (found.find()) files.putIfAbsent(found.group(1), file);
            }
        }
    }

    private static boolean isOntologyFile(Path file) {
        String name = file.toString().toLowerCase(Locale.ROOT);
        return ENDINGS.stream().anyMatch(name::endsWith);
    }

    private static String head(Path file) {
        try (InputStream in = Files.newInputStream(file)) {
            return new String(in.readNBytes(HEAD_BYTES), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "";
        }
    }

    static Path resolve(Path folder, String reference) {
        try {
            if (WITH_SCHEME.matcher(reference).matches()) return resolveUri(folder, reference);
            Path target = onSameComputer(folder, folder.resolve(reference));
            if (target == null || !reference.contains("%") || Files.isRegularFile(target)) return target;
            String decoded = URLDecoder.decode(reference.replace("+", "%2B"), StandardCharsets.UTF_8);
            return onSameComputer(folder, folder.resolve(decoded));
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static Path resolveUri(Path folder, String reference) {
        if (!reference.regionMatches(true, 0, "file:", 0, 5)) return null;
        URI uri = URI.create(reference.replace(" ", "%20"));
        return uri.isOpaque() ? resolve(folder, reference.substring(5)) : onSameComputer(folder, Path.of(uri));
    }

    private static Path onSameComputer(Path folder, Path file) {
        Path target = file.toAbsolutePath().normalize();
        Path root = target.getRoot();
        boolean network = root != null && root.toString().startsWith("\\\\");
        return network && !root.equals(folder.toAbsolutePath().getRoot()) ? null : target;
    }
}
