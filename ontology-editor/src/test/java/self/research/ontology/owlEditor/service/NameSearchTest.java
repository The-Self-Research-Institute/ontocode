package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class NameSearchTest {

    private static final String OBO = "http://purl.obolibrary.org/obo/";
    private static final Map<String, String> LABELS = labels();
    private static final ClassTree TREE = ClassTree.of(LABELS, Map.of(
            OBO + "GO_0006915", "cell suicide\napoptosis\nprogrammed cell death by apoptosis",
            OBO + "GO_0097194", "apoptosis\nexecutioner caspase activity",
            OBO + "GO_0023052", "signalling",
            OBO + "GO_0006099", "Krebs cycle\ncitric acid cycle"), Map.of(), Set.of(OBO + "GO_0006917", OBO + "GO_0008632"), LABELS.size());

    private static Map<String, String> labels() {
        Map<String, String> labels = new HashMap<>();
        labels.put(OBO + "GO_0006915", "apoptotic process");
        labels.put(OBO + "GO_0097194", "execution phase of apoptosis");
        labels.put(OBO + "GO_0006917", null);
        labels.put(OBO + "GO_0008632", "apoptosis");
        labels.put(OBO + "GO_0006281", "DNA repair");
        labels.put(OBO + "GO_0000731", "DNA synthesis involved in DNA repair");
        labels.put(OBO + "GO_0005739", "mitochondrion");
        labels.put(OBO + "GO_0007005", "mitochondrion organization");
        labels.put(OBO + "GO_0000001", "distribution of mitochondria");
        labels.put(OBO + "GO_0004930", "G protein-coupled receptor activity");
        labels.put(OBO + "GO_0008013", "beta-catenin binding");
        labels.put(OBO + "GO_0032813", "tumor necrosis factor receptor binding");
        labels.put(OBO + "GO_0016301", "kinase activity");
        labels.put(OBO + "GO_0023052", "signaling");
        labels.put(OBO + "GO_0006099", "tricarboxylic acid cycle");
        labels.put(OBO + "GO_0071159", "NF-kappaB complex");
        labels.put("http://ex/onto#Person", "Human being");
        return labels;
    }

    private static ClassOutlinePages.Matches find(String text) {
        return ClassOutlinePages.find(TREE, "1", text, 100);
    }

    private static List<String> best(String text) {
        return find(text).ids().stream().map(iri -> TREE.label(iri)).toList();
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "GO:0006915|apoptotic process", "go:0006915|apoptotic process", "GO_0006915|apoptotic process", "GO 0006915|apoptotic process",
            "GO-0006915|apoptotic process", "0006915|apoptotic process", "obo:GO_0006915|apoptotic process", "GO:0006917|GO_0006917",
            "http://purl.obolibrary.org/obo/GO_0006915|apoptotic process", "<http://purl.obolibrary.org/obo/GO_0006915>|apoptotic process",
            "ex:Person|Human being", ":Person|Human being", "http://ex/onto#Person|Human being"})
    void aCodeIsFoundInEveryWayPeopleWriteIt(String typed, String label) {
        assertEquals(List.of(label), best(typed));
    }

    @ParameterizedTest
    @ValueSource(strings = {"DNA repair", "dna REPAIR", "  DNA repair\t", "DNA   repair", "DNA\u00a0repair", "DNA\nrepair", "\u200bDNA repair\ufeff",
            "\"DNA repair\"", "'DNA repair'", "\u201cDNA repair\u201d", "\u201eDNA repair\u201c", "\u00abDNA repair\u00bb", "repair DNA", "repair, DNA!",
            "DNA repiar", "DNA repairs"})
    void aNamePastedOrTypedCarelesslyIsStillFoundFirst(String typed) {
        assertEquals("DNA repair", best(typed).getFirst());
    }

    @Test
    void theAnswerSaysHowTheClassesWereFound() {
        assertNull(find("DNA repair").by());
        assertNull(find("cell suicide").by());
        assertEquals("words", find("repair DNA").by());
        assertEquals("spelling", find("mitocondrion").by());
        assertNull(find("zzzzzzz").by());
        assertEquals(0, find("zzzzzzz").matches());
    }

    @Test
    void theClassWithExactlyThatNameComesFirstAndRetiredOnesLast() {
        assertEquals(List.of("apoptotic process", "execution phase of apoptosis", "apoptosis"), best("apoptosis"));
        assertEquals(3, find("apoptosis").first().length);
        assertEquals("mitochondrion", best("mitoch").getFirst());
        assertEquals(List.of("mitochondrion", "mitochondrion organization"), best("mitochondrion"));
        assertEquals(1, find("mitoch").first().length);
    }

    @Test
    void otherNamesAreSearchedButNeverPutBeforeAnEquallyGoodOwnName() {
        assertEquals(List.of("tricarboxylic acid cycle"), best("krebs cycle"));
        assertEquals(List.of("signaling"), best("signalling"));
        assertEquals(List.of("tricarboxylic acid cycle"), best("cycle krebs"));
        assertEquals(List.of(), best("acid cycle krebs"));
        assertEquals("apoptotic process", best("suicide").getFirst());
    }

    @Test
    void theAnswerTellsUnderWhichOtherNameTheFirstClassesWereFound() {
        assertEquals(List.of("krebs cycle"), find("Krebs cycle").called());
        assertEquals(List.of("cell suicide"), find("suicide").called());
        assertEquals(List.of("citric acid cycle"), find("citrc acid cycle").called());
        assertEquals(java.util.Arrays.asList("apoptosis", "apoptosis", null), find("apoptosis").called());
        assertNull(find("DNA repair").called());
        assertNull(find("GO:0006915").called());
    }

    @Test
    void hyphensGreekLettersPluralsAndTypingMistakesDoNotHideAClass() {
        assertEquals(List.of("G protein-coupled receptor activity"), best("G-protein coupled receptor activity"));
        assertEquals(List.of("beta-catenin binding"), best("\u03b2-catenin"));
        assertEquals(List.of("NF-kappaB complex"), best("NF\u03baB"));
        assertEquals(List.of("kinase activity"), best("kinases"));
        assertEquals(List.of("tumor necrosis factor receptor binding"), best("tumour necrosis factor"));
        assertEquals("mitochondrion", best("mitocondrion").getFirst());
        assertEquals("mitochondrion", best("mitohcondrion").getFirst());
        assertEquals(List.of("tumor necrosis factor receptor binding"), best("tumour necrosis factor recepter"));
        assertEquals(List.of("execution phase of apoptosis"), best("phase of apoptosys"));
        assertEquals(List.of("tricarboxylic acid cycle"), best("krebs cicle"));
    }

    @Test
    void aMistakeInAShortWordIsForgivenOnlyBesideOtherWordsAndOnlyForAWholeWord() {
        assertEquals(List.of("tricarboxylic acid cycle"), best("citric acd cycle"));
        assertEquals(List.of("tricarboxylic acid cycle"), best("acd citric cycle"));
        assertEquals("DNA repair", best("dan repair").getFirst());
        assertEquals(List.of("kinase activity"), best("kinase act"));
        assertEquals(List.of(), best("kinase acd"));
        assertEquals(List.of(), best("acd"));
        assertEquals(List.of(), best("citric a1d cycle"));
    }

    @Test
    void aMistakeIsForgivenInWordsButNeverInNumbersOrInTheMiddleOfAnotherWord() {
        assertEquals(List.of(), best("DNA repair 2"));
        assertEquals(List.of(), best("ondrion organisatino"));
        assertEquals(List.of("mitochondrion organization"), best("mitochondrion organisation"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"xyzq", "GO:0006916", "GO_0006919", "((((", "\u200b", "\"\"", "'", "%_\\", "\u062e\u0644\u064a\u0629", "BRCA"})
    void whatIsNotThereIsNotFound(String typed) {
        assertEquals(List.of(), best(typed));
    }

    @Test
    void aVeryLongTextIsCutAndDoesNotFindEverything() {
        assertEquals(0, find("word ".repeat(2_000)).matches());
        assertEquals(0, find("x".repeat(5_000)).matches());
    }

    @Test
    void aTurkishCapitalIsFoundInOtherNamesHoweverItIsTyped() {
        ClassTree tree = ClassTree.of(Map.of("a", "job", "b", "medicine"), Map.of("a", "\u0130\u015f", "b", "\u0130la\u00e7 end\u00fcstrisi"), Map.of(), Set.of(), 2);

        for (String typed : List.of("\u0130\u015f", "i\u015f")) {
            assertEquals(List.of("a"), ClassOutlinePages.find(tree, "1", typed, 9).ids(), typed);
        }
        for (String typed : List.of("\u0130la\u00e7", "ila\u00e7", "end\u00fcstrisi \u0130la\u00e7", "ila\u00e7 end\u00fcstrsi")) {
            assertEquals(List.of("b"), ClassOutlinePages.find(tree, "1", typed, 9).ids(), typed);
        }
    }

    @Test
    void aTurkishCapitalAndANameLongerThanTheLimitAreFoundAsWritten() {
        String chemical = "poly-".repeat(45);
        ClassTree tree = ClassTree.of(Map.of("a", "\u0130la\u00e7", "b", "ila\u00e7 end\u00fcstrisi", "c", chemical + "A", "d", chemical + "B", "e", chemical + "C"),
                Map.of(), Map.of(), Set.of(), 5);

        assertEquals(List.of("a", "b"), ClassOutlinePages.find(tree, "1", "\u0130la\u00e7", 9).ids());
        assertEquals(List.of("a", "b"), ClassOutlinePages.find(tree, "1", "ila\u00e7", 9).ids());
        assertNull(ClassOutlinePages.find(tree, "1", "\u0130la\u00e7", 9).by());
        assertEquals("e", ClassOutlinePages.find(tree, "1", chemical + "C", 9).ids().getFirst());
        assertEquals(1, ClassOutlinePages.find(tree, "1", chemical + "C", 9).first().length);
        assertEquals(3, ClassOutlinePages.find(tree, "1", chemical + "C", 9).matches());
    }

    @Test
    void theIdsAreOnlySentWhenAsked() {
        assertNull(ClassOutlinePages.find(TREE, "1", "dna", 0).ids());
        assertEquals(1, ClassOutlinePages.find(TREE, "1", "dna", 1).ids().size());
        assertArrayEquals(ClassOutlinePages.find(TREE, "1", "dna", 0).rows(), find("dna").rows());
    }
}
