package self.research.ontology.owlEditor.service;

import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.SAXException;

import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

final class OntologyCatalog {

    static final String FILE_NAME = "catalog-v001.xml";

    private OntologyCatalog() {
    }

    record Entry(String name, String uri) {
    }

    static List<Entry> entries(Path catalog) throws IOException {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setNamespaceAware(true);
            NodeList uris = factory.newDocumentBuilder().parse(catalog.toFile()).getElementsByTagNameNS("*", "uri");
            List<Entry> entries = new ArrayList<>();
            for (int i = 0; i < uris.getLength(); i++) {
                Element uri = (Element) uris.item(i);
                if (!uri.getAttribute("uri").isBlank()) {
                    entries.add(new Entry(uri.getAttribute("name"), uri.getAttribute("uri")));
                }
            }
            return entries;
        } catch (SAXException | ParserConfigurationException e) {
            throw new IOException(e.getMessage(), e);
        }
    }
}
