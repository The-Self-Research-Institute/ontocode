package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAnnotation;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import self.research.ontology.owlEditor.util.OwlAxiomSparqlWriter;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AssertionAxiomLookupTest {

    private static final String NS = "http://example.org/pizza#";
    private static final String XSD = "http://www.w3.org/2001/XMLSchema#";

    private final OWLOntologyManager manager = OWLManager.createOWLOntologyManager();
    private final OWLDataFactory df = manager.getOWLDataFactory();
    private final AxiomLookupService lookup = new AxiomLookupService();
    private OWLOntology ontology;

    private IRI iri(String name) {
        return IRI.create(NS + name);
    }

    private OWLOntology pizza() throws Exception {
        ontology = manager.createOntology();
        var americana = df.getOWLNamedIndividual(iri("Americana"));
        var calories = df.getOWLDataProperty(iri("hasCaloricContent"));
        var topping = df.getOWLObjectProperty(iri("hasTopping"));
        manager.addAxiom(ontology, df.getOWLClassAssertionAxiom(df.getOWLClass(iri("Pizza")), americana));
        manager.addAxiom(ontology, df.getOWLClassAssertionAxiom(df.getOWLClass(iri("Baked")), americana));
        manager.addAxiom(ontology, df.getOWLDataPropertyAssertionAxiom(calories, americana,
                df.getOWLLiteral("5", df.getOWLDatatype(IRI.create(XSD + "integer")))));
        manager.addAxiom(ontology, df.getOWLDataPropertyAssertionAxiom(calories, americana, df.getOWLLiteral("5", "en")));
        manager.addAxiom(ontology, df.getOWLDataPropertyAssertionAxiom(calories, americana, df.getOWLLiteral("5")));
        manager.addAxiom(ontology, df.getOWLObjectPropertyAssertionAxiom(topping, americana,
                df.getOWLNamedIndividual(iri("Mozzarella"))));
        manager.addAxiom(ontology, df.getOWLObjectPropertyAssertionAxiom(topping, americana,
                df.getOWLNamedIndividual(iri("Ham"))));
        return ontology;
    }

    private OWLAxiom find(String related, String section, String detail) throws Exception {
        return lookup.findFirst(pizza(), NS + "Americana", related, section, detail);
    }

    @Test
    void findsTheClassAssertionForOneType() throws Exception {
        OWLAxiom axiom = find(NS + "Baked", "ClassAssertion", null);

        assertNotNull(axiom);
        assertTrue(axiom.toString().contains("Baked"));
    }

    @Test
    void findsOnlyTheObjectAssertionWithTheGivenTarget() throws Exception {
        OWLAxiom axiom = find(NS + "hasTopping", "ObjectPropertyAssertion", NS + "Ham");

        assertTrue(axiom.toString().contains("Ham"));
        assertEquals(1, lookup.findAll(ontology, NS + "Americana", NS + "hasTopping", "ObjectPropertyAssertion", NS + "Ham").size());
    }

    @Test
    void findsTheTypedDataValueAmongValuesWithTheSameText() throws Exception {
        pizza();
        String typed = "{\"v\":\"5\",\"d\":\"" + XSD + "integer\"}";
        String tagged = "{\"v\":\"5\",\"l\":\"en\"}";
        String plain = "{\"v\":\"5\",\"d\":\"" + XSD + "string\"}";

        for (String detail : new String[] {typed, tagged, plain}) {
            var matches = lookup.findAll(ontology, NS + "Americana", NS + "hasCaloricContent", "DataPropertyAssertion", detail);
            assertEquals(1, matches.size(), detail);
        }
        assertTrue(lookup.findFirst(ontology, NS + "Americana", NS + "hasCaloricContent", "DataPropertyAssertion", tagged)
                .toString().contains("@en"));
    }

    @Test
    void aValueThatIsNotThereFindsNothing() throws Exception {
        assertNull(find(NS + "hasCaloricContent", "DataPropertyAssertion", "{\"v\":\"6\"}"));
    }

    @Test
    void aBrokenDetailMatchesNothingInsteadOfTheWrongAxiom() throws Exception {
        pizza();

        assertTrue(lookup.findAll(ontology, NS + "Americana", NS + "hasCaloricContent", "DataPropertyAssertion",
                "not json").isEmpty());
    }

    @Test
    void oldCallersWithoutASectionStillUseTheLooseMatch() throws Exception {
        pizza();

        assertNotNull(lookup.findFirst(ontology, NS + "Americana", NS + "Pizza", null));
    }

    @Test
    void anAnnotatedDataAssertionIsWrittenAsTheSameTripleWithAnAxiomNode() throws Exception {
        pizza();
        OWLAxiom base = lookup.findFirst(ontology, NS + "Americana", NS + "hasCaloricContent", "DataPropertyAssertion",
                "{\"v\":\"5\",\"d\":\"" + XSD + "integer\"}");
        OWLAnnotation note = df.getOWLAnnotation(df.getRDFSComment(), df.getOWLLiteral("measured"));
        OWLAxiom annotated = base.getAnnotatedAxiom(Set.of(note));

        Repository repo = new SailRepository(new MemoryStore());
        repo.init();
        try (RepositoryConnection c = repo.getConnection()) {
            c.prepareUpdate(OwlAxiomSparqlWriter.toInsertData(Set.of(annotated))).execute();
            try (TupleQueryResult rows = c.prepareTupleQuery(
                    "SELECT ?t WHERE { ?n a <http://www.w3.org/2002/07/owl#Axiom> ; "
                            + "<http://www.w3.org/2002/07/owl#annotatedTarget> ?t ; "
                            + "<http://www.w3.org/2000/01/rdf-schema#comment> \"measured\" }").evaluate()) {
                assertEquals("\"5\"^^<" + XSD + "integer>", rows.next().getValue("t").toString());
            }
        } finally {
            repo.shutDown();
        }
    }
}
