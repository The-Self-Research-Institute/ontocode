package self.research.ontology.swrl.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.OWLOntology;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.swrl.model.ExecutionResult;
import self.research.ontology.swrl.model.InferredAxiom;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PropertyChainRulesTest {

    private static final String NS = "http://example.org/garage#";
    private static final String RULES = """
            Prefix(:=<http://example.org/garage#>)
            Prefix(rdfs:=<http://www.w3.org/2000/01/rdf-schema#>)
            Ontology(<http://example.org/rules>
            Declaration(Class(:LocalCar)) Declaration(ObjectProperty(:registeredIn)) Declaration(ObjectProperty(:drives)) Declaration(ObjectProperty(:ownedBy))
            Declaration(ObjectProperty(:livesIn))
            DLSafeRule(Annotation(rdfs:label "UsesChain") Body(ObjectPropertyAtom(:registeredIn Variable(:v) Variable(:c))) Head(ClassAtom(:LocalCar Variable(:v))))
            DLSafeRule(Annotation(rdfs:label "FeedsChain") Body(ObjectPropertyAtom(:drives Variable(:p) Variable(:v))) Head(ObjectPropertyAtom(:ownedBy Variable(:v) Variable(:p))))
            )""";

    private final OntologyClientService client = Mockito.mock(OntologyClientService.class);
    private final SwrlEngineService service = new SwrlEngineService();
    private boolean ownerStated;

    @BeforeEach
    void setUp() throws Exception {
        ownerStated = true;
        Mockito.when(client.fetchOntology(Mockito.anyString())).thenAnswer(invocation -> garage());
        Mockito.when(client.fetchOntologyWithStamp(Mockito.anyString(), Mockito.any()))
                .thenAnswer(invocation -> new OntologyClientService.FetchedOntology(garage(), 1L, null));
        ReflectionTestUtils.setField(service, "ontologyClient", client);
        ReflectionTestUtils.setField(service, "maxInferredAxioms", 1000);
        ReflectionTestUtils.setField(service, "executionTimeoutSeconds", 60);
    }

    private OWLOntology garage() throws Exception {
        try (var in = PropertyChainRulesTest.class.getResourceAsStream("/garage_rl.ttl")) {
            String text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            OWLOntology ontology = load(ownerStated ? text : text.replace(" ; :ownedBy :ann", ""));
            ontology.getOWLOntologyManager().addAxioms(ontology, load(RULES).getAxioms());
            return ontology;
        }
    }

    private static OWLOntology load(String text) throws Exception {
        return OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(new StringDocumentSource(text));
    }

    private static List<InferredAxiom> found(ExecutionResult result, String description) {
        return result.getInferredAxioms().stream().filter(axiom -> axiom.getDescription().startsWith(description)).toList();
    }

    private static final String LOCAL_CAR = "ClassAssertion(<" + NS + "LocalCar> <" + NS + "bolt>)";
    private static final String REGISTERED = "ObjectPropertyAssertion(<" + NS + "registeredIn> <" + NS + "bolt> <" + NS + "oslo>)";

    @Test
    void aSelectedRuleCanUseAFactThatComesFromAChain() {
        ExecutionResult result = service.executeSelectedRules("garage", List.of("UsesChain"));

        assertTrue(result.isSuccess(), String.valueOf(result.getErrorMessage()));
        assertEquals(1, found(result, LOCAL_CAR).size(), result.getInferredAxioms().toString());
        assertEquals(List.of("UsesChain"), found(result, LOCAL_CAR).getFirst().getRuleNames());
        found(result, REGISTERED).forEach(axiom -> assertTrue(axiom.getRuleNames() == null || axiom.getRuleNames().isEmpty(),
                "a chain fact was credited to " + axiom.getRuleNames()));
    }

    @Test
    void testingOneRuleCanUseAFactThatComesFromAChain() {
        ExecutionResult result = service.testSingleRule("garage", "registeredIn(?v, ?c) -> LocalCar(?v)");

        assertTrue(result.isSuccess(), String.valueOf(result.getErrorMessage()));
        assertEquals(1, found(result, LOCAL_CAR).size(), result.getInferredAxioms().toString());
    }

    @Test
    void runningAllRulesLetsOneRuleFeedAChainThatAnotherRuleUses() {
        ownerStated = false;

        ExecutionResult all = service.executeRules("garage");
        ExecutionResult withoutTheFeedingRule = service.executeSelectedRules("garage", List.of("UsesChain"));

        assertTrue(all.isSuccess(), String.valueOf(all.getErrorMessage()));
        assertEquals(1, found(all, REGISTERED).size(), all.getInferredAxioms().toString());
        assertEquals(1, found(all, LOCAL_CAR).size(), all.getInferredAxioms().toString());
        assertEquals(List.of(), found(withoutTheFeedingRule, LOCAL_CAR));
    }
}
