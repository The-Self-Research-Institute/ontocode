package self.research.ontology.common.owl;

import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.helpers.XMLParserSettings;

public final class SafeRdfParsing {

    private SafeRdfParsing() {
    }

    public static RDFParser secure(RDFParser parser) {
        parser.getParserConfig().set(XMLParserSettings.SECURE_PROCESSING, true);
        parser.getParserConfig().set(XMLParserSettings.LOAD_EXTERNAL_DTD, false);
        parser.getParserConfig().set(XMLParserSettings.EXTERNAL_GENERAL_ENTITIES, false);
        parser.getParserConfig().set(XMLParserSettings.EXTERNAL_PARAMETER_ENTITIES, false);
        return parser;
    }
}
