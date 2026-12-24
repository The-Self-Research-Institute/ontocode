package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.util.Models;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.junit.jupiter.api.Test;

import java.io.StringReader;
import java.io.StringWriter;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertTrue;

class CitationRepositionerTest {

    private static final String GRAPH = """
            @prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            @prefix dcterms: <http://purl.org/dc/terms/> .
            @prefix bibo: <http://purl.org/ontology/bibo/> .
            @prefix foaf: <http://xmlns.com/foaf/0.1/> .
            @prefix ex: <http://example.org/> .
            ex:Alpha a owl:Class ; rdfs:label "Alpha" .
            ex:Beta a owl:Class ; rdfs:label "Beta" .
            ex:Gamma a owl:Class ; rdfs:label "Gamma" .
            <urn:citation:AB12> a owl:NamedIndividual , bibo:Document ;
                dcterms:title "Public \\"trust\\" and anonymity" ;
                dcterms:creator "Felix Gille" , "Caroline Brall" ;
                dcterms:issued "2021"^^xsd:gYear ;
                bibo:doi "10.1234/abc" ;
                foaf:homepage <https://example.org/paper> ;
                dcterms:description "Line one\\nLine two ending with a dot." .
            """;

    private static Model graph() throws Exception {
        return Rio.parse(new StringReader(GRAPH), "", RDFFormat.TURTLE);
    }

    private static String write(Model model, RDFFormat format) {
        StringWriter out = new StringWriter();
        Rio.write(model, out, format);
        return out.toString();
    }

    private void roundTrips(RDFFormat format, String name) throws Exception {
        Model original = graph();
        String exported = write(original, format);
        String moved = new CitationRepositioner().repositionCitations(exported, Map.of("urn:citation:AB12", "http://example.org/Beta"), name);
        Model reread = Rio.parse(new StringReader(moved), "", format);
        assertTrue(Models.isomorphic(original, reread), name + " export changed the graph after repositioning:\n" + moved);
    }

    @Test
    void turtleExportKeepsTheWholeCitationRecord() throws Exception {
        roundTrips(RDFFormat.TURTLE, "turtle");
    }

    @Test
    void rdfXmlExportKeepsTheWholeCitationRecord() throws Exception {
        roundTrips(RDFFormat.RDFXML, "rdfxml");
    }

    @Test
    void nTriplesExportKeepsTheWholeCitationRecord() throws Exception {
        roundTrips(RDFFormat.NTRIPLES, "ntriples");
    }

    @Test
    void trigExportKeepsTheWholeCitationRecord() throws Exception {
        roundTrips(RDFFormat.TRIG, "trig");
    }

    @Test
    void jsonLdExportKeepsTheWholeCitationRecord() throws Exception {
        roundTrips(RDFFormat.JSONLD, "jsonld");
    }

    @Test
    void anOldStyleCitationStillSurvivesAnRdfXmlExport() throws Exception {
        Model original = Rio.parse(new StringReader(GRAPH.replace("bibo:Document", "<http://www.w3.org/ns/prov#Entity>")), "", RDFFormat.TURTLE);
        String moved = new CitationRepositioner().repositionCitations(write(original, RDFFormat.RDFXML),
                Map.of("urn:citation:AB12", "http://example.org/Beta"), "rdfxml");
        assertTrue(Models.isomorphic(original, Rio.parse(new StringReader(moved), "", RDFFormat.RDFXML)), moved);
    }

    @Test
    void aNestedElementOfTheSameNameInsideTheTargetEntityDoesNotSplitIt() throws Exception {
        String ttl = GRAPH + """
                ex:Delta a owl:Class ; owl:equivalentClass [ a owl:Class ; owl:unionOf ( ex:Alpha ex:Gamma ) ] .
                """;
        Model original = Rio.parse(new StringReader(ttl), "", RDFFormat.TURTLE);
        String exported = write(original, RDFFormat.RDFXML);
        String moved = new CitationRepositioner().repositionCitations(exported, Map.of("urn:citation:AB12", "http://example.org/Delta"), "rdfxml");
        assertTrue(Models.isomorphic(original, Rio.parse(new StringReader(moved), "", RDFFormat.RDFXML)), moved);
    }

    @Test
    void aCitationWithANestedDescriptionIsMovedAsOneBlock() throws Exception {
        String ttl = GRAPH + """
                <urn:citation:AB12> dcterms:publisher [ a owl:Thing ; rdfs:label "Acme" ] .
                """;
        Model original = Rio.parse(new StringReader(ttl), "", RDFFormat.TURTLE);
        String moved = new CitationRepositioner().repositionCitations(write(original, RDFFormat.RDFXML),
                Map.of("urn:citation:AB12", "http://example.org/Beta"), "rdfxml");
        assertTrue(Models.isomorphic(original, Rio.parse(new StringReader(moved), "", RDFFormat.RDFXML)), moved);
    }
}
