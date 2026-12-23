package self.research.ontology.common.owl;

import org.eclipse.rdf4j.rio.RDFParseException;

public final class InvalidEscapeException extends RDFParseException {

    InvalidEscapeException(long line) {
        super("Broken character escape", line, -1);
    }
}
