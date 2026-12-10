package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.graph.Node;
import org.apache.jena.graph.NodeFactory;
import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HealthShapeNamesTest {

    private static final String HEAD = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n@prefix ex: <urn:fixture:> .\n"
            + "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n";

    private static Graph graph(String body) {
        var model = ModelFactory.createDefaultModel();
        RDFParser.fromString(HEAD + body, Lang.TURTLE).parse(model);
        return model.getGraph();
    }

    private static Node iri(String name) {
        return NodeFactory.createURI("urn:fixture:" + name);
    }

    @Test
    void aLabelWinsOverTheIriName() {
        assertEquals("Pizza rules", HealthShapeNames.name(graph("ex:S rdfs:label \"Pizza rules\" ."), iri("S")));
    }

    @Test
    void withoutALabelTheEndOfTheIriIsUsed() {
        assertEquals("S", HealthShapeNames.name(graph("ex:S a sh:NodeShape ."), iri("S")));
        assertEquals("Shape", HealthShapeNames.local("http://example.org/ns#Shape"));
        assertEquals("Shape", HealthShapeNames.local("http://example.org/ns/Shape"));
    }

    @Test
    void aBlankShapeIsNamedAfterItsPathOrCalledAShape() {
        var model = ModelFactory.createDefaultModel();
        RDFParser.fromString(HEAD + "ex:S sh:property [ sh:path ex:name ] , [ sh:minCount 1 ] .", Lang.TURTLE).parse(model);
        Graph g = model.getGraph();
        var blanks = g.find(iri("S"), NodeFactory.createURI("http://www.w3.org/ns/shacl#property"), Node.ANY).mapWith(t -> t.getObject()).toList();
        var names = blanks.stream().map(b -> HealthShapeNames.name(g, b)).sorted().toList();
        assertEquals(java.util.List.of("a shape", "the rule on name"), names);
    }

    @Test
    void longOrControlCharacterNamesAreShortenedAndCleaned() {
        String name = HealthShapeNames.name(graph("ex:S rdfs:label \"" + "x".repeat(200) + "\" ."), iri("S"));
        assertEquals(81, name.length());
        assertTrue(name.endsWith("…"));
        String messy = HealthShapeNames.name(graph("ex:S rdfs:label \"a\\tb\\nc\" ."), iri("S"));
        assertFalse(messy.contains("\t") || messy.contains("\n"));
    }

    @Test
    void aBlankLabelFallsBackToTheIriName() {
        assertEquals("S", HealthShapeNames.name(graph("ex:S rdfs:label \"  \" ."), iri("S")));
    }

    @Test
    void theListOfNamesIsCapped() {
        var names = java.util.stream.IntStream.range(0, 25).mapToObj(i -> "n" + i).toList();
        assertEquals(10, HealthShapeNames.capped(names, 10).size());
        assertEquals("n0", HealthShapeNames.capped(names, 10).get(0));
    }
}
