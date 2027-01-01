package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.model.vocabulary.RDFS;
import org.eclipse.rdf4j.model.vocabulary.XSD;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.Test;
import java.util.List;
import java.util.Set;
import static org.junit.jupiter.api.Assertions.*;

class HealthStructureTest {
    private final SimpleValueFactory vf = SimpleValueFactory.getInstance();
    private final org.eclipse.rdf4j.model.IRI saved = vf.createIRI("urn:saved");

    private HealthScanOptions options(int room) {
        return new HealthScanOptions(Set.of(HealthStructure.CODE), System.nanoTime() + 30_000_000_000L,
                room, 1000, HealthScanOptions.QUIET, () -> false);
    }

    @Test
    void realStoreAndStreamAgreeOnMixedInput() {
        var store = new SailRepository(new MemoryStore());
        try (var conn = store.getConnection()) {
            for (int i = 0; i < 24; i++) conn.add(vf.createBNode(), RDF.TYPE, RDF.REST, saved);
            conn.add(RDF.REST, RDF.TYPE, OWL.CLASS, saved);
            conn.add(RDF.REST, RDF.TYPE, OWL.CLASS, vf.createIRI("urn:draft"));
            conn.add(vf.createBNode(), RDF.TYPE, RDF.FIRST, vf.createIRI("urn:draft"));
            conn.add(vf.createBNode(), RDF.REST, vf.createLiteral("nil"), saved);
            conn.add(vf.createBNode(), OWL.ONPROPERTY, vf.createLiteral("p"), saved);
            conn.add(vf.createBNode(), OWL.MINCARDINALITY, vf.createLiteral(-1), saved);
            var p = vf.createIRI("urn:property");
            conn.add(p, RDF.TYPE, OWL.DATATYPEPROPERTY, saved);
            conn.add(p, RDF.TYPE, OWL.OBJECTPROPERTY, saved);
            OntologyValidationService.Select select = (query, seconds, rows, bytes) ->
                    GraphStatementOps.selectCapped(conn, query, List.of(saved.stringValue()), seconds, rows, bytes);
            var graph = HealthGraphScan.run(select, null, options(10));
            var stream = HealthStreamScan.inspect(handler -> conn.export(handler, saved), options(10), 1000);
            assertEquals(5, stream.findings().size());
            assertEquals(stream.findings(), graph.findings());
            assertTrue(graph.findings().stream().anyMatch(f -> f.message().contains("Type statements: 24. Class declarations: 1.")));
            var issues = graph.findings().stream().map(f -> HealthReportEvaluation.issue(f, true)).toList();
            assertEquals(5, issues.stream().map(HealthReportService.Issue::id).distinct().count());
            assertTrue(issues.stream().noneMatch(HealthReportService.Issue::fixAvailable));
            for (var limited : List.of(HealthGraphScan.run(select, null, options(1)),
                    HealthStreamScan.inspect(handler -> conn.export(handler, saved), options(1), 1000))) {
                assertTrue(limited.checks().stream().anyMatch(c -> "TOO_MANY".equals(c.reason())));
                assertTrue(limited.findings().isEmpty());
            }
        } finally {
            store.shutDown();
        }
    }

    @Test
    void reservedNameFindingSaysWhyAndHowToFixIt() {
        var graph = HealthStreamScan.inspect(handler -> {
            handler.handleStatement(vf.createStatement(vf.createBNode(), RDF.TYPE, RDF.REST));
            handler.handleStatement(vf.createStatement(RDF.REST, RDF.TYPE, OWL.CLASS));
        }, options(5), 1000);
        assertEquals(1, graph.findings().size());
        String message = graph.findings().get(0).message();
        assertTrue(message.contains("Type statements: 1. Class declarations: 1."));
        assertTrue(message.contains("rdf:rest for themselves"));
        assertTrue(message.contains("To fix: delete these statements in Code view."));
    }

    @Test
    void cardinalityValuesAreCheckedOnBothPaths() {
        var store = new SailRepository(new MemoryStore());
        try (var conn = store.getConnection()) {
            for (String ok : List.of("0", "+3", "12", "-0", " 2 ", "\t7\n"))
                conn.add(vf.createBNode(), OWL.CARDINALITY, vf.createLiteral(ok, XSD.NON_NEGATIVE_INTEGER), saved);
            conn.add(vf.createBNode(), OWL.CARDINALITY, vf.createLiteral("5", vf.createIRI(XSD.NAMESPACE + "unsignedInt")), saved);
            for (String bad : List.of("-1", "abc", "1.5", ""))
                conn.add(vf.createBNode(), OWL.MINCARDINALITY, vf.createLiteral(bad, XSD.NON_NEGATIVE_INTEGER), saved);
            conn.add(vf.createBNode(), OWL.MINCARDINALITY, vf.createLiteral("2"), saved);
            conn.add(vf.createBNode(), OWL.MINCARDINALITY, vf.createLiteral("2", "en"), saved);
            conn.add(vf.createBNode(), OWL.MINCARDINALITY, vf.createLiteral("2", XSD.STRING), saved);
            conn.add(vf.createBNode(), OWL.MINCARDINALITY, vf.createLiteral("2", XSD.INTEGER), saved);
            conn.add(vf.createBNode(), OWL.MAXCARDINALITY, vf.createIRI("urn:not-a-number"), saved);
            OntologyValidationService.Select select = (query, seconds, rows, bytes) ->
                    GraphStatementOps.selectCapped(conn, query, List.of(saved.stringValue()), seconds, rows, bytes);
            var graph = HealthGraphScan.run(select, null, options(10));
            var stream = HealthStreamScan.inspect(handler -> conn.export(handler, saved), options(10), 1000);
            assertEquals(stream.findings(), graph.findings());
            assertEquals(2, graph.findings().size());
            assertTrue(graph.findings().stream().anyMatch(f -> f.message().contains("Invalid counts: 8.") && f.occurrences() == 8));
            assertTrue(graph.findings().stream().anyMatch(f -> f.message().contains("Invalid counts: 1.") && f.occurrences() == 1));
        } finally {
            store.shutDown();
        }
    }

    @Test
    void realListAndLegalTypesAreClean() {
        var cell = vf.createBNode();
        var graph = HealthStreamScan.inspect(handler -> {
            handler.handleStatement(vf.createStatement(cell, RDF.FIRST, vf.createLiteral("a")));
            handler.handleStatement(vf.createStatement(cell, RDF.REST, RDF.NIL));
            handler.handleStatement(vf.createStatement(cell, RDF.TYPE, RDF.LIST));
            handler.handleStatement(vf.createStatement(cell, RDF.TYPE, vf.createIRI("urn:example:rest")));
            handler.handleStatement(vf.createStatement(cell, OWL.ONPROPERTY, vf.createIRI("urn:p")));
            handler.handleStatement(vf.createStatement(cell, OWL.MINCARDINALITY, vf.createLiteral("0", XSD.NON_NEGATIVE_INTEGER)));
            handler.handleStatement(vf.createStatement(vf.createIRI("urn:p"), RDF.TYPE, OWL.OBJECTPROPERTY));
            handler.handleStatement(vf.createStatement(vf.createIRI("urn:example:rest"), RDF.TYPE, OWL.CLASS));
        }, options(1), 1000);
        assertTrue(graph.findings().isEmpty());
        assertTrue(graph.checks().stream().anyMatch(c -> HealthStructure.CODE.equals(c.code()) && "COMPLETE".equals(c.status())));
    }

    @Test
    void reservedNameUsedInSubclassLinksIsFoundOnBothPaths() {
        var store = new SailRepository(new MemoryStore());
        try (var conn = store.getConnection()) {
            var animal = vf.createIRI("urn:Animal");
            conn.add(animal, RDFS.SUBCLASSOF, RDF.REST, saved);
            conn.add(RDF.REST, RDFS.SUBCLASSOF, animal, saved);
            conn.add(animal, OWL.EQUIVALENTCLASS, RDF.REST, saved);
            conn.add(animal, RDFS.SUBCLASSOF, OWL.THING, saved);
            conn.add(animal, RDFS.SUBCLASSOF, vf.createIRI("urn:Thing"), saved);
            conn.add(animal, RDF.TYPE, OWL.CLASS, saved);
            conn.add(vf.createIRI("urn:Thing"), RDF.TYPE, OWL.CLASS, saved);
            OntologyValidationService.Select select = (query, seconds, rows, bytes) ->
                    GraphStatementOps.selectCapped(conn, query, List.of(saved.stringValue()), seconds, rows, bytes);
            var graph = HealthGraphScan.run(select, null, options(10));
            var stream = HealthStreamScan.inspect(handler -> conn.export(handler, saved), options(10), 1000);
            assertEquals(stream.findings(), graph.findings());
            assertEquals(1, graph.findings().size());
            assertTrue(graph.findings().get(0).message().contains("Subclass or equivalence links: 3."));
            assertEquals(3L, graph.findings().get(0).occurrences());
        } finally {
            store.shutDown();
        }
    }

    @Test
    void circularListsAndIncompleteRestrictionsAreFoundOnBothPaths() {
        var store = new SailRepository(new MemoryStore());
        try (var conn = store.getConnection()) {
            var a = vf.createBNode();
            var b = vf.createBNode();
            var c = vf.createBNode();
            var d = vf.createBNode();
            conn.add(a, RDF.REST, b, saved);
            conn.add(b, RDF.REST, c, saved);
            conn.add(c, RDF.REST, a, saved);
            conn.add(d, RDF.REST, d, saved);
            var e = vf.createBNode();
            var f = vf.createBNode();
            conn.add(e, RDF.REST, f, saved);
            conn.add(f, RDF.REST, RDF.NIL, saved);
            var complete = vf.createBNode();
            conn.add(complete, RDF.TYPE, OWL.RESTRICTION, saved);
            conn.add(complete, OWL.ONPROPERTY, vf.createIRI("urn:p"), saved);
            conn.add(complete, OWL.SOMEVALUESFROM, vf.createIRI("urn:C"), saved);
            var noRule = vf.createBNode();
            conn.add(noRule, RDF.TYPE, OWL.RESTRICTION, saved);
            conn.add(noRule, OWL.ONPROPERTY, vf.createIRI("urn:p"), saved);
            var empty = vf.createBNode();
            conn.add(empty, RDF.TYPE, OWL.RESTRICTION, saved);
            var noProperty = vf.createBNode();
            conn.add(noProperty, RDF.TYPE, OWL.RESTRICTION, saved);
            conn.add(noProperty, OWL.ALLVALUESFROM, vf.createIRI("urn:C"), saved);
            OntologyValidationService.Select select = (query, seconds, rows, bytes) ->
                    GraphStatementOps.selectCapped(conn, query, List.of(saved.stringValue()), seconds, rows, bytes);
            var graph = HealthGraphScan.run(select, null, options(10));
            var stream = HealthStreamScan.inspect(handler -> conn.export(handler, saved), options(10), 1000);
            assertEquals(stream.findings(), graph.findings());
            assertEquals(2, graph.findings().size());
            var restriction = graph.findings().stream().filter(x -> "RESTRICTION".equals(x.entityType())).findFirst().orElseThrow();
            assertTrue(restriction.message().contains("Without a property: 2."));
            assertTrue(restriction.message().contains("allValuesFrom, hasValue, hasSelf or a cardinality): 2."));
            var loop = graph.findings().stream().filter(x -> "LIST_CYCLE".equals(x.entityType())).findFirst().orElseThrow();
            assertEquals(4L, loop.occurrences());
            assertTrue(loop.message().contains("4 list cells loop back"));
            assertTrue(loop.message().contains("rdf:nil"));
        } finally {
            store.shutDown();
        }
    }

    @Test
    void unknownOwlWordsAndDatatypesOutsideOwl2AreFoundOnBothPaths() {
        var store = new SailRepository(new MemoryStore());
        try (var conn = store.getConnection()) {
            var r = vf.createBNode();
            conn.add(r, RDF.TYPE, OWL.RESTRICTION, saved);
            conn.add(r, OWL.ONPROPERTY, vf.createIRI("urn:p"), saved);
            conn.add(r, vf.createIRI(OWL.NAMESPACE + "exactCardinality"), vf.createLiteral("1", XSD.NON_NEGATIVE_INTEGER), saved);
            conn.add(vf.createIRI("urn:A"), vf.createIRI(RDFS.NAMESPACE + "subclassOf"), vf.createIRI("urn:B"), saved);
            conn.add(vf.createIRI("urn:A"), vf.createIRI(RDF.NAMESPACE + "subClassOf"), vf.createIRI("urn:B"), saved);
            conn.add(vf.createIRI("urn:q"), RDF.TYPE, vf.createIRI(OWL.NAMESPACE + "FunctionalObjectProperty"), saved);
            conn.add(vf.createIRI("urn:q"), RDF.TYPE, OWL.FUNCTIONALPROPERTY, saved);
            conn.add(vf.createIRI("urn:n"), vf.createIRI(RDFS.NAMESPACE + "resource"), vf.createLiteral("http://ex.org/a"), saved);
            conn.add(vf.createIRI("urn:m"), vf.createIRI(RDF.NAMESPACE + "_1"), vf.createLiteral("fine"), saved);
            var born = vf.createIRI("urn:born");
            var note = vf.createIRI("urn:note");
            conn.add(born, RDF.TYPE, OWL.DATATYPEPROPERTY, saved);
            conn.add(note, RDF.TYPE, OWL.ANNOTATIONPROPERTY, saved);
            conn.add(born, RDFS.RANGE, XSD.GYEAR, saved);
            conn.add(vf.createIRI("urn:i"), born, vf.createLiteral("1980", XSD.GYEAR), saved);
            conn.add(vf.createIRI("urn:i"), born, vf.createLiteral("2026-03-14", XSD.DATE), saved);
            conn.add(vf.createIRI("urn:i"), born, vf.createLiteral("fine", XSD.STRING), saved);
            conn.add(vf.createIRI("urn:i"), note, vf.createLiteral("2026-03-14", XSD.DATE), saved);
            OntologyValidationService.Select select = (query, seconds, rows, bytes) ->
                    GraphStatementOps.selectCapped(conn, query, List.of(saved.stringValue()), seconds, rows, bytes);
            var graph = HealthGraphScan.run(select, null, options(20));
            var stream = HealthStreamScan.inspect(handler -> conn.export(handler, saved), options(20), 1000);
            assertEquals(stream.findings(), graph.findings());
            var terms = graph.findings().stream().filter(f -> "UNKNOWN_TERM".equals(f.entityType())).toList();
            assertEquals(5, terms.size());
            assertTrue(terms.stream().anyMatch(f -> "rdfs:resource".equals(f.entityLabel()) && f.message().contains("Did you mean rdf:resource (a link")));
            assertTrue(terms.stream().anyMatch(f -> "owl:exactCardinality".equals(f.entityLabel()) && f.message().contains("Did you mean owl:cardinality?")));
            assertTrue(terms.stream().anyMatch(f -> "rdfs:subclassOf".equals(f.entityLabel()) && f.message().contains("Did you mean rdfs:subClassOf?")));
            assertTrue(terms.stream().anyMatch(f -> "rdf:subClassOf".equals(f.entityLabel()) && f.message().contains("correct OWL 2 word")));
            assertTrue(terms.stream().anyMatch(f -> "owl:FunctionalObjectProperty".equals(f.entityLabel()) && f.message().contains("Did you mean owl:FunctionalProperty?") == false));
            var types = graph.findings().stream().filter(f -> "DATATYPE".equals(f.entityType())).toList();
            assertEquals(2, types.size());
            var year = types.stream().filter(f -> "xsd:gYear".equals(f.entityLabel())).findFirst().orElseThrow();
            var date = types.stream().filter(f -> "xsd:date".equals(f.entityLabel())).findFirst().orElseThrow();
            assertEquals(2L, year.occurrences());
            assertEquals(1L, date.occurrences());
            assertTrue(date.message().contains("xsd:dateTime"));
        } finally {
            store.shutDown();
        }
    }

    @Test
    void undeclaredNamesAndMixedUpPropertyKindsAreFoundOnBothPaths() {
        var store = new SailRepository(new MemoryStore());
        try (var conn = store.getConnection()) {
            var cls = vf.createIRI("urn:Known");
            var ghost = vf.createIRI("urn:Ghost");
            var linked = vf.createIRI("urn:linked");
            var held = vf.createIRI("urn:held");
            var creator = vf.createIRI("urn:creator");
            var custom = vf.createIRI("urn:Code");
            var item = vf.createIRI("urn:item");
            conn.add(cls, RDF.TYPE, OWL.CLASS, saved);
            conn.add(item, RDF.TYPE, cls, saved);
            conn.add(item, RDF.TYPE, ghost, saved);
            conn.add(linked, RDF.TYPE, OWL.OBJECTPROPERTY, saved);
            conn.add(held, RDF.TYPE, OWL.DATATYPEPROPERTY, saved);
            conn.add(item, linked, vf.createLiteral("text"), saved);
            conn.add(item, linked, item, saved);
            conn.add(item, held, item, saved);
            conn.add(item, held, vf.createLiteral("fine"), saved);
            conn.add(item, creator, vf.createLiteral("Ada"), saved);
            conn.add(item, held, vf.createLiteral("x1", custom), saved);
            var onto = vf.createIRI("urn:onto");
            conn.add(onto, RDF.TYPE, OWL.ONTOLOGY, saved);
            conn.add(onto, vf.createIRI("urn:license"), vf.createIRI("urn:cc0"), saved);
            conn.add(vf.createBNode(), OWL.INTERSECTIONOF, RDF.NIL, saved);
            conn.add(vf.createBNode(), OWL.UNIONOF, vf.createLiteral("A B"), saved);
            conn.add(item, vf.createIRI("http://www.w3.org/2003/11/swrl#argument3"), item, saved);
            OntologyValidationService.Select select = (query, seconds, rows, bytes) ->
                    GraphStatementOps.selectCapped(conn, query, List.of(saved.stringValue()), seconds, rows, bytes);
            var graph = HealthGraphScan.run(select, null, options(20));
            var stream = HealthStreamScan.inspect(handler -> conn.export(handler, saved), options(20), 1000);
            assertEquals(stream.findings(), graph.findings());
            var byType = graph.findings().stream().collect(java.util.stream.Collectors.toMap(
                    OntologyValidationService.Finding::entityType, f -> f, (a, b) -> a));
            assertTrue(byType.get("UNDECLARED_PROPERTY").message().contains("creator"));
            assertTrue(byType.get("UNDECLARED_PROPERTY").message().contains("license"));
            assertEquals(1, graph.findings().stream().filter(f -> "EMPTY_LIST".equals(f.entityType())
                    && "owl:intersectionOf".equals(f.entityLabel())).count());
            assertEquals(1, graph.findings().stream().filter(f -> "EMPTY_LIST".equals(f.entityType())
                    && "owl:unionOf".equals(f.entityLabel())).count());
            assertTrue(graph.findings().stream().anyMatch(f -> "swrl:argument3".equals(f.entityLabel())));
            assertTrue(byType.get("UNDECLARED_CLASS").message().contains("Ghost"));
            assertFalse(byType.get("UNDECLARED_CLASS").message().contains("Known"));
            assertTrue(byType.get("UNDECLARED_DATATYPE").message().contains("Code"));
            assertEquals(1L, byType.get("OBJECT_PROPERTY_WITH_VALUE").occurrences());
            assertEquals(1L, byType.get("DATA_PROPERTY_WITH_THING").occurrences());
        } finally {
            store.shutDown();
        }
    }

    @Test
    void longListsAndCompleteRestrictionsAreClean() {
        var graph = HealthStreamScan.inspect(handler -> {
            var previous = vf.createBNode();
            for (int i = 0; i < 2000; i++) {
                var next = vf.createBNode();
                handler.handleStatement(vf.createStatement(previous, RDF.REST, next));
                previous = next;
            }
            handler.handleStatement(vf.createStatement(previous, RDF.REST, RDF.NIL));
            var restriction = vf.createBNode();
            handler.handleStatement(vf.createStatement(restriction, RDF.TYPE, OWL.RESTRICTION));
            handler.handleStatement(vf.createStatement(restriction, OWL.ONPROPERTY, vf.createIRI("urn:p")));
            handler.handleStatement(vf.createStatement(restriction, OWL.HASVALUE, vf.createLiteral("x")));
        }, options(1), 10_000);
        assertTrue(graph.findings().isEmpty());
    }

    @Test
    void aLoopIsStillFoundWhenTheListLinksPassTheLimit() {
        var graph = HealthStreamScan.inspect(handler -> {
            var a = vf.createBNode();
            var b = vf.createBNode();
            handler.handleStatement(vf.createStatement(a, RDF.REST, b));
            handler.handleStatement(vf.createStatement(b, RDF.REST, a));
            var previous = vf.createBNode();
            for (int i = 0; i < 50_001; i++) {
                var next = vf.createBNode();
                handler.handleStatement(vf.createStatement(previous, RDF.REST, next));
                previous = next;
            }
        }, options(5), 100_000);
        assertEquals(1, graph.findings().size());
        assertEquals(HealthReportService.Status.INCOMPLETE, HealthRunResults.status(graph.checks()));
        assertEquals(2L, graph.findings().get(0).occurrences());
        assertTrue(graph.findings().get(0).message().contains("Only the first 50,000 list links were examined."));
    }

    @Test
    void repeatedStatementsAreCountedOnceEvenAfterFiftyThousandOthers() {
        var repeated = vf.createStatement(vf.createBNode(), RDF.TYPE, RDF.REST);
        var graph = HealthStreamScan.inspect(handler -> {
            for (int i = 0; i < 60_000; i++) handler.handleStatement(vf.createStatement(vf.createBNode(), RDF.TYPE, RDF.REST));
            handler.handleStatement(repeated);
            handler.handleStatement(repeated);
        }, options(5), 100_000);
        assertEquals(60_001L, graph.findings().get(0).occurrences());
        assertFalse(graph.findings().get(0).message().contains("may be slightly high"));
    }

    @Test
    void aFileBeyondTheMemoryBudgetSaysWhichChecksWereSkipped() {
        var structure = new HealthStructure(10);
        for (int i = 0; i < 11; i++) structure.accept(vf.createIRI("urn:c" + i), RDF.TYPE.stringValue(), OWL.CLASS);
        var out = new java.util.ArrayList<OntologyValidationService.Finding>();
        assertEquals(HealthStructure.PARTIAL, structure.emit(out, 10));
        var limit = out.stream().filter(f -> "CHECK_LIMIT".equals(f.entityType())).findFirst().orElseThrow();
        assertTrue(limit.message().contains("more than 10 names"));
        assertTrue(limit.message().contains("undeclared properties, classes and datatypes"));
    }

    @Test
    void moreStatementsThanTheDuplicateFilterHoldsStillGiveAFinding() {
        var graph = HealthStreamScan.inspect(handler -> {
            for (int i = 0; i < 400_001; i++) handler.handleStatement(vf.createStatement(vf.createBNode(), RDF.TYPE, RDF.REST));
        }, options(5), 100_000);
        assertEquals(1, graph.findings().size());
        assertEquals(400_001L, graph.findings().get(0).occurrences());
        assertTrue(graph.findings().get(0).message().contains("may be slightly high"));
        assertTrue(graph.checks().stream().anyMatch(c -> HealthStructure.CODE.equals(c.code()) && "UNAVAILABLE".equals(c.status())));
    }

    @Test
    void cappedStoreCannotReportCleanEvenWithoutFindings() {
        var graph = HealthGraphScan.run((query, seconds, rows, bytes) ->
                new SparqlDatasetService.CappedSparqlResult(List.of(), List.of(), query.contains("SELECT ?p ?total"), null),
                null, options(10));
        assertEquals(HealthReportService.Status.INCOMPLETE, HealthRunResults.status(graph.checks()));
        assertTrue(graph.checks().stream().anyMatch(c -> HealthStructure.PARTIAL.equals(c.reason())));
    }

    @Test
    void repeatedDeclarationsAtTheBudgetDoNotSkipChecks() {
        var structure = new HealthStructure(1);
        for (int i = 0; i < 2; i++) structure.accept(saved, RDF.TYPE.stringValue(), OWL.CLASS);
        assertNull(structure.emit(new java.util.ArrayList<>(), 10));
    }

    @Test
    void anUnexaminedVocabularyTermCannotGiveACleanReport() {
        var graph = HealthStreamScan.inspect(handler -> {
            for (int i = 0; i < 5001; i++) {
                handler.handleStatement(vf.createStatement(saved, vf.createIRI(RDF.NAMESPACE + "_" + (i + 1)), saved));
            }
            handler.handleStatement(vf.createStatement(saved, vf.createIRI(RDF.NAMESPACE + "unknownWord"), saved));
        }, options(10), 10000);
        assertEquals(HealthReportService.Status.INCOMPLETE, HealthRunResults.status(graph.checks()));
        assertTrue(graph.checks().stream().anyMatch(c -> HealthStructure.PARTIAL.equals(c.reason())));
    }
}
