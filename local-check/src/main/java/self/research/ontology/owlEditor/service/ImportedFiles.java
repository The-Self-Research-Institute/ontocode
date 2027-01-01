package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.model.OWLOntologyCreationException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;

record ImportedFiles(List<Path> found, List<String> missing) {

    private static final Pattern IMPORT = Pattern.compile("(?i)\\bimports\\b|\\bimport\\s*[(:>]");
    private static final ImportedFiles NONE = new ImportedFiles(List.of(), List.of());

    static ImportedFiles of(ReadableOntology readable, CheckedCopy copy) throws IOException {
        if (!mentionsImports(copy.file())) return NONE;
        NearbyOntologies nearby = NearbyOntologies.around(copy.original());
        try {
            readable.load(nearby);
        } catch (OWLOntologyCreationException | RuntimeException e) {
            System.err.println("Imports of " + copy.original().getFileName() + " could not be read: " + e.getMessage());
            return NONE;
        }
        Path own = copy.original().toAbsolutePath().normalize();
        return new ImportedFiles(nearby.used().stream().map(Path::of).filter(file -> !file.toAbsolutePath().normalize().equals(own)).toList(),
                nearby.missing().stream().filter(name -> !StandardWords.isStandard(name)).toList());
    }

    private static boolean mentionsImports(Path file) throws IOException {
        return IMPORT.matcher(new String(Files.readAllBytes(file), StandardCharsets.UTF_8)).find();
    }
}
