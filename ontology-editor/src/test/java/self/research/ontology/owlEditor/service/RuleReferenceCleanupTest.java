package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.util.Models;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLClass;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.semanticweb.owlapi.model.SWRLRule;
import org.semanticweb.owlapi.model.SWRLVariable;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.service.delta.DeltaCapture;
import self.research.ontology.owlEditor.service.delta.DeltaSparql;
import self.research.ontology.owlEditor.service.delta.ExactDelta;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

class RuleReferenceCleanupTest {

    private static final String PREFIXES = "PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
            + "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n"
            + "PREFIX owl: <http://www.w3.org/2002/07/owl#>\n"
            + "PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>\n";
    private static final String TTL = """
            @prefix : <http://ex/> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix swrl: <http://www.w3.org/2003/11/swrl#> .
            :A a owl:Class ; rdfs:label "A" .
            :B a owl:Class ; rdfs:label "B" .
            :C a owl:Class ; rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :B ] .
            :p a owl:ObjectProperty .
            :q a owl:ObjectProperty .
            :x a swrl:Variable .
            :y a swrl:Variable .
            [ a swrl:Imp ; rdfs:label "uses A" ;
              swrl:body ( [ a swrl:ClassAtom ; swrl:classPredicate :A ; swrl:argument1 :x ]
                          [ a swrl:IndividualPropertyAtom ; swrl:propertyPredicate :q ; swrl:argument1 :x ; swrl:argument2 :y ] ) ;
              swrl:head ( [ a swrl:ClassAtom ; swrl:classPredicate :B ; swrl:argument1 :y ] ) ] .
            [ a swrl:Imp ; rdfs:label "nested A" ;
              swrl:body ( [ a swrl:ClassAtom ; swrl:classPredicate [ a owl:Restriction ; owl:onProperty :q ; owl:someValuesFrom :A ] ;
                            swrl:argument1 :x ] ) ;
              swrl:head ( [ a swrl:ClassAtom ; swrl:classPredicate :B ; swrl:argument1 :x ] ) ] .
            [ a swrl:Imp ; rdfs:label "only B" ;
              swrl:body ( [ a swrl:ClassAtom ; swrl:classPredicate :B ; swrl:argument1 :x ] ) ;
              swrl:head ( [ a swrl:IndividualPropertyAtom ; swrl:propertyPredicate :p ; swrl:argument1 :x ; swrl:argument2 :x ] ) ] .
            """;
    private static final String RULE = "?r a <http://www.w3.org/2003/11/swrl#Imp> ; rdfs:label ";

    @Test
    void deletingAClassRemovesEveryRuleThatUsesItAndOneUndoBringsThemBack() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(TTL)) {
            Model before = store.dump();
            DeltaCapture capture = DeltaCapture.beginWholeGraph(store.repo, RealStoreHarness.G).orElseThrow();

            run(store, update(store, RealStoreHarness.op("deleteClass", "http://ex/A", null, null, null)));

            assertFalse(store.ask(RULE + "\"uses A\""), "the rule using A directly is still there");
            assertFalse(store.ask(RULE + "\"nested A\""), "the rule using A inside an expression is still there");
            assertTrue(store.ask(RULE + "\"only B\""), "a rule that does not use A was removed");
            assertFalse(store.ask("?atom <http://www.w3.org/2003/11/swrl#propertyPredicate> :q"), "atoms of the removed rule were left behind");
            assertFalse(store.ask("?r owl:onProperty :q"), "the nested expression of the removed rule was left behind");
            assertTrue(store.ask(":C rdfs:subClassOf ?r . ?r owl:onProperty :p"), "a restriction outside the rules was removed");
            assertTrue(store.ask(":x a <http://www.w3.org/2003/11/swrl#Variable>"), "shared variables must stay");
            Model changed = store.dump();

            ExactDelta delta = capture.finish().orElseThrow();
            run(store, DeltaSparql.reverse(delta));
            assertTrue(Models.isomorphic(before, store.dump()), "undo did not restore the class and its rules");
            run(store, DeltaSparql.forward(delta));
            assertTrue(Models.isomorphic(changed, store.dump()), "redo did not remove the class and its rules again");
        }
    }

    @Test
    void deletingAPropertyFindsRulesThatUseItInAnyAtom() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(TTL);
             RepositoryConnection connection = store.repo.getConnection()) {
            List<RuleReferenceCleanup.RuleUse> usesQ = RuleReferenceCleanup.rulesUsing(connection, "http://ex/q", RealStoreHarness.G);
            assertEquals(Set.of("uses A", "nested A"), names(usesQ));
            List<RuleReferenceCleanup.RuleUse> usesP = RuleReferenceCleanup.rulesUsing(connection, "http://ex/p", RealStoreHarness.G);
            assertEquals(Set.of("only B"), names(usesP));
            assertTrue(RuleReferenceCleanup.rulesUsing(connection, "http://ex/C", RealStoreHarness.G).isEmpty(),
                    "a class no rule uses matched a rule");
        }
    }

    @Test
    void desktopModelAlreadyCountsRulesAsReferencingTheClass() throws Exception {
        OWLOntologyManager manager = OWLManager.createOWLOntologyManager();
        OWLDataFactory df = manager.getOWLDataFactory();
        OWLOntology ontology = manager.createOntology(IRI.create("http://ex/o"));
        OWLClass a = df.getOWLClass(IRI.create("http://ex/A"));
        OWLClass b = df.getOWLClass(IRI.create("http://ex/B"));
        SWRLVariable x = df.getSWRLVariable(IRI.create("http://ex/x"));
        SWRLRule rule = df.getSWRLRule(Set.of(df.getSWRLClassAtom(a, x)), Set.of(df.getSWRLClassAtom(b, x)));
        manager.addAxiom(ontology, rule);
        assertTrue(ontology.getReferencingAxioms(a).contains(rule));
    }

    private static Set<String> names(List<RuleReferenceCleanup.RuleUse> uses) {
        return Set.copyOf(uses.stream().map(RuleReferenceCleanup.RuleUse::name).toList());
    }

    private static String update(RealStoreHarness store, OntologyMutationService.MutationOp op) {
        SparqlDatasetService datasets = Mockito.mock(SparqlDatasetService.class);
        when(datasets.graphTarget(RealStoreHarness.PROJECT))
                .thenReturn(new SparqlDatasetService.ProjectGraphTarget(store.repo, RealStoreHarness.G));
        OntologyMutationService mutator = Mockito.mock(OntologyMutationService.class, Mockito.CALLS_REAL_METHODS);
        ReflectionTestUtils.setField(mutator, "datasetService", datasets);
        return ReflectionTestUtils.invokeMethod(mutator, "toUpdate", RealStoreHarness.PROJECT, op);
    }

    private static void run(RealStoreHarness store, String update) {
        SparqlDatasetService injector = Mockito.mock(SparqlDatasetService.class, Mockito.CALLS_REAL_METHODS);
        String body = update.replaceAll("(?m)^\\s*PREFIX\\s+(rdf|rdfs|owl|xsd):.*$", "");
        String injected = ReflectionTestUtils.invokeMethod(injector, "injectGraphContext", PREFIXES + body, RealStoreHarness.G);
        try (RepositoryConnection c = store.repo.getConnection()) {
            c.prepareUpdate(injected).execute();
        }
    }
}
