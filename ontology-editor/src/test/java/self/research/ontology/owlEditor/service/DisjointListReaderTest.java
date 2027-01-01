package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.ValueFactory;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.model.util.RDFCollections;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.model.vocabulary.RDFS;
import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.query.impl.IteratingTupleQueryResult;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.dto.OntologyDto.TreeNode;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.TreeMap;
import java.util.TreeSet;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DisjointListReaderTest {

    private static final String NS = "http://ex/";
    private static final int CLASSES = 60;

    private final SailRepository repo = new SailRepository(new MemoryStore());
    private final SparqlDatasetService data = mock(SparqlDatasetService.class);
    private final Map<String, TreeSet<String>> expected = new TreeMap<>();

    @BeforeEach
    void store() {
        ValueFactory values = repo.getValueFactory();
        Random random = new Random(7);
        var model = new LinkedHashModel();
        for (int i = 0; i < 40; i++) {
            int a = random.nextInt(CLASSES);
            int b = random.nextInt(CLASSES);
            model.add(iri(a), OWL.DISJOINTWITH, iri(b));
            expect(a, b);
        }
        model.add(iri(1), OWL.DISJOINTWITH, values.createBNode());
        for (int group = 0; group < 6; group++) {
            List<Integer> members = random.ints(5, 0, CLASSES).boxed().toList();
            Resource head = values.createBNode();
            RDFCollections.asRDF(members.stream().map(DisjointListReaderTest::iri).toList(), head, model);
            Resource axiom = values.createBNode();
            model.add(axiom, RDF.TYPE, OWL.ALLDISJOINTCLASSES);
            model.add(axiom, OWL.MEMBERS, head);
            members.forEach(a -> members.forEach(b -> expect(a, b)));
        }
        for (int i = 0; i < CLASSES; i += 2) {
            model.add(iri(i), RDFS.LABEL, values.createLiteral("Label " + i));
        }
        try (var connection = repo.getConnection()) {
            connection.add(model);
        }
        when(data.execSelectInProjectGraph(anyString(), anyString())).thenAnswer(call -> {
            try (var connection = repo.getConnection();
                 TupleQueryResult rows = connection.prepareTupleQuery(call.<String>getArgument(1)).evaluate()) {
                return new IteratingTupleQueryResult(rows.getBindingNames(), QueryResults.asList(rows));
            }
        });
    }

    @AfterEach
    void close() {
        repo.shutDown();
    }

    private static IRI iri(int i) {
        return org.eclipse.rdf4j.model.impl.SimpleValueFactory.getInstance().createIRI(NS + i);
    }

    private void expect(int a, int b) {
        if (a != b) {
            String labelA = a % 2 == 0 ? "Label " + a : String.valueOf(a);
            String labelB = b % 2 == 0 ? "Label " + b : String.valueOf(b);
            expected.computeIfAbsent(NS + a, key -> new TreeSet<>()).add(NS + b + "=" + labelB);
            expected.computeIfAbsent(NS + b, key -> new TreeSet<>()).add(NS + a + "=" + labelA);
        }
    }

    private Map<String, TreeSet<String>> read(int classes) {
        List<TreeNode> nodes = new ArrayList<>();
        for (int i = 0; i < classes; i++) {
            TreeNode node = new TreeNode();
            node.setId(NS + i);
            nodes.add(node);
        }
        new DisjointListReader(data).addTo("p", nodes);
        Map<String, TreeSet<String>> found = new TreeMap<>();
        for (TreeNode node : nodes) {
            if (node.getDisjointWith() != null) {
                TreeSet<String> others = new TreeSet<>();
                node.getDisjointWith().forEach(entry -> others.add(entry.get("iri") + "=" + entry.get("label")));
                assertEquals(others.size(), node.getDisjointWith().size());
                found.put(node.getId(), others);
            }
        }
        return found;
    }

    @Test
    void aLongClassListGetsEveryPairAndGroup() {
        assertEquals(expected, read(DisjointListReader.LOOKUP_LIMIT + 1));
    }

    @Test
    void aShortClassListGetsTheSame() {
        assertEquals(expected, read(CLASSES));
    }

    @Test
    void onlyTheAskedClassesAreFilled() {
        Map<String, TreeSet<String>> some = new TreeMap<>();
        for (int i = 0; i < 10; i++) {
            if (expected.containsKey(NS + i)) {
                some.put(NS + i, expected.get(NS + i));
            }
        }
        assertEquals(some, read(10));
    }
}
