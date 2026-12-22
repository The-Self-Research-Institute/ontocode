package self.research.ontology.common.profile;

import org.semanticweb.owlapi.io.OWLOntologyLoaderMetaData;
import org.semanticweb.owlapi.io.RDFParserMetaData;
import org.semanticweb.owlapi.model.OWLDocumentFormat;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import self.research.ontology.common.owl.OntologyImports;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

public final class OwlLoadGaps {

    private OwlLoadGaps() {
    }

    public static List<String> of(OWLOntology ontology) {
        List<String> gaps = new ArrayList<>();
        OWLOntologyManager manager = ontology.getOWLOntologyManager();
        Set<String> missingImports = new LinkedHashSet<>();
        for (OWLOntology member : (Iterable<OWLOntology>) ontology.importsClosure()::iterator) {
            addParserGaps(gaps, manager, member, member.equals(ontology));
            member.importsDeclarations().forEach(declaration -> {
                if (manager.getImportedOntology(declaration) == null) {
                    missingImports.add(declaration.getIRI().toString());
                }
            });
        }
        missingImports.forEach(iri -> gaps.add("Import not loaded: " + iri));
        for (String skipped : OntologyImports.skipped(manager)) {
            String entry = "Import not available: " + skipped;
            if (!gaps.contains(entry) && gaps.stream().noneMatch(g -> g.endsWith(skipped))) {
                gaps.add(entry);
            }
        }
        return gaps;
    }

    private static void addParserGaps(List<String> gaps, OWLOntologyManager manager, OWLOntology member, boolean root) {
        OWLDocumentFormat format = manager.getOntologyFormat(member);
        if (format == null) {
            return;
        }
        Optional<OWLOntologyLoaderMetaData> meta = format.getOntologyLoaderMetaData();
        if (meta.isEmpty() || !(meta.get() instanceof RDFParserMetaData rdf)) {
            return;
        }
        String where = root ? "" : " in the imported ontology " + member.getOntologyID().getOntologyIRI()
                .map(Object::toString).orElse("(anonymous)");
        long unparsed = rdf.getUnparsedTriples().count() - NestedAnnotationTriples.alreadyRead(member, rdf);
        if (unparsed > 0) {
            gaps.add(unparsed + " triples could not be read as axioms and were left out" + where);
        }
        int guessed = rdf.getGuessedDeclarations().keySet().size();
        if (guessed > 0) {
            gaps.add(guessed + " entity declarations were guessed while reading" + where);
        }
    }
}
