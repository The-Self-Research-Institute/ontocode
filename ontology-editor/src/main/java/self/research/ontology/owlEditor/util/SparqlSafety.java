package self.research.ontology.owlEditor.util;

public final class SparqlSafety {

    private SparqlSafety() {
    }

    public static boolean isSafeIri(String iri) {
        return iri != null && !iri.isBlank() && firstUnsafe(iri) < 0;
    }

    private static int firstUnsafe(String iri) {
        for (int i = 0; i < iri.length(); i++) {
            char c = iri.charAt(i);
            if (c <= 0x20 || "<>\"{}|^`\\".indexOf(c) >= 0) {
                return i;
            }
        }
        return -1;
    }

    public static String safeIri(String iri) {
        if (iri == null || iri.isBlank()) {
            throw new IllegalArgumentException("IRI must not be blank");
        }
        int unsafe = firstUnsafe(iri);
        if (unsafe >= 0) {
            throw new IllegalArgumentException("Invalid character in IRI at position " + unsafe + " (char=" + (int) iri.charAt(unsafe) + ")");
        }
        return iri;
    }
}
