package self.research.ontology.reasoner.service;

import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

final class W3cOwlSuite {

    static final String RESOURCES = "/w3c/owl2/";

    private static final String SHA_256 = "5383f1ddf4cf2f03703a2f886f41d4e5bc375633a1cfa94a03254fd89330f8bb";

    private static final String TEST = "http://www.w3.org/2007/OWL/testOntology#";
    private static final String RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    private static final String OWL = "http://www.w3.org/2002/07/owl#";

    record Source(String text, boolean functional) {
    }

    record Case(String iri, String identifier, String status, Set<String> types, Set<String> semantics,
                Set<String> species, Set<String> profiles, Set<String> deniedProfiles,
                Source premise, Source conclusion, Source nonConclusion) {

        boolean approved() {
            return "Approved".equals(status);
        }

        boolean directDl() {
            return semantics.contains("DIRECT") && species.contains("DL");
        }

        List<Source> inputs() {
            List<Source> inputs = new ArrayList<>();
            for (Source source : new Source[] {premise, conclusion, nonConclusion}) {
                if (source != null) {
                    inputs.add(source);
                }
            }
            return inputs;
        }
    }

    record Imported(String location, Source source) {
    }

    private final List<Case> cases = new ArrayList<>();
    private final Map<String, Imported> imported = new HashMap<>();

    private W3cOwlSuite() {
    }

    static W3cOwlSuite read() throws Exception {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newDefaultNSInstance();
        factory.setAttribute("jdk.xml.entityExpansionLimit", "100000");
        factory.setAttribute("jdk.xml.totalEntitySizeLimit", "50000000");
        factory.setAttribute("jdk.xml.maxGeneralEntitySizeLimit", "50000000");
        byte[] content;
        try (InputStream in = W3cOwlSuite.class.getResourceAsStream(RESOURCES + "all.rdf")) {
            content = in.readAllBytes();
        }
        String hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content));
        if (!SHA_256.equals(hash)) {
            throw new IllegalStateException("all.rdf is not the file described in SOURCE.txt, its SHA-256 is " + hash);
        }
        Document document = factory.newDocumentBuilder().parse(new ByteArrayInputStream(content));
        W3cOwlSuite suite = new W3cOwlSuite();
        Map<String, Set<String>> denied = new HashMap<>();
        List<Element> tests = new ArrayList<>();
        for (Element element : children(document.getDocumentElement())) {
            if (TEST.equals(element.getNamespaceURI()) && "TestCase".equals(element.getLocalName())) {
                tests.add(element);
            } else if ("NegativePropertyAssertion".equals(element.getLocalName())) {
                denied.computeIfAbsent(resource(element, OWL, "sourceIndividual"), key -> new TreeSet<>())
                        .add(local(resource(element, OWL, "targetIndividual")));
            } else if ("Thing".equals(element.getLocalName())) {
                suite.imported.put(element.getAttributeNS(RDF, "about"), new Imported(
                        resource(element, TEST, "importedOntologyIRI"), source(element, "InputOntology")));
            }
        }
        for (Element test : tests) {
            suite.cases.add(readCase(test, denied));
        }
        return suite;
    }

    private static Case readCase(Element test, Map<String, Set<String>> denied) {
        String iri = test.getAttributeNS(RDF, "about");
        Set<String> profiles = new TreeSet<>(resources(test, TEST, "profile"));
        Set<String> species = resources(test, TEST, "species");
        if (species.contains("DL")) {
            profiles.add("DL");
        }
        Set<String> deniedProfiles = new TreeSet<>(denied.getOrDefault(iri, Set.of()));
        deniedProfiles.retainAll(Set.of("DL", "EL", "QL", "RL"));
        return new Case(iri, text(test, "identifier"),
                resources(test, TEST, "status").stream().findFirst().orElse("None"),
                resources(test, RDF, "type"), resources(test, TEST, "semantics"), species, profiles, deniedProfiles,
                source(test, "PremiseOntology"), source(test, "ConclusionOntology"),
                source(test, "NonConclusionOntology"));
    }

    private static Source source(Element owner, String kind) {
        String rdfXml = text(owner, "rdfXml" + kind);
        String functional = text(owner, "fs" + kind);
        boolean rdfIsNormative = resources(owner, TEST, "normativeSyntax").contains("RDFXML");
        if (rdfXml != null && (rdfIsNormative || functional == null)) {
            return new Source(rdfXml, false);
        }
        return functional == null ? null : new Source(functional, true);
    }

    List<Case> cases() {
        return cases;
    }

    Collection<Imported> imported() {
        return imported.values();
    }

    private static List<Element> children(Element parent) {
        List<Element> children = new ArrayList<>();
        for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
            if (node instanceof Element element) {
                children.add(element);
            }
        }
        return children;
    }

    private static String text(Element owner, String name) {
        return children(owner).stream().filter(child -> name.equals(child.getLocalName()))
                .map(Element::getTextContent).findFirst().orElse(null);
    }

    private static Set<String> resources(Element owner, String namespace, String name) {
        Set<String> values = new LinkedHashSet<>();
        for (Element child : children(owner)) {
            if (namespace.equals(child.getNamespaceURI()) && name.equals(child.getLocalName())) {
                values.add(local(child.getAttributeNS(RDF, "resource")));
            }
        }
        return values;
    }

    private static String resource(Element owner, String namespace, String name) {
        return children(owner).stream()
                .filter(child -> namespace.equals(child.getNamespaceURI()) && name.equals(child.getLocalName()))
                .map(child -> child.getAttributeNS(RDF, "resource")).findFirst().orElse(null);
    }

    private static String local(String iri) {
        return iri.substring(iri.indexOf('#') + 1);
    }
}
