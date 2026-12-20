package self.research.ontology.common.profile;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.owl.OntologyImports;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OwlProfileOntologyLevelViolationTest {

    @Test
    void aViolationThatBelongsToTheOntologyAndNotToAnAxiomIsReportedWithoutFailing() throws Exception {
        OWLOntology ontology = OntologyImports.manager()
                .createOntology(IRI.create("http://www.w3.org/2002/07/owl#Thing"));

        Map<String, Object> report = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(20, 0, 0),
                OwlLoadGaps.of(ontology), () -> false);

        List<?> profiles = (List<?>) report.get("profiles");
        assertEquals(4, profiles.size());
        Map<?, ?> dl = (Map<?, ?>) profiles.get(0);
        assertEquals("violates", dl.get("state"));
        List<?> violations = (List<?>) dl.get("violations");
        assertTrue(!violations.isEmpty());
        assertNull(((Map<?, ?>) violations.get(0)).get("axiom"));
    }

    @Test
    void anAnnotationOntoCodeKeepsOnTheOntologyForItsOwnHealthChecksIsNotReportedAsAProblem() throws Exception {
        org.semanticweb.owlapi.model.OWLOntologyManager manager = OntologyImports.manager();
        OWLOntology ontology = manager.createOntology(IRI.create("http://example.org/own"));
        org.semanticweb.owlapi.model.OWLDataFactory factory = manager.getOWLDataFactory();
        manager.applyChange(new org.semanticweb.owlapi.model.AddOntologyAnnotation(ontology, factory.getOWLAnnotation(
                factory.getOWLAnnotationProperty(IRI.create("urn:ontocode:health:shacl-shapes")),
                factory.getOWLLiteral("@prefix sh: <http://www.w3.org/ns/shacl#> ."))));

        Map<String, Object> report = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(20, 0, 0),
                OwlLoadGaps.of(ontology), () -> false);

        Map<?, ?> dl = (Map<?, ?>) ((List<?>) report.get("profiles")).get(0);
        assertEquals("conforms", dl.get("state"));
    }

    @Test
    void aRuleIsReportedWithItsOwnNameAndAShortReasonThatDoesNotRepeatTheRule() throws Exception {
        org.semanticweb.owlapi.model.OWLOntologyManager manager = OntologyImports.manager();
        OWLOntology ontology = manager.createOntology(IRI.create("http://example.org/rules"));
        org.semanticweb.owlapi.model.OWLDataFactory factory = manager.getOWLDataFactory();
        org.semanticweb.owlapi.model.OWLClass person = factory.getOWLClass(IRI.create("http://example.org/Person"));
        org.semanticweb.owlapi.model.OWLClass adult = factory.getOWLClass(IRI.create("http://example.org/Adult"));
        org.semanticweb.owlapi.model.SWRLVariable x = factory.getSWRLVariable(IRI.create("http://example.org/x"));
        org.semanticweb.owlapi.model.OWLAnnotation label = factory.getOWLAnnotation(factory.getRDFSLabel(), factory.getOWLLiteral("R-ADULT"));
        manager.addAxiom(ontology, factory.getSWRLRule(
                java.util.Set.of(factory.getSWRLClassAtom(person, x)),
                java.util.Set.of(factory.getSWRLClassAtom(adult, x)),
                java.util.Set.of(label)));

        Map<String, Object> report = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(20, 0, 0),
                OwlLoadGaps.of(ontology), () -> false);

        Map<?, ?> el = (Map<?, ?>) ((List<?>) report.get("profiles")).get(1);
        Map<?, ?> first = (Map<?, ?>) ((List<?>) el.get("violations")).get(0);
        assertEquals("R-ADULT", first.get("label"));
        assertNull(first.get("entityIri"));
        assertTrue(first.get("message").toString().length() < 120, first.get("message").toString());
        assertTrue(!first.get("message").toString().contains("R-ADULT"));
        assertTrue(first.get("axiomType") != null);
    }

    @Test
    void sameKindOfProblemWithDifferentExpressionsGetsOneSharedReasonAndSeparateDetails() throws Exception {
        org.semanticweb.owlapi.model.OWLOntologyManager manager = OntologyImports.manager();
        OWLOntology ontology = manager.createOntology(IRI.create("http://example.org/unions"));
        org.semanticweb.owlapi.model.OWLDataFactory f = manager.getOWLDataFactory();
        java.util.function.Function<String, org.semanticweb.owlapi.model.OWLClass> c = n -> f.getOWLClass(IRI.create("http://example.org/" + n));
        manager.addAxiom(ontology, f.getOWLSubClassOfAxiom(c.apply("A"), f.getOWLObjectUnionOf(c.apply("B"), c.apply("C"))));
        manager.addAxiom(ontology, f.getOWLSubClassOfAxiom(c.apply("D"), f.getOWLObjectUnionOf(c.apply("E"), c.apply("F"))));

        Map<String, Object> report = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(20, 0, 0),
                OwlLoadGaps.of(ontology), () -> false);

        Map<?, ?> el = (Map<?, ?>) ((List<?>) report.get("profiles")).get(1);
        List<Map<?, ?>> all = new java.util.ArrayList<>();
        for (Object x : (List<?>) el.get("violations")) {
            all.add((Map<?, ?>) x);
        }
        List<Map<?, ?>> unions = all.stream().filter(x -> x.get("message").toString().contains("not allowed")).toList();
        List<Map<?, ?>> undeclared = all.stream().filter(x -> x.get("message").toString().contains("undeclared")).toList();
        assertEquals(2, unions.size(), all.toString());
        assertEquals(unions.get(0).get("message"), unions.get(1).get("message"));
        assertTrue(undeclared.size() > 1);
        assertEquals(undeclared.get(0).get("message"), undeclared.get(1).get("message"));
        assertTrue(!undeclared.get(0).get("detail").equals(undeclared.get(1).get("detail")));
        assertTrue(!undeclared.get(0).get("message").toString().contains("example.org"));
    }

    @Test
    void nominalProblemsWithoutAColonShareOneReason() throws Exception {
        org.semanticweb.owlapi.model.OWLOntologyManager manager = OntologyImports.manager();
        OWLOntology ontology = manager.createOntology(IRI.create("http://example.org/nominals"));
        org.semanticweb.owlapi.model.OWLDataFactory f = manager.getOWLDataFactory();
        java.util.function.Function<String, org.semanticweb.owlapi.model.OWLNamedIndividual> i = n -> f.getOWLNamedIndividual(IRI.create("http://example.org/" + n));
        manager.addAxiom(ontology, f.getOWLEquivalentClassesAxiom(f.getOWLClass(IRI.create("http://example.org/A")), f.getOWLObjectOneOf(i.apply("a1"), i.apply("a2"))));
        manager.addAxiom(ontology, f.getOWLEquivalentClassesAxiom(f.getOWLClass(IRI.create("http://example.org/B")), f.getOWLObjectOneOf(i.apply("b1"), i.apply("b2"))));

        Map<String, Object> report = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(30, 0, 0),
                OwlLoadGaps.of(ontology), () -> false);

        Map<?, ?> el = (Map<?, ?>) ((List<?>) report.get("profiles")).get(1);
        List<Map<?, ?>> multi = new java.util.ArrayList<>();
        for (Object x : (List<?>) el.get("violations")) {
            if (((Map<?, ?>) x).get("message").toString().contains("multiple individuals")) {
                multi.add((Map<?, ?>) x);
            }
        }
        assertEquals(2, multi.size());
        assertEquals(multi.get(0).get("message"), multi.get(1).get("message"));
        assertTrue(!multi.get(0).get("message").toString().contains("example.org"));
        assertTrue(multi.get(0).get("detail").toString().contains("example.org"));
    }

    @Test
    void userNamespaceIsNotAnInternalAnnotation() throws Exception {
        var manager = OntologyImports.manager();
        var o = manager.createOntology();
        var f = manager.getOWLDataFactory();
        var a = f.getOWLClass(IRI.create("urn:ontocode:x:A"));
        var b = f.getOWLClass(IRI.create("urn:x:B"));
        var c = f.getOWLClass(IRI.create("urn:x:C"));
        for (var cls : List.of(a, b, c)) manager.addAxiom(o, f.getOWLDeclarationAxiom(cls));
        manager.addAxiom(o, f.getOWLEquivalentClassesAxiom(a, f.getOWLObjectUnionOf(b, c)));
        assertEquals(List.of("conforms", "violates", "violates", "violates"), states(o));
    }

    @Test
    void unsignedIntIsAllowedInRlButNotElOrQl() throws Exception {
        var manager = OntologyImports.manager();
        var o = manager.createOntology();
        var f = manager.getOWLDataFactory();
        var p = f.getOWLDataProperty(IRI.create("urn:x:number"));
        manager.addAxiom(o, f.getOWLDeclarationAxiom(p));
        manager.addAxiom(o, f.getOWLDataPropertyRangeAxiom(p,
                f.getOWLDatatype(IRI.create("http://www.w3.org/2001/XMLSchema#unsignedInt"))));
        assertEquals(List.of("conforms", "violates", "violates", "conforms"), states(o));
    }

    @Test
    void singletonRdfIntersectionIsItsOnlyClass() throws Exception {
        var o = OntologyImports.manager().loadOntologyFromOntologyDocument(
                new org.semanticweb.owlapi.io.StringDocumentSource("""
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                <urn:t:A> a owl:Class; owl:equivalentClass [ a owl:Class; owl:intersectionOf (<urn:t:B>) ] .
                <urn:t:B> a owl:Class .
                """));
        assertEquals(List.of("conforms", "conforms", "conforms", "conforms"), states(o));
    }

    @Test
    void emptyKeyReportsTheViolationEvenWithoutAnExpression() throws Exception {
        var manager = OntologyImports.manager();
        var o = manager.createOntology();
        var factory = manager.getOWLDataFactory();
        var item = factory.getOWLClass(IRI.create("urn:sample:Item"));
        manager.addAxiom(o, factory.getOWLDeclarationAxiom(item));
        manager.addAxiom(o, factory.getOWLHasKeyAxiom(item, java.util.Set.of()));
        assertEquals("violates", states(o).get(0));
    }

    private List<String> states(OWLOntology ontology) {
        var result = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(20, 0, 0),
                OwlLoadGaps.of(ontology), () -> false);
        return ((List<?>) result.get("profiles")).stream().map(p -> ((Map<?, ?>) p).get("state").toString()).toList();
    }
}
