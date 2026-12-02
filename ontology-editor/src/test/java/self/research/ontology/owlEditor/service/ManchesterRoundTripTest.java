package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.ValueFactory;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.impl.MapBindingSet;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLCardinalityRestriction;
import org.semanticweb.owlapi.model.OWLClassExpression;
import org.semanticweb.owlapi.model.OWLEntity;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLQuantifiedRestriction;
import org.semanticweb.owlapi.model.parameters.Imports;
import self.research.ontology.common.owl.ManchesterNames;
import self.research.ontology.owlEditor.service.owlapi.OwlApiQuerySupport;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.Mockito.mock;

class ManchesterRoundTripTest {

    private static final ValueFactory VF = SimpleValueFactory.getInstance();
    private static final String XSD = "http://www.w3.org/2001/XMLSchema#";
    private static final String OWL = "http://www.w3.org/2002/07/owl#";

    @TempDir
    Path dir;

    private OWLOntology ontology;
    private ManchesterExpressionService service;

    @BeforeEach
    void setUp() throws Exception {
        ontology = OWLManager.createOWLOntologyManager()
                .loadOntologyFromOntologyDocument(new StringDocumentSource(ManchesterLabelParseTest.fixture()));
        service = ManchesterLabelParseTest.serviceFor(dir, mock(OntologyMutationService.class));
    }

    private List<OWLClassExpression> descriptions() {
        List<OWLClassExpression> out = new ArrayList<>();
        ontology.axioms(AxiomType.SUBCLASS_OF).forEach(ax -> out.add(ax.getSuperClass()));
        ontology.axioms(AxiomType.EQUIVALENT_CLASSES).forEach(ax -> ax.classExpressions()
                .filter(OWLClassExpression::isAnonymous).forEach(out::add));
        return out;
    }

    private OWLClassExpression parse(String text) throws Exception {
        return service.parseClassExpression("p", text, false, "user-1");
    }

    @Test
    void everyDesktopDescriptionParsesBackToTheSameOwl() throws Exception {
        List<OWLClassExpression> descriptions = descriptions();
        assertFalse(descriptions.isEmpty());
        for (OWLClassExpression ce : descriptions) {
            String shown = OwlApiQuerySupport.classExpressionToManchester(ontology, ce);
            assertEquals(ce, parse(shown), shown);
        }
    }

    @Test
    void desktopShowsAnUnqualifiedCountWithoutThing() {
        List<String> shown = descriptions().stream()
                .map(ce -> OwlApiQuerySupport.classExpressionToManchester(ontology, ce)).toList();

        assertFalse(shown.stream().anyMatch(text -> text.contains("Thing")), shown.toString());
        assertEquals(true, shown.contains("'has specified numeric value' exactly 1"), shown.toString());
        assertEquals(true, shown.contains("'measurement tolerance' exactly 1"), shown.toString());
        assertEquals(true, shown.stream().anyMatch(text -> text.contains("'has activity context' exactly 1 and")
                || text.endsWith("'has activity context' exactly 1")), shown.toString());
    }

    @Test
    void everyWebRestrictionParsesBackToTheSameOwl() throws Exception {
        List<OWLQuantifiedRestriction<?>> restrictions = descriptions().stream()
                .flatMap(ce -> Stream.concat(Stream.of(ce), ce.nestedClassExpressions()))
                .filter(ce -> ce instanceof OWLQuantifiedRestriction<?>)
                .<OWLQuantifiedRestriction<?>>map(ce -> (OWLQuantifiedRestriction<?>) ce)
                .distinct()
                .toList();
        assertFalse(restrictions.isEmpty());
        for (OWLQuantifiedRestriction<?> restriction : restrictions) {
            String shown = ClassRestrictionDisplay.format(rowsFor(restriction), ManchesterRoundTripTest::formatIri);
            assertEquals(restriction, parse(shown), shown);
        }
    }

    @Test
    void theWebPicksTheEnglishLabelOverOtherLanguages() {
        MapBindingSet french = row("http://example.org/p", "some", "http://example.org/C");
        french.addBinding("propLabel", VF.createLiteral("a une mesure", "fr"));
        MapBindingSet english = row("http://example.org/p", "some", "http://example.org/C");
        english.addBinding("propLabel", VF.createLiteral("has measure", "en"));

        assertEquals("'has measure' some C", ClassRestrictionDisplay.format(List.of(french, english),
                ManchesterRoundTripTest::formatIri));
    }

    private List<BindingSet> rowsFor(OWLQuantifiedRestriction<?> restriction) {
        OWLEntity property = (OWLEntity) restriction.getProperty();
        String type = switch (restriction.getClassExpressionType()) {
            case OBJECT_SOME_VALUES_FROM, DATA_SOME_VALUES_FROM -> "some";
            case OBJECT_ALL_VALUES_FROM, DATA_ALL_VALUES_FROM -> "only";
            case OBJECT_MIN_CARDINALITY, DATA_MIN_CARDINALITY -> "min";
            case OBJECT_MAX_CARDINALITY, DATA_MAX_CARDINALITY -> "max";
            default -> "exactly";
        };
        OWLEntity filler = (OWLEntity) restriction.getFiller();
        MapBindingSet row = row(property.getIRI().toString(), type, filler.getIRI().toString());
        labelOf(property).ifPresent(label -> row.addBinding("propLabel", VF.createLiteral(label, "en")));
        labelOf(filler).ifPresent(label -> row.addBinding("fillerLabel", VF.createLiteral(label, "en")));
        if (restriction instanceof OWLCardinalityRestriction<?> counted) {
            row.addBinding("card", VF.createLiteral(String.valueOf(counted.getCardinality())));
            if (!counted.isQualified()) {
                row.addBinding("unqualified", VF.createLiteral(true));
            }
        }
        return List.of(row);
    }

    private java.util.Optional<String> labelOf(OWLEntity entity) {
        return ManchesterNames.preferredLabel(ontology, entity.getIRI(), Imports.INCLUDED);
    }

    private static MapBindingSet row(String property, String type, String filler) {
        MapBindingSet row = new MapBindingSet();
        row.addBinding("prop", VF.createIRI(property));
        row.addBinding("restrictionType", VF.createLiteral(type));
        row.addBinding("filler", VF.createIRI(filler));
        return row;
    }

    private static String formatIri(String iri) {
        if (iri.startsWith(XSD)) {
            return "xsd:" + iri.substring(XSD.length());
        }
        if (iri.startsWith(OWL)) {
            return "owl:" + iri.substring(OWL.length());
        }
        return ManchesterNames.quote(IRI.create(iri).getShortForm());
    }
}
