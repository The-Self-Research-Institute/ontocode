package self.research.ontology.swrl.builtin;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLOntology;
import org.swrlapi.core.SWRLRuleEngine;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

@DisplayName("Temporal functions read date-times that carry a time zone")
class CorrectedTemporalTest {

    private static boolean fires(String function, String start, String end, String type) throws Exception {
        String text = """
                Prefix(:=<http://example.org/t#>)
                Prefix(xsd:=<http://www.w3.org/2001/XMLSchema#>)
                Prefix(temporal:=<http://swrl.stanford.edu/ontologies/built-ins/3.3/temporal.owl#>)
                Ontology(<http://example.org/t>
                Declaration(Class(:Hit))
                Declaration(DataProperty(:start))
                Declaration(DataProperty(:end))
                Declaration(NamedIndividual(:b1))
                DataPropertyAssertion(:start :b1 "%s"^^xsd:%s)
                DataPropertyAssertion(:end :b1 "%s"^^xsd:%s)
                DLSafeRule(Body(DataPropertyAtom(:start Variable(:x) Variable(:s)) DataPropertyAtom(:end Variable(:x) Variable(:e)) BuiltInAtom(temporal:%s Variable(:s) Variable(:e))) Head(ClassAtom(:Hit Variable(:x))))
                )
                """.formatted(start, type, end, type, function);
        OWLOntology ontology = OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(new StringDocumentSource(text));
        SWRLRuleEngine engine = BuiltInLibraries.createRuleEngine(ontology);
        engine.infer();
        return !ontology.getAxioms(AxiomType.CLASS_ASSERTION).isEmpty();
    }

    @ParameterizedTest(name = "{0}({1}, {2}) is {4}")
    @CsvSource({
            "before, 2026-12-03T10:00:00Z, 2026-12-04T09:30:00Z, dateTime, true",
            "after, 2026-12-03T10:00:00Z, 2026-12-04T09:30:00Z, dateTime, false",
            "before, 2026-12-03T10:00:00+05:30, 2026-12-03T05:00:00Z, dateTime, true",
            "after, 2026-12-03T10:00:00+05:30, 2026-12-03T05:00:00Z, dateTime, false",
            "equals, 2026-12-03T10:00:00+05:30, 2026-12-03T04:30:00Z, dateTime, true",
            "before, 2026-12-03T10:00:00.250Z, 2026-12-03T10:00:00.500Z, dateTime, true",
            "before, 2026-12-03T12:30:00, 2026-12-03T09:00:00, dateTime, false",
            "before, 2026-12-03T09:00:00, 2026-12-03T12:30:00, dateTime, true",
            "before, 2026-12-03Z, 2026-12-04+02:00, date, true",
            "before, 2026-12-04Z, 2026-12-03Z, date, false"
    })
    void comparesTheMomentsTheValuesStandFor(String function, String start, String end, String type, boolean expected) throws Exception {
        assertEquals(expected, fires(function, start, end, type));
    }

    @ParameterizedTest(name = "duration({0}, {1}) is {2} hours")
    @CsvSource({
            "2026-12-03T10:00:00Z, 2026-12-04T10:00:00+01:00, 23",
            "2026-12-03T10:00:00, 2026-12-04T10:00:00, 24"
    })
    void givesBackTheDurationBetweenTwoZonedMoments(String start, String end, String hours) throws Exception {
        String text = """
                Prefix(:=<http://example.org/t#>)
                Prefix(xsd:=<http://www.w3.org/2001/XMLSchema#>)
                Prefix(temporal:=<http://swrl.stanford.edu/ontologies/built-ins/3.3/temporal.owl#>)
                Ontology(<http://example.org/t>
                Declaration(DataProperty(:start))
                Declaration(DataProperty(:end))
                Declaration(DataProperty(:hours))
                Declaration(NamedIndividual(:b1))
                DataPropertyAssertion(:start :b1 "%s"^^xsd:dateTime)
                DataPropertyAssertion(:end :b1 "%s"^^xsd:dateTime)
                DLSafeRule(Body(DataPropertyAtom(:start Variable(:x) Variable(:s)) DataPropertyAtom(:end Variable(:x) Variable(:e)) BuiltInAtom(temporal:duration Variable(:h) Variable(:s) Variable(:e) "Hours"^^xsd:string)) Head(DataPropertyAtom(:hours Variable(:x) Variable(:h))))
                )
                """.formatted(start, end);
        OWLOntology ontology = OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(new StringDocumentSource(text));
        BuiltInLibraries.createRuleEngine(ontology).infer();
        assertEquals(List.of(hours), ontology.getAxioms(AxiomType.DATA_PROPERTY_ASSERTION).stream()
                .filter(axiom -> axiom.getProperty().asOWLDataProperty().getIRI().getShortForm().equals("hours"))
                .map(axiom -> axiom.getObject().getLiteral())
                .toList());
    }
}
