package self.research.ontology.common.owl;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.manchestersyntax.renderer.ParserException;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLClass;
import org.semanticweb.owlapi.model.OWLClassExpression;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLDataProperty;
import org.semanticweb.owlapi.model.OWLObjectProperty;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.semanticweb.owlapi.model.parameters.Imports;

import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ManchesterNamesTest {

    private static final String OBO = "http://purl.obolibrary.org/obo/";
    private static final String CVS = "https://w3id.org/sda/cvs#";
    private static final String PREFIXES = """
            @prefix cvs: <https://w3id.org/sda/cvs#> .
            @prefix obo: <http://purl.obolibrary.org/obo/> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            """;
    private static final String SHARED = PREFIXES + """
            <https://w3id.org/sda/shared> a owl:Ontology .
            cvs:Device a owl:Class ; rdfs:label "Device"@en .
            """;
    private static final String MAIN = PREFIXES + """
            <https://w3id.org/sda/cvs> a owl:Ontology ; owl:imports <https://w3id.org/sda/shared> .
            obo:OBI_0001937 a owl:DatatypeProperty ; rdfs:label "has specified numeric value"@en .
            obo:IAO_0000039 a owl:ObjectProperty ; rdfs:label "has measurement unit label"@en .
            obo:UO_0000000 a owl:Class ; rdfs:label "unit"@en .
            cvs:WearableDataSource a owl:Class ; rdfs:label "Wearable"@en .
            cvs:PatientDevice a owl:Class ; rdfs:label "patient's device"@en .
            cvs:BloodPressure a owl:Class ; rdfs:label "Pression artérielle"@fr , "Blood Pressure"@en .
            cvs:HeartRate a owl:Class ; rdfs:label "heart rate" .
            cvs:heartRate a owl:ObjectProperty ; rdfs:label "heart rate" .
            cvs:Patient a owl:Class ; rdfs:label "Person"@en .
            cvs:Human a owl:Class ; rdfs:label "Person"@en .
            """;

    private OWLOntology ontology;
    private OWLDataFactory df;

    @BeforeEach
    void setUp() throws Exception {
        OWLOntologyManager manager = OWLManager.createOWLOntologyManager();
        manager.loadOntologyFromOntologyDocument(new StringDocumentSource(SHARED));
        ontology = manager.loadOntologyFromOntologyDocument(new StringDocumentSource(MAIN));
        df = manager.getOWLDataFactory();
    }

    private OWLClassExpression parse(String text) {
        return ManchesterNames.of(ontology).parser(text).parseClassExpression();
    }

    private OWLClass cls(String iri) {
        return df.getOWLClass(IRI.create(iri));
    }

    private OWLDataProperty numericValue() {
        return df.getOWLDataProperty(IRI.create(OBO + "OBI_0001937"));
    }

    @Test
    void aQuotedLabelWithSpacesIsAName() {
        assertEquals(df.getOWLDataExactCardinality(1, numericValue()), parse("'has specified numeric value' exactly 1"));
    }

    @Test
    void aSingleWordLabelIsAName() {
        assertEquals(cls(CVS + "WearableDataSource"), parse("Wearable"));
    }

    @Test
    void theIriShortNameStillWorks() {
        assertEquals(df.getOWLDataExactCardinality(1, numericValue()), parse("OBI_0001937 exactly 1"));
    }

    @Test
    void prefixedNamesUseTheOntologyPrefixesAndXsd() {
        assertEquals(df.getOWLDataSomeValuesFrom(numericValue(), df.getOWLDatatype(IRI.create(
                "http://www.w3.org/2001/XMLSchema#decimal"))), parse("obo:OBI_0001937 some xsd:decimal"));
        assertEquals(df.getOWLObjectSomeValuesFrom(df.getOWLObjectProperty(IRI.create(OBO + "IAO_0000039")),
                cls(OBO + "UO_0000000")), parse("obo:IAO_0000039 some obo:UO_0000000"));
    }

    @Test
    void aFullIriInAngleBracketsWorks() {
        assertEquals(df.getOWLDataExactCardinality(2, numericValue()), parse("<" + OBO + "OBI_0001937> exactly 2"));
    }

    @Test
    void thingWorksEvenWhenTheFileNeverMentionsIt() {
        assertFalse(ontology.containsClassInSignature(df.getOWLThing().getIRI(), Imports.INCLUDED));
        assertEquals(df.getOWLThing(), parse("owl:Thing"));
        assertEquals(df.getOWLThing(), parse("Thing"));
        OWLObjectProperty unit = df.getOWLObjectProperty(IRI.create(OBO + "IAO_0000039"));
        assertEquals(df.getOWLObjectMinCardinality(1, unit, df.getOWLThing()),
                parse("'has measurement unit label' min 1 owl:Thing"));
    }

    @Test
    void rdfsLiteralIsAlwaysADatatype() {
        assertEquals(df.getOWLDataSomeValuesFrom(numericValue(), df.getTopDatatype()),
                parse("'has specified numeric value' some rdfs:Literal"));
        assertEquals(df.getTopDatatype(), ManchesterNames.of(ontology).parser("rdfs:Literal").parseDataRange());
    }

    @Test
    void anApostropheInsideALabelIsEscaped() {
        assertEquals("'patient\\'s device'", ManchesterNames.quote("patient's device"));
        assertEquals(cls(CVS + "PatientDevice"), parse(ManchesterNames.quote("patient's device")));
    }

    @Test
    void aLabelOnlyInAnImportedOntologyIsFound() {
        assertEquals(cls(CVS + "Device"), parse("Device"));
    }

    @Test
    void labelsInEveryLanguageWorkAndEnglishIsShownFirst() {
        assertEquals(cls(CVS + "BloodPressure"), parse("'Pression artérielle'"));
        assertEquals(cls(CVS + "BloodPressure"), parse("'Blood Pressure'"));
        assertEquals("Blood Pressure", ManchesterNames.preferredLabel(ontology, IRI.create(CVS + "BloodPressure"),
                Imports.EXCLUDED).orElseThrow());
        assertEquals("'Blood Pressure'", ManchesterNames.display(ontology, IRI.create(CVS + "BloodPressure"), Imports.EXCLUDED));
    }

    @Test
    void anUntaggedLabelComesBeforeEnglish() {
        assertEquals(0, ManchesterNames.languageRank(""));
        assertEquals(1, ManchesterNames.languageRank("en-GB"));
        assertEquals(2, ManchesterNames.languageRank("fr"));
    }

    @Test
    void equallyGoodLabelsAlwaysGiveTheSameName() throws Exception {
        OWLOntology farm = ontologyWithTwentyClasses("rdfs:label \"zebra %1$d\" , \"ant %1$d\"");
        for (int i = 0; i < 20; i++) {
            assertEquals("ant " + i, labelOf(farm, i));
        }
    }

    @Test
    void withoutEnglishEveryNameComesFromTheSameLanguage() throws Exception {
        OWLOntology farm = ontologyWithTwentyClasses("rdfs:label \"ane %1$d\"@fr , \"Ziege %1$d\"@de");
        for (int i = 0; i < 20; i++) {
            assertEquals("Ziege " + i, labelOf(farm, i));
        }
    }

    @Test
    void anAmbiguousLabelGivesAClearErrorInsteadOfAGuess() {
        ManchesterNames names = ManchesterNames.of(ontology);
        assertThrows(ParserException.class, () -> names.parser("Person").parseClassExpression());
        assertEquals("'Person' matches 2 classes: <https://w3id.org/sda/cvs#Human>, <https://w3id.org/sda/cvs#Patient>."
                + " Use the IRI name or the full IRI.", names.ambiguity("Person").orElseThrow());
        assertEquals(cls(CVS + "Human"), names.parser("cvs:Human").parseClassExpression());
    }

    @Test
    void aClassAndAPropertyMayShareALabel() {
        OWLObjectProperty heartRate = df.getOWLObjectProperty(IRI.create(CVS + "heartRate"));
        assertEquals(df.getOWLObjectSomeValuesFrom(heartRate, cls(CVS + "HeartRate")), parse("'heart rate' some 'heart rate'"));
    }

    @Test
    void onlyNamesThatAreNotPlainWordsAreQuoted() {
        assertEquals("OBI_0001937", ManchesterNames.quote("OBI_0001937"));
        assertEquals("'has specified numeric value'", ManchesterNames.quote("has specified numeric value"));
        assertEquals("'and'", ManchesterNames.quote("and"));
        assertEquals("'a:b'", ManchesterNames.quote("a:b"));
        assertEquals("'C#x'", ManchesterNames.quote("C#x"));
        assertEquals("'1st'", ManchesterNames.quote("1st"));
    }

    @Test
    void knownNamesAndCaseSuggestionsAreReported() {
        ManchesterNames names = ManchesterNames.of(ontology);
        assertTrue(names.knows("has specified numeric value"));
        assertFalse(names.knows("has"));
        ManchesterHints hints = new ManchesterHints(names);
        assertEquals("Wearable", hints.caseMatch("wearable").orElseThrow());
        assertEquals("owl:Thing", hints.caseMatch("owl:thing").orElseThrow());
        assertEquals("xsd:decimal", hints.caseMatch("xsd:Decimal").orElseThrow());
        assertEquals("obo:OBI_0001937", hints.caseMatch("obo:obi_0001937").orElseThrow());
        assertEquals("Wearable", hints.closeMatch("Wearabel").orElseThrow());
        assertTrue(hints.closeMatch("Persn").isEmpty());
    }

    private static OWLOntology ontologyWithTwentyClasses(String labels) throws Exception {
        String classes = IntStream.range(0, 20)
                .mapToObj(("cvs:Class%1$d a owl:Class ; " + labels + " .\n")::formatted)
                .collect(Collectors.joining());
        return OWLManager.createOWLOntologyManager()
                .loadOntologyFromOntologyDocument(new StringDocumentSource(PREFIXES + classes));
    }

    private static String labelOf(OWLOntology farm, int number) {
        return ManchesterNames.preferredLabel(farm, IRI.create(CVS + "Class" + number), Imports.EXCLUDED).orElseThrow();
    }
}
