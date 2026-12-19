package self.research.ontology.owlEditor.util;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFHandlerException;
import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;
import org.eclipse.rdf4j.rio.helpers.BasicParserSettings;

import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;
import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.PushbackInputStream;
import java.io.PushbackReader;
import java.io.Reader;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;

final class NamespaceDeclarationScan {

    private static final String NO_BASE = "http://no-base.ontocode.invalid/";
    private static final int SNIFF_BYTES = 65536;

    private static final class InvalidFound extends RuntimeException {
        InvalidFound() {
            super(null, null, false, false);
        }
    }

    private NamespaceDeclarationScan() {
    }

    static boolean declaresInvalidNamespace(Path file) throws IOException {
        try (InputStream raw = new BufferedInputStream(Files.newInputStream(file))) {
            PushbackInputStream in = new PushbackInputStream(raw, SNIFF_BYTES);
            byte[] head = in.readNBytes(SNIFF_BYTES);
            in.unread(head);
            Charset charset = charset(head);
            String text = stripBom(new String(head, charset)).stripLeading().toLowerCase(Locale.ROOT);
            return looksLikeXml(text)
                    ? xmlDeclaresInvalid(in, charset)
                    : turtleDeclaresInvalid(in, charset);
        }
    }

    private static String stripBom(String text) {
        return text.startsWith("\uFEFF") ? text.substring(1) : text;
    }

    private static boolean looksLikeXml(String text) {
        if (text.startsWith("<?") || text.startsWith("<!") || text.startsWith("<rdf:rdf") || text.startsWith("<rdf ")) {
            return true;
        }
        if (!text.startsWith("<")) {
            return false;
        }
        int end = text.indexOf('>');
        String firstTag = end < 0 ? text : text.substring(0, end);
        return firstTag.contains("xmlns") && firstTag.matches("(?s)<[^\\s<>]+\\s.*");
    }

    private static Charset charset(byte[] head) {
        if (head.length >= 2 && (head[0] & 0xFF) == 0xFE && (head[1] & 0xFF) == 0xFF) {
            return StandardCharsets.UTF_16BE;
        }
        if (head.length >= 2 && (head[0] & 0xFF) == 0xFF && (head[1] & 0xFF) == 0xFE) {
            return StandardCharsets.UTF_16LE;
        }
        return StandardCharsets.UTF_8;
    }

    private static Reader withoutBom(Reader source) throws IOException {
        PushbackReader reader = new PushbackReader(source, 1);
        int first = reader.read();
        if (first != -1 && first != 0xFEFF) {
            reader.unread(first);
        }
        return reader;
    }

    private static boolean turtleDeclaresInvalid(InputStream in, Charset charset) throws IOException {
        RDFParser parser = Rio.createParser(RDFFormat.TURTLE);
        parser.getParserConfig().set(BasicParserSettings.VERIFY_URI_SYNTAX, false);
        parser.getParserConfig().set(BasicParserSettings.VERIFY_RELATIVE_URIS, false);
        parser.getParserConfig().set(BasicParserSettings.VERIFY_DATATYPE_VALUES, false);
        parser.getParserConfig().set(BasicParserSettings.VERIFY_LANGUAGE_TAGS, false);
        parser.getParserConfig().set(BasicParserSettings.FAIL_ON_UNKNOWN_DATATYPES, false);
        parser.getParserConfig().set(BasicParserSettings.FAIL_ON_UNKNOWN_LANGUAGES, false);
        parser.getParserConfig().set(BasicParserSettings.PRESERVE_BNODE_IDS, true);
        parser.setRDFHandler(new AbstractRDFHandler() {
            @Override
            public void handleNamespace(String prefix, String uri) throws RDFHandlerException {
                if (uri.startsWith(NO_BASE) || !NamespaceValidator.isValid(prefix, uri)) {
                    throw new InvalidFound();
                }
            }
        });
        try (Reader reader = withoutBom(new InputStreamReader(in, charset))) {
            parser.parse(reader, NO_BASE);
            return false;
        } catch (InvalidFound found) {
            return true;
        } catch (RuntimeException e) {
            return e.getCause() instanceof InvalidFound;
        }
    }

    private static boolean xmlDeclaresInvalid(InputStream in, Charset charset) throws IOException {
        XMLInputFactory factory = XMLInputFactory.newFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        XMLStreamReader xml = null;
        try (Reader reader = withoutBom(new InputStreamReader(in, charset))) {
            xml = factory.createXMLStreamReader(reader);
            while (xml.hasNext()) {
                if (xml.next() == XMLStreamConstants.START_ELEMENT && elementDeclaresInvalid(xml)) {
                    return true;
                }
            }
            return false;
        } catch (XMLStreamException e) {
            return false;
        } finally {
            if (xml != null) {
                try {
                    xml.close();
                } catch (XMLStreamException ignored) {
                    return false;
                }
            }
        }
    }

    private static boolean elementDeclaresInvalid(XMLStreamReader xml) {
        for (int i = 0; i < xml.getNamespaceCount(); i++) {
            String prefix = xml.getNamespacePrefix(i) == null ? "" : xml.getNamespacePrefix(i);
            String uri = xml.getNamespaceURI(i);
            if (uri != null && !uri.isEmpty() && !NamespaceValidator.isValid(prefix, uri)) {
                return true;
            }
        }
        return false;
    }
}
