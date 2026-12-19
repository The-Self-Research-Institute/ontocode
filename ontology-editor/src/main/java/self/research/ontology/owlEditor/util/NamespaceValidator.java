package self.research.ontology.owlEditor.util;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;
import org.eclipse.rdf4j.common.net.ParsedIRI;

public final class NamespaceValidator {

    private static final Pattern PREFIX_NAME = Pattern.compile("[\\p{L}_][\\p{L}\\p{N}\\p{M}_.\\-\u00B7]*|");
    private static final Pattern BAD_PERCENT = Pattern.compile("%(?![0-9A-Fa-f]{2})");
    private static final Pattern FORBIDDEN = Pattern.compile("[\\x00-\\x20<>\"{}|\\\\^`\\x7F]");

    private NamespaceValidator() {
    }

    public static boolean isValidPrefix(String prefix) {
        return prefix != null && PREFIX_NAME.matcher(prefix).matches() && !prefix.endsWith(".");
    }

    public static boolean isValidNamespaceIri(String iri) {
        if (iri == null || iri.isBlank() || FORBIDDEN.matcher(iri).find() || BAD_PERCENT.matcher(iri).find()) {
            return false;
        }
        try {
            return ParsedIRI.create(iri).isAbsolute();
        } catch (RuntimeException e) {
            return false;
        }
    }

    public static String requireValid(String prefix, String iri) {
        if (!isValid(prefix, iri)) {
            throw new IllegalArgumentException("The prefix name or namespace IRI is not valid.");
        }
        return iri;
    }

    public static boolean isValid(String prefix, String iri) {
        return isValidPrefix(prefix) && isValidNamespaceIri(iri);
    }

    public static boolean headDeclaresInvalidNamespace(java.nio.file.Path file) throws java.io.IOException {
        return NamespaceDeclarationScan.declaresInvalidNamespace(file);
    }

    public static Map<String, String> validOnly(Map<String, String> namespaces) {
        Map<String, String> kept = new LinkedHashMap<>();
        namespaces.forEach((prefix, iri) -> {
            if (isValid(prefix, iri)) {
                kept.put(prefix, iri);
            }
        });
        return kept;
    }
}
