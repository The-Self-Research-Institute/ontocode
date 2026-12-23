package self.research.ontology.common.owl;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.XMLParserSettings;

import java.util.Set;

public final class SafeRdfParsing {

    private static final Set<RDFFormat> BACKSLASH_ESCAPES =
            Set.of(RDFFormat.TURTLE, RDFFormat.TRIG, RDFFormat.NTRIPLES, RDFFormat.NQUADS);

    private SafeRdfParsing() {
    }

    public static RDFParser checked(RDFFormat format) {
        RDFParser parser = secure(Rio.createParser(format));
        return BACKSLASH_ESCAPES.contains(format) ? new EscapeCheckedParser(parser) : parser;
    }

    public static RDFParser secure(RDFParser parser) {
        parser.getParserConfig().set(XMLParserSettings.SECURE_PROCESSING, true);
        parser.getParserConfig().set(XMLParserSettings.LOAD_EXTERNAL_DTD, false);
        parser.getParserConfig().set(XMLParserSettings.EXTERNAL_GENERAL_ENTITIES, false);
        parser.getParserConfig().set(XMLParserSettings.EXTERNAL_PARAMETER_ENTITIES, false);
        return parser;
    }
}
