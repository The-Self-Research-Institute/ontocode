package self.research.ontology.owlEditor.w3c;

import org.apache.jena.rdf.model.Model;
import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.rdf.model.Property;
import org.apache.jena.rdf.model.RDFList;
import org.apache.jena.rdf.model.RDFNode;
import org.apache.jena.rdf.model.Resource;
import org.apache.jena.rdf.model.ResourceFactory;
import org.apache.jena.rdf.model.Statement;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.apache.jena.vocabulary.RDF;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

public final class W3cManifest {

    public static final String MF = "http://www.w3.org/2001/sw/DataAccess/tests/test-manifest#";

    public record Entry(String folder, String name, String type, String actionIri, Path action, Path result) {
        public String key() {
            return folder + "/" + name;
        }
    }

    private W3cManifest() {
    }

    public static List<Entry> read(Path root, String folder, String rootIri, Set<String> types) {
        String base = rootIri + folder + "/";
        Model model = model(root.resolve(folder).resolve("manifest.ttl"), base + "manifest.ttl");
        List<Entry> entries = new ArrayList<>();
        Resource manifest = model.listSubjectsWithProperty(RDF.type, model.createResource(MF + "Manifest")).next();
        List<Resource> tests = manifest.getProperty(mf("entries")).getObject().as(RDFList.class).asJavaList().stream()
                .map(RDFNode::asResource).toList();
        Map<String, Long> names = tests.stream().collect(Collectors.groupingBy(W3cManifest::name, Collectors.counting()));
        for (Resource test : tests) {
            String type = localName(test.getPropertyResourceValue(RDF.type).getURI());
            if (!types.contains(type)) {
                continue;
            }
            String name = names.get(name(test)) == 1 ? name(test) : localName(test.getURI());
            String action = test.getProperty(mf("action")).getResource().getURI();
            Statement result = test.getProperty(mf("result"));
            entries.add(new Entry(folder, name, type, action, file(root, rootIri, action),
                    result == null ? null : file(root, rootIri, result.getResource().getURI())));
        }
        return entries;
    }

    public static Model model(Path file, String base) {
        Model model = ModelFactory.createDefaultModel();
        RDFParser.create().source(file).lang(Lang.TURTLE).base(base).parse(model);
        return model;
    }

    public static Property mf(String name) {
        return ResourceFactory.createProperty(MF, name);
    }

    public static Path file(Path root, String rootIri, String iri) {
        if (!iri.startsWith(rootIri)) {
            throw new IllegalStateException("Not a vendored file: " + iri);
        }
        Path file = root.resolve(iri.substring(rootIri.length()));
        if (!Files.isRegularFile(file)) {
            throw new IllegalStateException("Missing vendored file: " + file);
        }
        return file;
    }

    private static String name(Resource test) {
        return test.getProperty(mf("name")).getString();
    }

    private static String localName(String iri) {
        return iri.substring(iri.indexOf('#') + 1);
    }
}
