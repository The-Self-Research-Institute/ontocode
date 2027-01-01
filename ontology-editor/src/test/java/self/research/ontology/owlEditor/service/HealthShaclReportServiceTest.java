package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.rdf.model.Model;
import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.model.DraftCopyStatus;
import self.research.ontology.owlEditor.model.DraftSession;
import self.research.ontology.owlEditor.repository.DraftPullRequestRepository;
import self.research.ontology.owlEditor.repository.DraftSessionRepository;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;
import self.research.ontology.owlEditor.service.HealthReportService.Scope;

import java.time.Clock;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@SuppressWarnings("unchecked")
class HealthShaclReportServiceTest {

    private static final String EX = "urn:fixture:";
    private static final String PREFIXES = "@prefix sh: <http://www.w3.org/ns/shacl#> . @prefix ex: <urn:fixture:> . ";
    private static final String NAME_RULE = PREFIXES
            + "ex:Shape a sh:NodeShape ; sh:targetClass ex:Person ; sh:property [ sh:path ex:name ; sh:minCount 1 ] .";

    private final SailRepository repository = new SailRepository(new MemoryStore());
    private final DraftSessionRepository sessions = mock(DraftSessionRepository.class);
    private final OntologyVersionStamps stamps = mock(OntologyVersionStamps.class);
    private final SparqlDatasetService dataset = mock(SparqlDatasetService.class);
    private final ProjectMetadataService metadata = mock(ProjectMetadataService.class);
    private final HeavyWorkAdmission admission = mock(HeavyWorkAdmission.class);
    private final AtomicInteger open = new AtomicInteger();
    private HealthReportService reports;
    private HealthReportGraphs graphs;

    @BeforeEach
    void setup() {
        when(dataset.graphTarget("project")).thenReturn(new SparqlDatasetService.ProjectGraphTarget(repository, "urn:public"));
        when(dataset.getDraftGraphUri(eq("project"), anyString())).thenAnswer(call -> "urn:graph:" + call.getArgument(1));
        when(stamps.draftVersion(eq("project"), anyString())).thenReturn("v1");
        when(admission.admit(any(), any(), anyLong())).thenAnswer(call -> {
            open.incrementAndGet();
            var hold = mock(HeavyWorkAdmission.Hold.class);
            doAnswer(closed -> open.decrementAndGet()).when(hold).close();
            return hold;
        });
        savedRevision(0L);
        graphs = new HealthReportGraphs(sessions, mock(DraftPullRequestRepository.class), stamps, mock(StorageManager.class), dataset);
        reports = new HealthReportService(metadata, mock(ProjectImportService.class), new OntologyValidationService(dataset),
                admission, Runnable::run, Clock.systemUTC(), null);
        ReflectionTestUtils.setField(reports, "graphs", graphs);
        var session = mock(DraftSession.class);
        when(session.getCopyStatus()).thenReturn(DraftCopyStatus.READY);
        when(sessions.findByProjectIdAndUserId("project", "alice")).thenReturn(Optional.of(session));
    }

    @AfterEach
    void close() {
        assertEquals(0, open.get());
        repository.shutDown();
    }

    @Test
    void savedReportListsTheProblemInTheStandardFormat() {
        rules("urn:public", NAME_RULE);
        person("urn:public", "Bob");
        var exporter = service(true);
        Model report = parse(exporter.turtle("project", "reader", Scope.SAVED, null, start("reader", Scope.SAVED)));
        assertEquals("false", conforms(report));
        assertTrue(report.contains(null, sh("focusNode"), report.createResource(EX + "Bob")));
        assertTrue(report.contains(null, sh("sourceConstraintComponent"), report.createResource(HealthShaclTrial.SH + "MinCountConstraintComponent")));
    }

    @Test
    void draftReportStaysPrivateToItsOwner() {
        rules("urn:public", NAME_RULE);
        rules("urn:graph:alice", NAME_RULE);
        person("urn:graph:alice", "Secret");
        var exporter = service(true);
        String draftId = start("alice", Scope.DRAFT);
        assertTrue(exporter.turtle("project", "alice", Scope.DRAFT, null, draftId).contains("Secret"));
        assertEquals("REPORT_NOT_FOUND", failure(exporter, "bob", Scope.DRAFT, draftId).code());
        String saved = exporter.turtle("project", "bob", Scope.SAVED, null, start("bob", Scope.SAVED));
        assertFalse(saved.contains("Secret"));
        assertEquals("true", conforms(parse(saved)));
        assertEquals("DRAFT_NOT_READY", assertThrows(ReportError.class,
                () -> reports.startScoped("project", "bob", Scope.DRAFT, null, false, List.of(HealthShaclTrial.CODE))).code());
    }

    @Test
    void reasonsAreExplainedInsteadOfAnEmptyReport() {
        var exporter = service(true);
        assertTrue(failure(exporter, "reader", Scope.SAVED, start("reader", Scope.SAVED)).getMessage().contains("did not finish"));
        assertTrue(failure(service(false), "reader", Scope.SAVED, "report-id").getMessage().contains("no shape rules"));
        rules("urn:public", PREFIXES + "ex:Shape a sh:NodeShape ; sh:targetClass ex:Person ; sh:pattern \"(?=a)\" .");
        exporter = service(true);
        var refused = failure(exporter, "reader", Scope.SAVED, start("reader", Scope.SAVED, true));
        assertEquals(422, refused.httpStatus());
        assertTrue(refused.getMessage().contains("did not finish"));
    }

    @Test
    void anOntologyThatChangesMeanwhileIsNotReported() {
        rules("urn:public", NAME_RULE);
        var exporter = service(true);
        String reportId = start("reader", Scope.SAVED);
        savedRevision(1L);
        assertEquals("STALE_REPORT", failure(exporter, "reader", Scope.SAVED, reportId).code());
    }

    @Test
    void theSpreadsheetListsOneRowPerProblem() {
        rules("urn:public", NAME_RULE);
        person("urn:public", "Bob");
        var exporter = service(true);
        String csv = exporter.csv("project", "reader", Scope.SAVED, null, start("reader", Scope.SAVED));
        assertTrue(csv.startsWith("\uFEFFSeverity,Item,Property,Rule,Message\r\n"));
        assertTrue(csv.contains("Violation," + EX + "Bob," + EX + "name,MinCount,"));
        assertEquals(2, csv.split("\r\n").length);
    }

    @Test
    void spreadsheetCellsCannotRunAsFormulas() {
        assertEquals("'=1+1", HealthShaclReport.cell("=1+1"));
        assertEquals("'@x", HealthShaclReport.cell("@x"));
        assertEquals("'-2", HealthShaclReport.cell("-2"));
        assertEquals("\"a,b\"", HealthShaclReport.cell("a,b"));
        assertEquals("\"say \"\"hi\"\"\"", HealthShaclReport.cell("say \"hi\""));
        assertEquals("", HealthShaclReport.cell(null));
    }

    @Test
    void aBusyServerRefusesBeforeReadingTheProject() {
        rules("urn:public", NAME_RULE);
        var exporter = service(true);
        String reportId = start("reader", Scope.SAVED);
        clearInvocations(dataset);
        doThrow(new BusyException(self.research.ontology.common.admission.RefusalReason.values()[0], "busy", 3_000)).when(admission).admit(any(), any(), anyLong());
        assertThrows(BusyException.class, () -> exporter.turtle("project", "reader", Scope.SAVED, null, reportId));
        verify(dataset, never()).graphTarget(any());
    }

    @Test
    void tooManyResultsAndNoTimeLeftGiveNoReport() {
        Graph data = parse(PREFIXES + "ex:A a ex:Person . ex:B a ex:Person .").getGraph();
        assertEquals("TOO_MANY", HealthShaclReport.build(NAME_RULE, data, soon(), 1).check().reason());
        var late = HealthShaclReport.build(NAME_RULE, data, System.nanoTime() - 1, 100);
        assertEquals(HealthScanOptions.TIME_LIMIT, late.check().reason());
        assertNull(late.report());
    }

    @Test
    void aSmallRuleOrValueCannotGrowIntoAHugeReport() {
        String wordy = PREFIXES + "ex:Shape a sh:NodeShape ; sh:targetClass ex:Person ; sh:property [ sh:path ex:name ; sh:minCount 1 ; sh:message \""
                + "m".repeat(30_000) + "\" ] .";
        var people = new StringBuilder(PREFIXES);
        for (int i = 0; i < 2_000; i++) people.append("ex:P").append(i).append(" a ex:Person . ");
        assertEquals(HealthShaclReport.TOO_LARGE, HealthShaclReport.build(wordy, parse(people.toString()).getGraph(), soon(), 50_000).check().reason());

        var strict = new StringBuilder(PREFIXES + "ex:Shape a sh:NodeShape ; sh:targetClass ex:Person");
        for (int i = 0; i < 20; i++) strict.append(" ; sh:property [ sh:path ex:name ; sh:maxLength ").append(i + 1).append(" ]");
        Graph longName = parse(PREFIXES + "ex:A a ex:Person ; ex:name \"" + "n".repeat(1_000_000) + "\" .").getGraph();
        assertEquals(HealthShaclReport.TOO_LARGE, HealthShaclReport.build(strict + " .", longName, soon(), 50_000).check().reason());
    }

    @Test
    void writingTheFileStopsAtTheTimeLimit() {
        var made = HealthShaclReport.build(NAME_RULE, parse(PREFIXES + "ex:A a ex:Person .").getGraph(), soon(), 100);
        assertThrows(HealthShaclTrial.TrialLimit.class, () -> made.turtle(System.nanoTime() - 1));
        assertTrue(made.turtle(soon()).contains("ValidationReport"));
    }

    @Test
    void sequencesInsideOtherPathsAreOneFlatList() {
        Graph data = parse(PREFIXES + "ex:A a ex:Person .").getGraph();
        for (String path : new String[]{"[ sh:zeroOrMorePath ( ex:a ex:b ex:c ex:d ) ]",
                "[ sh:alternativePath ( ( ex:a ex:b ex:c ) ex:d ) ]", "[ sh:alternativePath ( ex:a ex:b ex:c ex:d ) ]",
                "( ex:a [ sh:alternativePath ( ex:b ex:c ex:d ) ] ex:e )", "[ sh:alternativePath ( ex:a [ sh:alternativePath ( ex:b ex:c ) ] ) ]", "( ex:a [ sh:inversePath ex:b ] ex:c ex:d )"}) {
            String rule = PREFIXES + "ex:Shape a sh:NodeShape ; sh:targetClass ex:Person ; sh:property [ sh:path "
                    + path + " ; sh:minCount 2 ] .";
            Model report = HealthShaclReport.build(rule, data, soon(), 100).report();
            Model expected = parse(PREFIXES + "ex:x sh:resultPath " + path + " .");
            Model actual = ModelFactory.createDefaultModel();
            var result = report.listStatements(null, sh("resultPath"), (org.apache.jena.rdf.model.RDFNode) null).next();
            actual.add(actual.createResource(EX + "x"), sh("resultPath"), result.getObject());
            copy(result.getResource(), actual);
            assertTrue(expected.isIsomorphicWith(actual), path);
        }
    }

    private static void copy(org.apache.jena.rdf.model.Resource node, Model into) {
        for (var row : node.listProperties().toList()) {
            into.add(row);
            if (row.getObject().isAnon()) copy(row.getResource(), into);
        }
    }

    private HealthShaclReportService service(boolean enabled) {
        var trial = new HealthShaclTrial(enabled);
        ReflectionTestUtils.setField(reports, "shacl", trial);
        return new HealthShaclReportService(reports, graphs, trial, admission, mock(ObjectProvider.class));
    }

    private String start(String caller, Scope scope) {
        return start(caller, scope, false);
    }

    private String start(String caller, Scope scope, boolean retry) {
        var page = scope == Scope.SAVED
                ? reports.start("project", caller, retry, List.of(HealthShaclTrial.CODE))
                : reports.startScoped("project", caller, scope, null, retry, List.of(HealthShaclTrial.CODE));
        return page.reportId();
    }

    private ReportError failure(HealthShaclReportService service, String caller, Scope scope, String reportId) {
        return assertThrows(ReportError.class, () -> service.turtle("project", caller, scope, null, reportId));
    }

    private void savedRevision(long revision) {
        when(metadata.readHealthSavedState("project")).thenReturn(saved(revision));
    }

    private static Optional<ProjectMetadataService.HealthSavedState> saved(long revision) {
        return Optional.of(new ProjectMetadataService.HealthSavedState("COMPLETED", revision, null));
    }

    private void rules(String graph, String text) {
        var vf = SimpleValueFactory.getInstance();
        try (var conn = repository.getConnection()) {
            var ontology = vf.createIRI(EX + "ontology");
            conn.add(ontology, RDF.TYPE, org.eclipse.rdf4j.model.vocabulary.OWL.ONTOLOGY, vf.createIRI(graph));
            conn.add(ontology, vf.createIRI(HealthShaclTrial.SHAPES_PROPERTY), vf.createLiteral(text), vf.createIRI(graph));
        }
    }

    private void person(String graph, String name) {
        var vf = SimpleValueFactory.getInstance();
        try (var conn = repository.getConnection()) {
            conn.add(vf.createIRI(EX + name), RDF.TYPE, vf.createIRI(EX + "Person"), vf.createIRI(graph));
        }
    }

    private static Model parse(String turtle) {
        Model model = ModelFactory.createDefaultModel();
        RDFParser.fromString(turtle, Lang.TURTLE).parse(model);
        return model;
    }

    private static String conforms(Model report) {
        return report.listObjectsOfProperty(sh("conforms")).next().asLiteral().getLexicalForm();
    }

    private static org.apache.jena.rdf.model.Property sh(String name) {
        return ModelFactory.createDefaultModel().createProperty(HealthShaclTrial.SH, name);
    }

    private static long soon() {
        return System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
    }
}
