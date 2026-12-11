package self.research.ontology.swrl.builtin;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLOntology;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CorrectedMathTest {
    private static OWLOntology ontology(String type, String value, String builtIn) throws Exception {
        String text = """
                Prefix(:=<http://example.org/math#>)
                Prefix(xsd:=<http://www.w3.org/2001/XMLSchema#>)
                Prefix(swrlb:=<http://www.w3.org/2003/11/swrlb#>)
                Prefix(swrlm:=<http://swrl.stanford.edu/ontologies/built-ins/3.4/swrlm.owl#>)
                Ontology(<http://example.org/math>
                Declaration(DataProperty(:input))
                Declaration(DataProperty(:output))
                Declaration(NamedIndividual(:person))
                DataPropertyAssertion(:input :person "%s"^^xsd:%s)
                DLSafeRule(Body(DataPropertyAtom(:input Variable(:person) Variable(:value))
                    BuiltInAtom(%s Variable(:result) Variable(:value)))
                    Head(DataPropertyAtom(:output Variable(:person) Variable(:result))))
                )
                """.formatted(value, type, builtIn);
        return OWLManager.createOWLOntologyManager()
                .loadOntologyFromOntologyDocument(new StringDocumentSource(text));
    }

    @ParameterizedTest
    @CsvSource({
            "swrlb:sin, integer, 2, 0.9092974268256817",
            "swrlb:cos, integer, 2, -0.4161468365471424",
            "swrlb:tan, integer, 2, -2.185039863261519",
            "swrlb:sin, decimal, 0.5, 0.479425538604203",
            "swrlb:cos, double, 0.5, 0.8775825618903728",
            "swrlb:sin, float, 0.5, 0.47942555",
            "swrlb:sqrt, integer, 2, 1.4142135623730951",
            "swrlb:sqrt, decimal, 0, 0.0",
            "swrlb:sqrt, double, 2.25, 1.5",
            "swrlm:sqrt, integer, 9, 3.0"
    })
    void preservesFractionalResults(String function, String type, String input, double expected) throws Exception {
        OWLOntology ontology = ontology(type, input, function);
        BuiltInLibraries.createRuleEngine(ontology).infer();
        List<Double> values = ontology.getAxioms(AxiomType.DATA_PROPERTY_ASSERTION).stream()
                .filter(axiom -> axiom.getProperty().asOWLDataProperty().getIRI().getShortForm().equals("output"))
                .map(axiom -> Double.parseDouble(axiom.getObject().getLiteral()))
                .toList();
        assertEquals(1, values.size());
        assertEquals(expected, values.get(0), 1e-14);
    }

    @ParameterizedTest
    @CsvSource({
            "swrlb:sin, integer, 2", "swrlb:cos, integer, 2", "swrlb:tan, integer, 2",
            "swrlb:sin, decimal, 0.5", "swrlb:cos, decimal, 0.5", "swrlb:tan, decimal, 0.5"
    })
    void trigResultsOnExactNumbersAreOrdinaryDecimals(String function, String type, String input) throws Exception {
        OWLOntology ontology = ontology(type, input, function);
        BuiltInLibraries.createRuleEngine(ontology).infer();
        var literals = ontology.getAxioms(AxiomType.DATA_PROPERTY_ASSERTION).stream()
                .filter(axiom -> axiom.getProperty().asOWLDataProperty().getIRI().getShortForm().equals("output"))
                .map(axiom -> axiom.getObject())
                .toList();
        assertEquals(1, literals.size());
        assertTrue(literals.get(0).getDatatype().isDouble() == false);
        assertEquals(org.semanticweb.owlapi.vocab.OWL2Datatype.XSD_DECIMAL.getIRI(), literals.get(0).getDatatype().getIRI());
        assertTrue(literals.get(0).getLiteral().length() <= 24, literals.get(0).getLiteral());
    }

    @ParameterizedTest
    @CsvSource({
            "swrlb:sin, integer, 2", "swrlb:cos, integer, 2", "swrlb:tan, integer, 2",
            "swrlb:sin, decimal, 0.5", "swrlb:cos, decimal, 0.5"
    })
    void aFullPrecisionRequestKeepsTheLongAnswer(String function, String type, String input) throws Exception {
        OWLOntology ontology = ontology(type, input, function);
        self.research.ontology.common.FullPrecisionRequest.set(true);
        try {
            BuiltInLibraries.createRuleEngine(ontology).infer();
        } finally {
            self.research.ontology.common.FullPrecisionRequest.clear();
        }
        var literals = ontology.getAxioms(AxiomType.DATA_PROPERTY_ASSERTION).stream()
                .filter(axiom -> axiom.getProperty().asOWLDataProperty().getIRI().getShortForm().equals("output"))
                .map(axiom -> axiom.getObject())
                .toList();
        assertEquals(1, literals.size());
        assertTrue(literals.get(0).getLiteral().length() > 60, literals.get(0).getLiteral());
    }

    @Test
    void squareRootAliasIsRegisteredForRulesAndQueries() throws Exception {
        assertTrue(BuiltInLibraries.createRuleEngine(ontology("integer", "4", "swrlb:sqrt"))
                .isSWRLBuiltIn("swrlb:sqrt"));
        assertTrue(BuiltInLibraries.createQueryEngine(ontology("integer", "4", "swrlb:sqrt"))
                .isSWRLBuiltIn("swrlb:sqrt"));
    }

    @Test
    void negativeSquareRootFailsRatherThanReturningAResult() throws Exception {
        OWLOntology ontology = ontology("integer", "-1", "swrlb:sqrt");
        var engine = BuiltInLibraries.createRuleEngine(ontology);
        assertThrows(org.swrlapi.exceptions.TargetSWRLRuleEngineException.class, engine::infer);
    }

    @ParameterizedTest
    @CsvSource({"cos, 1.0, 1", "cos, 0.0, 0", "sqrt, 0.0, 1", "sqrt, 1.0, 0"})
    void boundResultMustMatch(String function, String expected, int matches) throws Exception {
        String text = """
                Prefix(:=<http://example.org/math#>)
                Prefix(xsd:=<http://www.w3.org/2001/XMLSchema#>)
                Prefix(swrlb:=<http://www.w3.org/2003/11/swrlb#>)
                Ontology(<http://example.org/math>
                Declaration(Class(:Person))
                Declaration(Class(:Matched))
                Declaration(NamedIndividual(:person))
                ClassAssertion(:Person :person)
                DLSafeRule(Body(ClassAtom(:Person Variable(:person))
                    BuiltInAtom(swrlb:%s "%s"^^xsd:decimal "0"^^xsd:integer))
                    Head(ClassAtom(:Matched Variable(:person))))
                )
                """.formatted(function, expected);
        OWLOntology ontology = OWLManager.createOWLOntologyManager()
                .loadOntologyFromOntologyDocument(new StringDocumentSource(text));
        BuiltInLibraries.createRuleEngine(ontology).infer();
        long count = ontology.getAxioms(AxiomType.CLASS_ASSERTION).stream()
                .filter(axiom -> axiom.getClassExpression().asOWLClass().getIRI().getShortForm().equals("Matched"))
                .count();
        assertEquals(matches, count);
    }

    private static long matched(String function, String result, String input) throws Exception {
        String text = """
                Prefix(:=<http://example.org/math#>)
                Prefix(xsd:=<http://www.w3.org/2001/XMLSchema#>)
                Prefix(swrlb:=<http://www.w3.org/2003/11/swrlb#>)
                Ontology(<http://example.org/math>
                Declaration(Class(:Person))
                Declaration(Class(:Matched))
                Declaration(NamedIndividual(:person))
                ClassAssertion(:Person :person)
                DLSafeRule(Body(ClassAtom(:Person Variable(:person))
                    BuiltInAtom(swrlb:%s "%s"^^xsd:decimal "%s"^^xsd:decimal))
                    Head(ClassAtom(:Matched Variable(:person))))
                )
                """.formatted(function, result, input);
        OWLOntology ontology = OWLManager.createOWLOntologyManager()
                .loadOntologyFromOntologyDocument(new StringDocumentSource(text));
        BuiltInLibraries.createRuleEngine(ontology).infer();
        return ontology.getAxioms(AxiomType.CLASS_ASSERTION).stream()
                .filter(axiom -> axiom.getClassExpression().asOWLClass().getIRI().getShortForm().equals("Matched"))
                .count();
    }

    @ParameterizedTest
    @CsvSource({
            "sin, 0.479425538604203, 0.5, 1",
            "sin, 0.4794255386042030003, 0.5, 1",
            "sin, 0.47, 0.5, 0",
            "cos, 0.8775825618903728, 0.5, 1",
            "sqrt, 1.4142135623730951, 2, 1",
            "sqrt, 1.5, 2, 0"
    })
    void boundResultMatchesAtItsOwnPrecision(String function, String result, String input, int matches) throws Exception {
        assertEquals(matches, matched(function, result, input));
    }

    @Test
    void hugeAngleIsRejectedQuicklyInsteadOfStallingTheEngine() {
        String huge = "1" + "0".repeat(400);
        org.junit.jupiter.api.Assertions.assertTimeoutPreemptively(java.time.Duration.ofSeconds(20), () ->
                assertThrows(Exception.class, () -> matched("sin", "0.5", huge)));
    }
}
