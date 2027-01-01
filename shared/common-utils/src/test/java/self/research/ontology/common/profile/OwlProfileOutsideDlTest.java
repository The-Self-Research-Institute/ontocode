package self.research.ontology.common.profile;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.semanticweb.owlapi.formats.NTriplesDocumentFormat;
import org.semanticweb.owlapi.io.StreamDocumentSource;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import self.research.ontology.common.owl.OntologyImports;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OwlProfileOutsideDlTest {

    private static final String TYPE = " <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> ";
    private static final String OWL = "http://www.w3.org/2002/07/owl#";
    private static final String HEADER = "<urn:x>" + TYPE + "<" + OWL + "Ontology> .\n";
    private static final String CLASS_A = "<urn:x#A>" + TYPE + "<" + OWL + "Class> .\n";
    private static final String CLASS_B = "<urn:x#B>" + TYPE + "<" + OWL + "Class> .\n";
    private static final String A_EQUIVALENT_B = "<urn:x#A> <" + OWL + "equivalentClass> <urn:x#B> .\n";
    private static final String UNDECLARED = "<urn:x#C> <" + OWL + "equivalentClass> <urn:x#D> .\n";

    private static InputStream stream(String text) {
        return new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8));
    }

    private static OWLOntology load(OWLOntologyManager manager, String triples) throws Exception {
        OntologyHeaderWatch watched = new OntologyHeaderWatch(stream(triples));
        OWLOntology ontology = manager.loadOntologyFromOntologyDocument(new StreamDocumentSource(watched,
                IRI.create("urn:load"), new NTriplesDocumentFormat(), "application/n-triples"));
        watched.recordOn(ontology);
        return ontology;
    }

    private static OWLOntology load(String triples) throws Exception {
        return load(OntologyImports.manager(), triples);
    }

    private static Map<String, Object> report(OWLOntology ontology, String... moreGaps) {
        List<String> gaps = new ArrayList<>(OwlLoadGaps.of(ontology));
        gaps.addAll(List.of(moreGaps));
        return OwlProfileChecker.check(ontology, null, new OwlProfileLimits(1, 50, 0), gaps, () -> false);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> profiles(Map<String, Object> report) {
        return (List<Map<String, Object>>) report.get("profiles");
    }

    private static List<Object> states(Map<String, Object> report) {
        return profiles(report).stream().map(profile -> profile.get("state")).distinct().toList();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> firstProblem(Map<String, Object> report) {
        return ((List<Map<String, Object>>) profiles(report).get(0).get("violations")).get(0);
    }

    @Test
    void aFileWithoutAHeaderFitsNoProfileAndSaysWhy() throws Exception {
        Map<String, Object> report = report(load(CLASS_A));

        assertEquals(List.of(OwlProfileChecker.VIOLATES), states(report));
        assertEquals(Boolean.TRUE, report.get("complete"));
        Map<String, Object> problem = firstProblem(report);
        assertEquals("The ontology header is missing", problem.get("message"));
        assertEquals("An OWL 2 file must contain one owl:Ontology entry that says which ontology it is, and this one has none",
                problem.get("detail"));
        assertNull(problem.get("axiom"));
        assertNull(problem.get("entityIri"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"<urn:x>", "_:o"})
    void aNamedOrUnnamedHeaderIsEnough(String subject) throws Exception {
        Map<String, Object> report = report(load(CLASS_A + subject + TYPE + "<" + OWL + "Ontology> .\n"));

        assertEquals(List.of(OwlProfileChecker.CONFORMS), states(report));
    }

    @Test
    void aHeaderOnlyInTheImportDoesNotCountForTheFileAndAnImportWithoutOneIsNotBlamed(@TempDir Path directory) throws Exception {
        Path imported = Files.writeString(directory.resolve("imported.nt"), CLASS_B);
        String imports = "<urn:x> <" + OWL + "imports> <http://example.org/imported> .\n";

        assertEquals(List.of(OwlProfileChecker.CONFORMS), states(report(load(mapped(imported), HEADER + imports + CLASS_A))));

        Files.writeString(imported, "<http://example.org/imported>" + TYPE + "<" + OWL + "Ontology> .\n" + CLASS_B);
        Map<String, Object> report = report(load(mapped(imported), imports + CLASS_A));
        assertEquals(List.of(OwlProfileChecker.VIOLATES), states(report));
        assertEquals("The ontology header is missing", firstProblem(report).get("message"));
    }

    private static OWLOntologyManager mapped(Path imported) {
        OWLOntologyManager manager = OntologyImports.manager();
        manager.getIRIMappers().clear();
        manager.getIRIMappers().add(iri -> IRI.create(imported.toUri()));
        return manager;
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "\n", "# nothing here\n"})
    void anEmptyProjectIsNotBlamedForAMissingHeader(String empty) throws Exception {
        Map<String, Object> report = report(load(empty));

        assertEquals(List.of(OwlProfileChecker.INDETERMINATE), states(report));
        assertEquals(0, profiles(report).get(0).get("violationCount"));
    }

    @Test
    void anOntologyWhoseTriplesWereNotWatchedIsNotBlamed() throws Exception {
        OWLOntology ontology = OntologyImports.manager().loadOntologyFromOntologyDocument(new StringDocumentSource(CLASS_A,
                IRI.create("urn:load"), new NTriplesDocumentFormat(), "application/n-triples"));

        assertEquals(List.of(OwlProfileChecker.CONFORMS), states(report(ontology)));
    }

    @Test
    void anEditDuringTheLoadKeepsTheAnswerOpen() throws Exception {
        Map<String, Object> report = report(load(CLASS_A), "The project was edited while it was being read");

        assertEquals(List.of(OwlProfileChecker.INDETERMINATE), states(report));
        assertEquals(0, profiles(report).get(0).get("violationCount"));
    }

    @Test
    void onlyAStreamReadToItsEndCanShowThatTheHeaderIsMissing() throws Exception {
        OWLOntology ontology = load(HEADER + CLASS_A);
        OntologyHeaderWatch cut = new OntologyHeaderWatch(stream(CLASS_A + HEADER));
        cut.readNBytes(CLASS_A.length());
        cut.recordOn(ontology);
        assertFalse(OntologyHeaderWatch.missingFrom(ontology));

        OntologyHeaderWatch jumped = new OntologyHeaderWatch(stream(HEADER + CLASS_A));
        assertEquals(HEADER.length(), jumped.skip(HEADER.length()));
        jumped.readAllBytes();
        jumped.recordOn(ontology);
        assertFalse(OntologyHeaderWatch.missingFrom(ontology));
    }

    @Test
    void theHeaderIsSeenWhateverTheSizeOfTheReads() throws Exception {
        OWLOntology ontology = load(HEADER);
        for (int size = 1; size < HEADER.length() + 2; size++) {
            assertFalse(missing(ontology, "<" + HEADER, size), "read size " + size);
            assertTrue(missing(ontology, CLASS_A, size), "read size " + size);
        }
    }

    private static boolean missing(OWLOntology ontology, String triples, int size) throws IOException {
        OntologyHeaderWatch watched = new OntologyHeaderWatch(stream(triples));
        byte[] buffer = new byte[size];
        while ((size == 1 ? watched.read() : watched.read(buffer, 0, size)) >= 0) {
            continue;
        }
        watched.recordOn(ontology);
        return OntologyHeaderWatch.missingFrom(ontology);
    }

    @Test
    void aRelationToANameThatIsNeverDeclaredIsACertainNo() throws Exception {
        Map<String, Object> report = report(load(HEADER + CLASS_A + UNDECLARED));

        assertEquals(List.of(OwlProfileChecker.VIOLATES), states(report));
        assertEquals(Boolean.FALSE, report.get("inputComplete"));
        assertEquals("A name is used without saying what it is", firstProblem(report).get("message"));
        assertEquals("urn:x#C is used with owl:equivalentClass but is not declared as a class or datatype",
                firstProblem(report).get("detail"));
        assertEquals("The ontology was not read completely, but it cannot fit OWL 2 DL whatever the missing part contains. "
                + "There may be more problems than the ones listed.", profiles(report).get(0).get("reason"));
    }

    @Test
    void declaredNamesAndStandardNamesAreNotBlamed() throws Exception {
        assertEquals(List.of(OwlProfileChecker.CONFORMS), states(report(load(HEADER + CLASS_A + CLASS_B + A_EQUIVALENT_B))));
        assertFalse(states(report(load(HEADER + CLASS_A + "<urn:x#A> <" + OWL + "equivalentClass> <" + OWL + "Nothing> .\n")))
                .contains(OwlProfileChecker.INDETERMINATE));
    }

    @Test
    void theFinalReasonIsListedFirstWhenThereIsNoRoomForEveryProblem() throws Exception {
        StringBuilder text = new StringBuilder();
        for (String name : List.of("C", "D", "E")) {
            text.append("<urn:x#A> <http://www.w3.org/2000/01/rdf-schema#subClassOf> <urn:x#").append(name).append("> .\n");
        }
        OWLOntology ontology = load(CLASS_A + text);
        Map<String, Object> report = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(1, 50, 0),
                OwlLoadGaps.of(ontology), () -> false);

        assertEquals("The ontology header is missing", firstProblem(report).get("message"));
    }

    @Test
    void anAnnotationPropertyIsNotCalledUndeclared() throws Exception {
        String notes = "<urn:x#p>" + TYPE + "<" + OWL + "AnnotationProperty> .\n<urn:x#q>" + TYPE + "<" + OWL + "AnnotationProperty> .\n";
        Map<String, Object> report = report(load(HEADER + notes + "<urn:x#p> <" + OWL + "equivalentProperty> <urn:x#q> .\n"));

        assertEquals("urn:x#p is used with owl:equivalentProperty but is not declared as an object or data property",
                firstProblem(report).get("detail"));
    }

    @Test
    void aMissingImportMayDeclareTheNameSoTheAnswerStaysOpen() throws Exception {
        OWLOntologyManager manager = OntologyImports.manager();
        manager.getIRIMappers().clear();
        manager.getIRIMappers().add(iri -> IRI.create("file:///no-such-import"));

        Map<String, Object> report = report(load(manager, HEADER + "<urn:x> <" + OWL + "imports> <http://example.org/gone> .\n"
                + CLASS_A + UNDECLARED));

        assertEquals(List.of(OwlProfileChecker.INDETERMINATE), states(report));
    }

    @Test
    void otherUnreadTriplesStayOpenBecauseTheReaderMayBeTheCause() throws Exception {
        Map<String, Object> report = report(load(HEADER + CLASS_A + "_:u" + TYPE + "<" + OWL + "Class> .\n"
                + "_:u <" + OWL + "unionOf> _:l .\n"
                + "_:l <http://www.w3.org/1999/02/22-rdf-syntax-ns#first> <urn:x#A> .\n"
                + "_:l <http://www.w3.org/1999/02/22-rdf-syntax-ns#rest> <http://www.w3.org/1999/02/22-rdf-syntax-ns#nil> .\n"));

        assertEquals(List.of(OwlProfileChecker.INDETERMINATE), states(report));
    }
}
