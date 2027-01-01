package self.research.ontology.common;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLClass;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLObjectProperty;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.reasoner.OWLReasoner;

import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HermitReasonerFactoryTest {

    private static final OWLDataFactory DF = OWLManager.getOWLDataFactory();
    private static final OWLClass A = DF.getOWLClass(IRI.create("urn:x#A"));
    private static final OWLClass B = DF.getOWLClass(IRI.create("urn:x#B"));
    private static final OWLObjectProperty P = DF.getOWLObjectProperty(IRI.create("urn:x#p"));

    private static OWLOntology ontology(String axiom) throws Exception {
        return OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(new StringDocumentSource(
                "Prefix(:=<urn:x#>) Prefix(owl:=<http://www.w3.org/2002/07/owl#>) "
                        + "Prefix(rdfs:=<http://www.w3.org/2000/01/rdf-schema#>) Ontology(Declaration(Class(:A)) "
                        + "Declaration(Class(:B)) Declaration(ObjectProperty(:p)) Declaration(DataProperty(:d)) " + axiom + ")"));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "SubClassOf(owl:Thing owl:Nothing)",
            "SubClassOf(ObjectUnionOf(owl:Thing :B) owl:Nothing)",
            "SubClassOf(owl:Thing ObjectComplementOf(owl:Thing))",
            "SubClassOf(owl:Thing DataSomeValuesFrom(:d DataComplementOf(rdfs:Literal)))"})
    void anOntologyThatLeavesNoRoomForAnythingIsInconsistent(String axiom) throws Exception {
        OWLReasoner reasoner = new HermitReasonerFactory().createReasoner(ontology(axiom));

        assertFalse(reasoner.isConsistent());
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "SubClassOf(:A ObjectUnionOf(owl:Nothing ObjectSomeValuesFrom(:p owl:Nothing)))|false",
            "EquivalentClasses(:A ObjectUnionOf(owl:Nothing ObjectSomeValuesFrom(:p owl:Nothing)))|false",
            "SubClassOf(ObjectIntersectionOf(owl:Thing ObjectAllValuesFrom(:p owl:Thing)) :A)|true",
            "SubClassOf(:A ObjectUnionOf(owl:Nothing :B))|true"})
    void aClassWithAnEmptyPartGetsAnAnswer(String axiom, boolean satisfiable) throws Exception {
        OWLReasoner reasoner = new HermitReasonerFactory().createReasoner(ontology(axiom));

        assertTrue(reasoner.isConsistent());
        assertEquals(satisfiable, reasoner.isSatisfiable(A));
    }

    @Test
    void aQueryWithAnEmptyPartGetsAnAnswer() throws Exception {
        OWLReasoner reasoner = new HermitReasonerFactory().createReasoner(ontology("SubClassOf(:A :B)"));

        assertFalse(reasoner.isSatisfiable(DF.getOWLObjectUnionOf(
                DF.getOWLNothing(), DF.getOWLObjectSomeValuesFrom(P, DF.getOWLNothing()))));
        assertTrue(reasoner.isEntailed(DF.getOWLSubClassOfAxiom(A, B)));
    }

    @Test
    void anEditMadeAfterTheReasonerStartedIsSeenAfterAFlush() throws Exception {
        OWLOntology ontology = ontology("SubClassOf(:A :B)");
        OWLReasoner reasoner = new HermitReasonerFactory().createReasoner(ontology);
        assertTrue(reasoner.isSatisfiable(A));

        ontology.add(DF.getOWLSubClassOfAxiom(B, DF.getOWLNothing()));
        assertFalse(reasoner.getPendingAxiomAdditions().isEmpty());
        reasoner.flush();

        assertFalse(reasoner.isSatisfiable(A));
        assertEquals(ontology, reasoner.getRootOntology());
    }

    @Test
    void theReasonersOwnFactoryTurnsNoOperandsIntoNothingOrThing() throws Exception {
        OWLDataFactory factory = new HermitReasonerFactory().createReasoner(ontology("")).getRootOntology()
                .getOWLOntologyManager().getOWLDataFactory();

        assertEquals(DF.getOWLObjectUnionOf(List.of(DF.getOWLNothing())), factory.getOWLObjectUnionOf(Stream.empty()));
        assertEquals(DF.getOWLObjectIntersectionOf(List.of(DF.getOWLThing())), factory.getOWLObjectIntersectionOf());
        assertEquals(DF.getOWLObjectUnionOf(A, B), factory.getOWLObjectUnionOf(A, B));
        assertThrows(NullPointerException.class, () -> factory.getOWLObjectSomeValuesFrom(null, null));
    }
}
