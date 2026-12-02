package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.manchestersyntax.renderer.ParserException;
import org.semanticweb.owlapi.util.BidirectionalShortFormProvider;

import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

final class ManchesterParseErrors {

    private static final Pattern NAME = Pattern.compile("[\\p{L}_][\\p{L}\\p{N}_.\\-]*");
    private static final Set<String> KEYWORDS = Set.of("and", "or", "not", "some", "only", "value", "min", "max",
            "exactly", "self", "that", "inverse");

    private ManchesterParseErrors() {
    }

    static IllegalArgumentException explain(ParserException e, BidirectionalShortFormProvider names, boolean draft) {
        String token = e.getCurrentToken();
        if (token == null || !NAME.matcher(token).matches() || KEYWORDS.contains(token.toLowerCase(Locale.ROOT))
                || !names.getEntities(token).isEmpty()) {
            return new IllegalArgumentException(e.getMessage(), e);
        }
        String suggestion = names.getShortForms().stream()
                .filter(candidate -> candidate.equalsIgnoreCase(token))
                .findFirst()
                .map(candidate -> " Did you mean '" + candidate + "'?")
                .orElse("");
        String where = draft
                ? "'" + token + "' isn't in your draft. If it was added to the public ontology after your draft started, "
                        + "include the latest changes or switch off Draft Mode."
                : "'" + token + "' isn't a class, property or individual in this ontology.";
        return new IllegalArgumentException(where + suggestion, e);
    }
}
