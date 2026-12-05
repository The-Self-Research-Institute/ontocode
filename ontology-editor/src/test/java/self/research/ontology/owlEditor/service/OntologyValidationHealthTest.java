package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.model.vocabulary.RDFS;
import org.eclipse.rdf4j.model.vocabulary.SKOS;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class OntologyValidationHealthTest {
    private final SimpleValueFactory vf = SimpleValueFactory.getInstance();
    private final IRI saved = iri("saved");
    private final IRI privateDraft = iri("draft");
    private final SailRepository store = new SailRepository(new MemoryStore());
    private RepositoryConnection conn;
    private OntologyValidationService validator;

    @BeforeEach
    void setUp() {
        conn = store.getConnection();
        var dataset = mock(SparqlDatasetService.class);
        when(dataset.execSelectCapped(eq("project"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenAnswer(call -> GraphStatementOps.selectCapped(conn, call.getArgument(1), List.of(saved.stringValue()),
                        call.getArgument(2), call.getArgument(3), call.getArgument(4)));
        when(dataset.execSelect(eq("project"), anyString())).thenAnswer(call -> {
            var query = conn.prepareTupleQuery(call.getArgument(1, String.class));
            var scope = new org.eclipse.rdf4j.query.impl.SimpleDataset();
            scope.addDefaultGraph(saved);
            query.setDataset(scope);
            return query.evaluate();
        });
        validator = new OntologyValidationService(dataset);
    }

    @AfterEach
    void tearDown() {
        conn.close();
        store.shutDown();
    }

    @Test
    void countsSkosLabelsAndReportsOnlyNamedAssertedCycles() {
        IRI a = iri("a"), b = iri("b"), c = iri("c"), property = iri("measurement");
        List.of(a, b, c).forEach(entity -> conn.add(entity, RDF.TYPE, OWL.CLASS, saved));
        conn.add(property, RDF.TYPE, OWL.DATATYPEPROPERTY, saved);
        conn.add(a, SKOS.PREF_LABEL, vf.createLiteral("Preferred", "en"), saved);
        conn.add(a, RDFS.SUBCLASSOF, b, saved);
        conn.add(b, RDFS.SUBCLASSOF, a, saved);
        conn.add(c, RDFS.SUBCLASSOF, a, saved);
        var anonymous = vf.createBNode();
        conn.add(c, RDFS.SUBCLASSOF, anonymous, saved);
        conn.add(anonymous, RDFS.SUBCLASSOF, c, saved);
        conn.add(a, RDFS.SUBCLASSOF, c, privateDraft);
        conn.add(iri("onlyDraft"), RDF.TYPE, OWL.CLASS, privateDraft);

        var result = validator.inspectSavedGraph("project", 2_000, 512 * 1024, 20);
        assertTrue(result.checks().stream().allMatch(check -> check.status().equals("COMPLETE")), result.checks().toString());
        assertEquals(Set.of(a.stringValue(), b.stringValue()), entities(result, "SUBCLASS_CYCLE"));
        assertEquals(Set.of(b.stringValue(), c.stringValue(), property.stringValue()), entities(result, "MISSING_LABEL"));
        assertEquals("DATA_PROPERTY", result.findings().stream().filter(issue -> issue.code().equals("UNUSED_PROPERTY"))
                .findFirst().orElseThrow().entityType());
    }

    @Test
    void legacyLimitStaysAndHealthSurfacesItsOwnCapAndUnverifiedImport() {
        IntStream.range(0, 130).forEach(i -> conn.add(iri("class" + i), RDF.TYPE, OWL.CLASS, saved));
        conn.add(iri("ontology"), OWL.IMPORTS, iri("unverified"), saved);

        var legacy = validator.validateOntology("project").block();
        assertEquals(100, ((List<?>) legacy.get("missingLabels")).size());
        var full = validator.inspectSavedGraph("project", 2_000, 512 * 1024, 20);
        assertEquals(130, entities(full, "MISSING_LABEL").size());
        assertTrue(entities(full, "BROKEN_IMPORT").isEmpty());
        assertTrue(full.checks().contains(new HealthReportService.CheckResult(
                "IMPORT_RESOLUTION", "UNAVAILABLE", "IMPORT_RESOLUTION_UNVERIFIED")));

        var capped = validator.inspectSavedGraph("project", 6, 512 * 1024, 20);
        assertEquals(6, capped.findings().size());
        assertTrue(capped.checks().stream().anyMatch(check -> check.status().equals("INCOMPLETE")));
    }

    @Test
    void countsPropertyAssertionsRestrictionsAndAxiomReferencesAsUses() {
        IRI ordinary = iri("ordinary"), restricted = iri("eats"), inverse = iri("inverse"), chain = iri("chain"),
                deprecated = iri("deprecated"), genuinelyUnused = iri("unused");
        List.of(ordinary, restricted, inverse, chain, deprecated, genuinelyUnused)
                .forEach(property -> conn.add(property, RDF.TYPE, OWL.OBJECTPROPERTY, saved));
        conn.add(ordinary, ordinary, iri("onItself"), saved);
        conn.add(vf.createBNode(), OWL.ONPROPERTY, restricted, saved);
        conn.add(inverse, OWL.INVERSEOF, iri("otherProperty"), saved);
        var chainList = vf.createBNode();
        conn.add(iri("otherProperty"), OWL.PROPERTYCHAINAXIOM, chainList, saved);
        conn.add(chainList, RDF.FIRST, chain, saved);
        conn.add(chainList, RDF.REST, RDF.NIL, saved);
        conn.add(deprecated, OWL.DEPRECATED, vf.createLiteral(true), saved);
        conn.add(iri("onlyInDraft"), genuinelyUnused, iri("value"), privateDraft);

        var result = validator.inspectSavedGraph("project", 2_000, 512 * 1024, 20);
        assertTrue(result.checks().stream().allMatch(check -> check.status().equals("COMPLETE")), result.checks().toString());
        assertEquals(Set.of(deprecated.stringValue(), genuinelyUnused.stringValue()), entities(result, "UNUSED_PROPERTY"));
    }

    @Test
    void equivalentClassesAndRestrictionFillersAreNotIsolated() {
        IRI a = iri("Carnivore"), b = iri("MeatEater"), filler = iri("Animal"), isolated = iri("UnusedClass");
        List.of(a, b, filler, isolated).forEach(entity -> conn.add(entity, RDF.TYPE, OWL.CLASS, saved));
        conn.add(a, OWL.EQUIVALENTCLASS, b, saved);
        var restriction = vf.createBNode();
        conn.add(a, OWL.EQUIVALENTCLASS, restriction, saved);
        conn.add(restriction, RDF.TYPE, OWL.RESTRICTION, saved);
        conn.add(restriction, OWL.ONPROPERTY, iri("eats"), saved);
        conn.add(restriction, OWL.SOMEVALUESFROM, filler, saved);
        conn.add(isolated, OWL.EQUIVALENTCLASS, a, privateDraft);

        var result = validator.inspectSavedGraph("project", 2_000, 512 * 1024, 20);
        assertTrue(result.checks().stream().allMatch(check -> check.status().equals("COMPLETE")), result.checks().toString());
        assertEquals(Set.of(isolated.stringValue()), entities(result, "ISOLATED_CLASS"));
    }

    private IRI iri(String local) {
        return vf.createIRI("urn:health:" + local);
    }

    private static Set<String> entities(OntologyValidationService.HealthFindings report, String code) {
        return report.findings().stream().filter(issue -> code.equals(issue.code()))
                .map(OntologyValidationService.Finding::entityIri).collect(Collectors.toSet());
    }
}
