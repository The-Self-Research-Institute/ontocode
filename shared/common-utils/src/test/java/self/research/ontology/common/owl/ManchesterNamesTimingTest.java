package self.research.ontology.common.owl;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.expression.ShortFormEntityChecker;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLClass;
import org.semanticweb.owlapi.model.OWLClassExpression;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.semanticweb.owlapi.util.BidirectionalShortFormProviderAdapter;
import org.semanticweb.owlapi.util.SimpleShortFormProvider;
import org.semanticweb.owlapi.util.mansyntax.ManchesterOWLSyntaxParser;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ManchesterNamesTimingTest {

    private static final int ENTITIES = 100_000;
    private static final String NS = "http://example.org/big#";

    @Test
    void aHundredThousandEntityLookupIsNoSlowerThanTheOldShortNameIndex() throws Exception {
        OWLOntologyManager manager = OWLManager.createOWLOntologyManager();
        OWLDataFactory df = manager.getOWLDataFactory();
        OWLOntology ontology = manager.createOntology(IRI.create("http://example.org/big"));
        List<OWLAxiom> axioms = new ArrayList<>(ENTITIES * 2);
        for (int i = 0; i < ENTITIES; i++) {
            OWLClass cls = df.getOWLClass(IRI.create(NS + "C" + i));
            axioms.add(df.getOWLDeclarationAxiom(cls));
            axioms.add(df.getOWLAnnotationAssertionAxiom(cls.getIRI(), df.getRDFSLabel("class number " + i)));
        }
        ontology.addAxioms(axioms);
        OWLClassExpression expected = df.getOWLObjectIntersectionOf(df.getOWLClass(IRI.create(NS + "C99999")),
                df.getOWLClass(IRI.create(NS + "C5")));

        Supplier<OWLClassExpression> old = () -> {
            ManchesterOWLSyntaxParser parser = OWLManager.createManchesterParser();
            parser.setOWLEntityChecker(new ShortFormEntityChecker(new BidirectionalShortFormProviderAdapter(
                    manager, ontology.getImportsClosure(), new SimpleShortFormProvider())));
            parser.setDefaultOntology(ontology);
            parser.setStringToParse("C99999 and C5");
            return parser.parseClassExpression();
        };
        Supplier<OWLClassExpression> byShortName = () -> ManchesterNames.of(ontology).parser("C99999 and C5")
                .parseClassExpression();
        Supplier<OWLClassExpression> byLabel = () -> ManchesterNames.of(ontology)
                .parser("'class number 99999' and 'class number 5'").parseClassExpression();

        long oldMs = median(old, expected);
        long shortNameMs = median(byShortName, expected);
        long labelMs = median(byLabel, expected);
        System.out.printf("ManchesterNames timing, %d entities: old short-name index %d ms, new by short name %d ms,"
                + " new by label %d ms%n", ENTITIES, oldMs, shortNameMs, labelMs);

        assertTrue(shortNameMs <= Math.max(oldMs * 1.2, oldMs + 50), "short name " + shortNameMs + " vs old " + oldMs);
        assertTrue(labelMs <= Math.max(oldMs * 1.2, oldMs + 50), "label " + labelMs + " vs old " + oldMs);
    }

    private static long median(Supplier<OWLClassExpression> run, OWLClassExpression expected) {
        for (int i = 0; i < 3; i++) {
            assertEquals(expected, run.get());
        }
        long[] times = new long[7];
        for (int i = 0; i < times.length; i++) {
            long start = System.nanoTime();
            assertEquals(expected, run.get());
            times[i] = (System.nanoTime() - start) / 1_000_000;
        }
        Arrays.sort(times);
        return times[times.length / 2];
    }
}
