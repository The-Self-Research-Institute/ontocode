package self.research.ontology.owlEditor.w3c;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;

public final class W3cFiles {

    private W3cFiles() {
    }

    public static Path directory(String suiteFolder) {
        URL url = W3cFiles.class.getResource("/w3c/" + suiteFolder);
        if (url == null) {
            throw new IllegalStateException("Missing test resources: w3c/" + suiteFolder);
        }
        try {
            return Path.of(url.toURI());
        } catch (URISyntaxException e) {
            throw new IllegalStateException(e);
        }
    }

    public static String text(Path file) {
        try {
            return Files.readString(file, StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    static Map<String, String> table(Path file) {
        Map<String, String> rows = new LinkedHashMap<>();
        if (!Files.exists(file)) {
            return rows;
        }
        for (String line : text(file).lines().toList()) {
            if (line.isBlank() || line.startsWith("#")) {
                continue;
            }
            String[] cells = line.split("\t", 2);
            if (cells.length != 2 || cells[1].isBlank()) {
                throw new IllegalStateException("No reason given in " + file.getFileName() + ": " + line);
            }
            if (rows.put(cells[0], cells[1].strip()) != null) {
                throw new IllegalStateException("Listed twice in " + file.getFileName() + ": " + cells[0]);
            }
        }
        return rows;
    }
}
