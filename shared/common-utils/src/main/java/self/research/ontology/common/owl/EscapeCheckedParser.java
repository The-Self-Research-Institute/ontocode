package self.research.ontology.common.owl;

import org.eclipse.rdf4j.model.ValueFactory;
import org.eclipse.rdf4j.rio.ParseErrorListener;
import org.eclipse.rdf4j.rio.ParseLocationListener;
import org.eclipse.rdf4j.rio.ParserConfig;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFHandler;
import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.RioSetting;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.util.Collection;

final class EscapeCheckedParser implements RDFParser {

    private final RDFParser parser;

    EscapeCheckedParser(RDFParser parser) {
        this.parser = parser;
    }

    @Override
    public void parse(InputStream in, String baseUri) throws IOException {
        parse(new InputStreamReader(in, StandardCharsets.UTF_8), baseUri);
    }

    @Override
    public void parse(Reader reader, String baseUri) throws IOException {
        parser.parse(new BufferedReader(new EscapeCheckReader(reader)), baseUri);
    }

    @Override
    public RDFFormat getRDFFormat() {
        return parser.getRDFFormat();
    }

    @Override
    public RDFParser setValueFactory(ValueFactory valueFactory) {
        parser.setValueFactory(valueFactory);
        return this;
    }

    @Override
    public RDFParser setRDFHandler(RDFHandler handler) {
        parser.setRDFHandler(handler);
        return this;
    }

    @Override
    public RDFParser setParseErrorListener(ParseErrorListener listener) {
        parser.setParseErrorListener(listener);
        return this;
    }

    @Override
    public RDFParser setParseLocationListener(ParseLocationListener listener) {
        parser.setParseLocationListener(listener);
        return this;
    }

    @Override
    public RDFParser setParserConfig(ParserConfig config) {
        parser.setParserConfig(config);
        return this;
    }

    @Override
    public ParserConfig getParserConfig() {
        return parser.getParserConfig();
    }

    @Override
    public Collection<RioSetting<?>> getSupportedSettings() {
        return parser.getSupportedSettings();
    }

    @Override
    public <T> RDFParser set(RioSetting<T> setting, T value) {
        parser.set(setting, value);
        return this;
    }

    @Override
    public void setPreserveBNodeIDs(boolean preserve) {
        parser.setPreserveBNodeIDs(preserve);
    }
}
