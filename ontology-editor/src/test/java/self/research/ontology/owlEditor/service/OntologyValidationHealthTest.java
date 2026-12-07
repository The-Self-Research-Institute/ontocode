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

        var result = validator.inspectSavedGraph("project", HealthScanOptions.all());
        assertTrue(result.checks().stream().allMatch(check -> check.status().equals("COMPLETE")), result.checks().toString());
        assertEquals(Set.of(a.stringValue(), b.stringValue()), entities(result, "SUBCLASS_CYCLE"));
        assertEquals(Set.of(b.stringValue(), c.stringValue(), property.stringValue()), entities(result, "MISSING_LABEL"));
        assertEquals("DATA_PROPERTY", result.findings().stream().filter(issue -> issue.code().equals("UNUSED_PROPERTY"))
                .findFirst().orElseThrow().entityType());
    }

    @Test
    void legacyLimitStaysAndHealthListsAnImportItCouldNotCheck() {
        IntStream.range(0, 130).forEach(i -> conn.add(iri("class" + i), RDF.TYPE, OWL.CLASS, saved));
        conn.add(iri("ontology"), OWL.IMPORTS, iri("unverified"), saved);

        var legacy = validator.validateOntology("project").block();
        assertEquals(100, ((List<?>) legacy.get("missingLabels")).size());
        var full = validator.inspectSavedGraph("project", HealthScanOptions.all());
        assertEquals(130, entities(full, "MISSING_LABEL").size());
        assertTrue(entities(full, "BROKEN_IMPORT").isEmpty());
        assertEquals("COMPLETE", check(full, "IMPORT_RESOLUTION").status());
        assertEquals(Set.of(iri("unverified").stringValue()), entities(full, "IMPORT_NOT_CHECKED"));

        var capped = validator.inspectSavedGraph("project", options(System.nanoTime() + 60_000_000_000L, 6));
        assertEquals("FAILED", check(capped, "MISSING_LABEL").status());
        assertEquals("TOO_MANY", check(capped, "MISSING_LABEL").reason());
        assertTrue(entities(capped, "MISSING_LABEL").isEmpty(), capped.findings().toString());
        assertTrue(capped.checks().stream().noneMatch(item -> item.status().equals("INCOMPLETE")));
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

        var result = validator.inspectSavedGraph("project", HealthScanOptions.all());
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

        var result = validator.inspectSavedGraph("project", HealthScanOptions.all());
        assertTrue(result.checks().stream().allMatch(check -> check.status().equals("COMPLETE")), result.checks().toString());
        assertEquals(Set.of(isolated.stringValue()), entities(result, "ISOLATED_CLASS"));
    }

    @Test
    void classesUsedInListsRestrictionsOrPropertyAxiomsAreNotIsolated() {
        IRI inUnion = iri("Cat"), deepInUnion = iri("Dog"), inDisjointGroup = iri("Fish"), domain = iri("Owner"),
                range = iri("Pet"), allFiller = iri("Bone"), qualified = iri("Leg"), complement = iri("NotPet"),
                withOneOf = iri("Colour"), alone = iri("Unused"), property = iri("owns");
        List.of(inUnion, deepInUnion, inDisjointGroup, domain, range, allFiller, qualified, complement, withOneOf, alone)
                .forEach(entity -> conn.add(entity, RDF.TYPE, OWL.CLASS, saved));
        var union = vf.createBNode();
        var first = vf.createBNode();
        var second = vf.createBNode();
        conn.add(union, OWL.UNIONOF, first, saved);
        conn.add(first, RDF.FIRST, inUnion, saved);
        conn.add(first, RDF.REST, second, saved);
        conn.add(second, RDF.FIRST, deepInUnion, saved);
        conn.add(second, RDF.REST, RDF.NIL, saved);
        var group = vf.createBNode();
        var members = vf.createBNode();
        conn.add(group, RDF.TYPE, OWL.ALLDISJOINTCLASSES, saved);
        conn.add(group, OWL.MEMBERS, members, saved);
        conn.add(members, RDF.FIRST, inDisjointGroup, saved);
        conn.add(members, RDF.REST, RDF.NIL, saved);
        conn.add(property, RDFS.DOMAIN, domain, saved);
        conn.add(property, RDFS.RANGE, range, saved);
        var restriction = vf.createBNode();
        conn.add(restriction, OWL.ALLVALUESFROM, allFiller, saved);
        conn.add(restriction, OWL.ONCLASS, qualified, saved);
        conn.add(vf.createBNode(), OWL.COMPLEMENTOF, complement, saved);
        conn.add(withOneOf, OWL.ONEOF, vf.createBNode(), saved);

        var result = validator.inspectSavedGraph("project", HealthScanOptions.all());
        assertEquals("COMPLETE", check(result, "ISOLATED_CLASS").status());
        assertEquals(Set.of(alone.stringValue()), entities(result, "ISOLATED_CLASS"));
    }

    @Test
    void aCheckCutByTheRunLimitKeepsNoPartialResultsAndTheFinishedChecksKeepAll() {
        conn.add(iri("Lonely"), RDF.TYPE, OWL.CLASS, saved);
        OntologyValidationService.Select select = (query, timeout, rows, bytes) -> {
            if (query.contains("?in ?entity")) throw new org.eclipse.rdf4j.query.QueryInterruptedException("slow");
            return GraphStatementOps.selectCapped(conn, query, List.of(saved.stringValue()), timeout, rows, bytes);
        };

        var result = validator.inspectGraph(HealthScanOptions.all(), select, null);
        assertEquals("NOT_RUN", check(result, "ISOLATED_CLASS").status());
        assertEquals("TIME_LIMIT", check(result, "ISOLATED_CLASS").reason());
        assertTrue(entities(result, "ISOLATED_CLASS").isEmpty());
        assertEquals(Set.of(iri("Lonely").stringValue()), entities(result, "MISSING_LABEL"));
        assertEquals("COMPLETE", check(result, "MISSING_LABEL").status());
        assertNotNull(check(result, "MISSING_LABEL").durationMs());
    }

    @Test
    void whenTheRunLimitPassesTheRestAreMarkedNotFinishedAndTheListenerHearsEachOne() {
        conn.add(iri("Lonely"), RDF.TYPE, OWL.CLASS, saved);
        OntologyValidationService.Select select = (query, timeout, rows, bytes) -> {
            if (query.contains("?child rdfs:subClassOf ?parent")) {
                try {
                    Thread.sleep(1_100);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
            return GraphStatementOps.selectCapped(conn, query, List.of(saved.stringValue()), timeout, rows, bytes);
        };
        var heard = new java.util.ArrayList<String>();
        var listener = new HealthScanOptions.Listener() {
            @Override
            public void finished(HealthReportService.CheckResult result, List<OntologyValidationService.Finding> findings) {
                heard.add(result.code() + ":" + result.status());
            }
        };
        var options = new HealthScanOptions(Set.copyOf(HealthGraphScan.ORDER), System.nanoTime() + 1_000_000_000L,
                1_000, 1_000, listener, () -> false);

        var result = validator.inspectGraph(options, select, null);
        assertEquals("COMPLETE", check(result, "SUBCLASS_CYCLE").status());
        assertTrue(result.checks().stream().filter(item -> !item.code().equals("SUBCLASS_CYCLE"))
                .allMatch(item -> item.status().equals("NOT_RUN") && "TIME_LIMIT".equals(item.reason())), result.checks().toString());
        assertTrue(result.findings().isEmpty());
        assertEquals(7, heard.size());
    }

    @Test
    void onlyPickedChecksRunAndStopSkipsTheRest() {
        conn.add(iri("Lonely"), RDF.TYPE, OWL.CLASS, saved);
        var queries = new java.util.ArrayList<String>();
        OntologyValidationService.Select select = (query, timeout, rows, bytes) -> {
            queries.add(query);
            return GraphStatementOps.selectCapped(conn, query, List.of(saved.stringValue()), timeout, rows, bytes);
        };
        var stop = new java.util.concurrent.atomic.AtomicBoolean();
        var listener = new HealthScanOptions.Listener() {
            @Override
            public void finished(HealthReportService.CheckResult result, List<OntologyValidationService.Finding> findings) {
                stop.set(true);
            }
        };
        var picked = Set.of("MISSING_LABEL", "ISOLATED_CLASS");
        var result = validator.inspectGraph(HealthScanOptions.of(picked, listener, stop::get), select, null);

        assertEquals(1, queries.size());
        assertEquals("COMPLETE", check(result, "MISSING_LABEL").status());
        assertEquals("STOPPED", check(result, "ISOLATED_CLASS").reason());
        assertEquals("NOT_RUN", check(result, "SUBCLASS_CYCLE").status());
        assertNull(check(result, "SUBCLASS_CYCLE").reason());
        assertEquals(Set.of(iri("Lonely").stringValue()), entities(result, "MISSING_LABEL"));
    }

    @Test
    void findsDeprecatedTermsThatAreStillUsedAndCountsTheirUses() {
        IRI old = iri("OldSensor"), unused = iri("Retired"), live = iri("Sensor"), notDeprecated = iri("Flagged"),
                oldProperty = iri("measuredBy"), replacement = iri("NewSensor");
        List.of(old, unused, live, notDeprecated, replacement).forEach(entity -> conn.add(entity, RDF.TYPE, OWL.CLASS, saved));
        conn.add(oldProperty, RDF.TYPE, OWL.OBJECTPROPERTY, saved);
        conn.add(old, OWL.DEPRECATED, vf.createLiteral(true), saved);
        conn.add(unused, OWL.DEPRECATED, vf.createLiteral("true"), saved);
        conn.add(notDeprecated, OWL.DEPRECATED, vf.createLiteral(false), saved);
        conn.add(oldProperty, OWL.DEPRECATED, vf.createLiteral("1", org.eclipse.rdf4j.model.vocabulary.XSD.BOOLEAN), saved);
        conn.add(live, RDFS.SUBCLASSOF, old, saved);
        conn.add(iri("probe1"), RDF.TYPE, old, saved);
        conn.add(old, RDFS.LABEL, vf.createLiteral("old sensor", "en"), saved);
        conn.add(old, RDFS.SUBCLASSOF, live, saved);
        conn.add(old, OWL.EQUIVALENTCLASS, replacement, saved);
        conn.add(replacement, OWL.EQUIVALENTCLASS, old, saved);
        conn.add(notDeprecated, RDFS.SUBCLASSOF, live, saved);
        conn.add(iri("probe1"), oldProperty, iri("probe2"), saved);
        var restriction = vf.createBNode();
        conn.add(restriction, OWL.ONPROPERTY, oldProperty, saved);
        conn.add(iri("draftUser"), RDFS.SUBCLASSOF, unused, privateDraft);

        var result = validator.inspectSavedGraph("project", HealthScanOptions.all());
        assertEquals("COMPLETE", check(result, "DEPRECATED_IN_USE").status());
        assertEquals(Set.of(old.stringValue(), oldProperty.stringValue()), entities(result, "DEPRECATED_IN_USE"));
        var oldFinding = finding(result, "DEPRECATED_IN_USE", old);
        assertEquals("Marked deprecated but still used in 2 places.", oldFinding.message());
        assertEquals("old sensor", oldFinding.entityLabel());
        assertEquals("CLASS", oldFinding.entityType());
        assertEquals("OBJECT_PROPERTY", finding(result, "DEPRECATED_IN_USE", oldProperty).entityType());
    }

    @Test
    void flagsLabelsWhoseLanguagesDoNotAddUp() {
        IRI twoPreferred = iri("heart"), twoLabels = iri("lung"), mixed = iri("Herz"), fine = iri("liver"),
                allUntagged = iri("kidney"), sameTextBothKinds = iri("brain");
        List.of(twoPreferred, twoLabels, mixed, fine, allUntagged, sameTextBothKinds)
                .forEach(entity -> conn.add(entity, RDF.TYPE, OWL.CLASS, saved));
        conn.add(twoPreferred, SKOS.PREF_LABEL, vf.createLiteral("heart", "en"), saved);
        conn.add(twoPreferred, SKOS.PREF_LABEL, vf.createLiteral("cardiac organ", "en"), saved);
        conn.add(twoLabels, RDFS.LABEL, vf.createLiteral("lung", "en"), saved);
        conn.add(twoLabels, RDFS.LABEL, vf.createLiteral("pulmo", "en"), saved);
        conn.add(mixed, RDFS.LABEL, vf.createLiteral("Herz", "de"), saved);
        conn.add(mixed, RDFS.LABEL, vf.createLiteral("heart"), saved);
        conn.add(fine, RDFS.LABEL, vf.createLiteral("liver", "en"), saved);
        conn.add(fine, RDFS.LABEL, vf.createLiteral("Leber", "de"), saved);
        conn.add(fine, SKOS.PREF_LABEL, vf.createLiteral("hepar", "en"), saved);
        conn.add(allUntagged, RDFS.LABEL, vf.createLiteral("kidney"), saved);
        conn.add(sameTextBothKinds, RDFS.LABEL, vf.createLiteral("brain", "en"), saved);
        conn.add(sameTextBothKinds, SKOS.PREF_LABEL, vf.createLiteral("brain", "en"), saved);
        conn.add(fine, RDFS.LABEL, vf.createLiteral("hepar", "en"), privateDraft);

        var result = validator.inspectSavedGraph("project", HealthScanOptions.all());
        assertEquals("COMPLETE", check(result, "LABEL_LANGUAGE").status());
        assertEquals(Set.of(twoPreferred.stringValue(), twoLabels.stringValue(), mixed.stringValue()),
                entities(result, "LABEL_LANGUAGE"));
        assertEquals("Two preferred labels share a language.", finding(result, "LABEL_LANGUAGE", twoPreferred).message());
        assertEquals("Two labels share a language.", finding(result, "LABEL_LANGUAGE", twoLabels).message());
        assertEquals("Some labels have a language tag and some do not.", finding(result, "LABEL_LANGUAGE", mixed).message());
    }

    private static OntologyValidationService.Finding finding(OntologyValidationService.HealthFindings report, String code, IRI entity) {
        return report.findings().stream()
                .filter(issue -> code.equals(issue.code()) && entity.stringValue().equals(issue.entityIri()))
                .findFirst().orElseThrow();
    }

    private IRI iri(String local) {
        return vf.createIRI("urn:health:" + local);
    }

    private static HealthScanOptions options(long deadline, int maxIssues) {
        return new HealthScanOptions(Set.copyOf(HealthGraphScan.ORDER), deadline, maxIssues, 1_000,
                HealthScanOptions.QUIET, () -> false);
    }

    private static HealthReportService.CheckResult check(OntologyValidationService.HealthFindings report, String code) {
        return report.checks().stream().filter(item -> item.code().equals(code)).findFirst().orElseThrow();
    }

    private static Set<String> entities(OntologyValidationService.HealthFindings report, String code) {
        return report.findings().stream().filter(issue -> code.equals(issue.code()))
                .map(OntologyValidationService.Finding::entityIri).collect(Collectors.toSet());
    }
}
