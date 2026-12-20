package self.research.ontology.owlEditor.util;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Pattern;
import org.semanticweb.owlapi.model.OWLDocumentFormat;
import org.semanticweb.owlapi.formats.OBODocumentFormat;

public final class OwlDocumentGate {

    private static final Pattern OBO_HEADER =
            Pattern.compile("(?m)^\\s*(format-version|ontology|data-version|date|saved-by|default-namespace)\\s*:");
    private static final int HEAD_BYTES = 65536;

    private OwlDocumentGate() {
    }

    public static boolean isFalseOboFallback(OWLDocumentFormat format, Path file) throws IOException {
        if (!(format instanceof OBODocumentFormat)) {
            return false;
        }
        try (var in = Files.newInputStream(file)) {
            String head = new String(in.readNBytes(HEAD_BYTES), StandardCharsets.UTF_8);
            return !OBO_HEADER.matcher(head).find();
        }
    }
}
