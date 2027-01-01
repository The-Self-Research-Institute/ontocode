package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class EditVerifierTest {

    private static final String NS = "http://example.org/a#";
    private static final String LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
    private static final String KIND_OF = "http://www.w3.org/2000/01/rdf-schema#subClassOf";
    private static final String HEAD = "@prefix : <" + NS + "> .\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n";

    @Test
    void acceptsExactlyTheAskedAddition() {
        assertEquals("OK", verify(HEAD + ":A rdfs:subClassOf :B .", HEAD + ":A rdfs:subClassOf :B ; rdfs:label \"A\"@en .",
                "add", NS + "A", LABEL, "lit", "A", "en", "", ""));
    }

    @Test
    void acceptsTheLabelPrefixThatAnAdditionNeeds() {
        String head = "@prefix : <" + NS + "> .\n";
        assertEquals("OK", verify(head + ":A :b :C .", HEAD + ":A :b :C ; rdfs:label \"A\" .",
                "add", NS + "A", LABEL, "lit", "A", "", "", ""));
    }

    @Test
    void refusesAnExtraChange() {
        assertTrue(verify(HEAD + ":A rdfs:subClassOf :B , :C .", HEAD + ":A rdfs:label \"A\"@en .",
                "add", NS + "A", LABEL, "lit", "A", "en", "", "").startsWith("WRONG"));
    }

    @Test
    void acceptsABatchOfLabelsAndNothingElse() {
        String before = HEAD + ":A a :Kind .\n:B a :Kind .";
        String labelled = HEAD + ":A a :Kind ; rdfs:label \"a\"@en .\n:B a :Kind ; rdfs:label \"b\"@en .";
        String[] edit = {"add-labels", NS + "A", LABEL, "lit", "", "en", "", NS + "A\u0001a\u0001" + NS + "B\u0001b"};

        assertEquals("OK", verify(before, labelled, edit));
        assertTrue(verify(before, labelled + " :A a :Other .", edit).startsWith("WRONG"));
        assertTrue(verify(before, before, edit).startsWith("WRONG"));
    }

    @Test
    void acceptsRemovingOneStatementButNotTwo() {
        String before = HEAD + ":A rdfs:subClassOf :B , :C ; rdfs:label \"A\" .";
        String[] edit = {"remove", NS + "A", KIND_OF, "iri", NS + "B", "", "", ""};
        assertEquals("OK", verify(before, HEAD + ":A rdfs:subClassOf :C ; rdfs:label \"A\" .", edit));
        assertTrue(verify(before, HEAD + ":A rdfs:label \"A\" .", edit).startsWith("WRONG"));
    }

    @Test
    void acceptsAChangedLabelAndKeepsItsLanguage() {
        assertEquals("OK", verify(HEAD + ":A rdfs:label \"A\"@en .", HEAD + ":A rdfs:label \"B\"@en .",
                "change", NS + "A", LABEL, "lit", "A", "en", "", "B"));
    }

    @Test
    void renamesInEveryPlace() {
        String[] edit = {"rename", NS + "A", "", "", "", "", "", NS + "Z"};
        assertEquals("OK", verify(HEAD + ":A :A :B . :B :x :A .", HEAD + ":Z :Z :B . :B :x :Z .", edit));
        assertTrue(verify(HEAD + ":A :x :B . :B :x :A .", HEAD + ":Z :x :B . :B :x :A .", edit).startsWith("WRONG"));
    }

    @Test
    void splitsOnePropertyIntoTwoWithTheSameValue() {
        String[] edit = {"split", NS + "is", "", "", "", "", "", NS + "min " + NS + "max"};
        assertEquals("OK", verify(HEAD + ":A :is 16 ; :x :B .", HEAD + ":A :min 16 ; :max 16 ; :x :B .", edit));
        assertTrue(verify(HEAD + ":A :is 16 .", HEAD + ":A :min 16 ; :max 17 .", edit).startsWith("WRONG"));
    }

    @Test
    void refusesTextThatCannotBeRead() {
        assertTrue(verify(HEAD + ":A :b :C .", ":A :b", "rename", NS + "A", "", "", "", "", "", NS + "Z")
                .startsWith("WRONG not readable"));
    }

    private static String verify(String before, String after, String... edit) {
        String[] args = new String[edit.length + 1];
        args[0] = "ttl";
        System.arraycopy(edit, 0, args, 1, edit.length);
        return EditVerifier.verify((before + "\0" + after).getBytes(StandardCharsets.UTF_8), args);
    }
}
