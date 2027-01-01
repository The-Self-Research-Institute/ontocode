package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.BitSet;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ClassOutlineTest {

    private static ClassTree tree(Map<String, List<String>> parents, String... deprecated) {
        Map<String, String> labels = new HashMap<>();
        parents.keySet().forEach(iri -> labels.put(iri, iri));
        return ClassTree.of(labels, Map.of(), parents, Set.of(deprecated), labels.size());
    }

    private static Map<String, List<String>> parents(String... childThenParents) {
        Map<String, List<String>> parents = new LinkedHashMap<>();
        for (String line : childThenParents) {
            String[] parts = line.split(" ");
            parents.put(parts[0], List.of(parts).subList(1, parts.length));
        }
        return parents;
    }

    private static List<ClassOutlinePages.Row> rows(ClassTree tree) {
        List<ClassOutlinePages.Row> rows = new ArrayList<>();
        int total = ClassOutlinePages.page(tree, "1", "0", false).total();
        while (rows.size() < total) {
            int from = rows.size();
            ClassOutlinePages.page(tree, "1", from + "-" + (from + ClassOutlinePages.MAX_ROWS - 1), false).rows().stream()
                    .filter(row -> row.row() >= from).forEach(rows::add);
        }
        return rows;
    }

    private static List<String> drawn(ClassTree tree) {
        return rows(tree).stream().map(row -> ".".repeat(row.depth()) + row.label() + ((row.flags() & ClassOutline.COPY) != 0 ? "*" : "")
                + " " + row.count()).toList();
    }

    @Test
    void rowsAreTheTreeReadTopToBottomWithCounts() {
        ClassTree tree = tree(parents("animal", "dog animal", "cat animal", "puppy dog", "stone"));

        assertEquals(List.of("Thing 5", ".animal 3", "..cat 0", "..dog 1", "...puppy 0", ".stone 0"), drawn(tree));
        List<ClassOutlinePages.Row> rows = rows(tree);
        assertEquals(List.of(-1, 0, 1, 1, 3, 0), rows.stream().map(ClassOutlinePages.Row::parent).toList());
        assertEquals(List.of(5, 3, 0, 1, 0, 0), rows.stream().map(ClassOutlinePages.Row::below).toList());
        assertEquals(List.of(2, 2, 0, 1, 0, 0), rows.stream().map(ClassOutlinePages.Row::direct).toList());
        assertEquals("http://www.w3.org/2002/07/owl#Thing", rows.get(0).id());
    }

    @Test
    void aClassWithTwoParentsIsListedOnceInFullAndMarkedUnderTheOtherAndCountedOncePerParent() {
        assertEquals(List.of("Thing 5", ".top 4", "..a 2", "...shared 1", "....leaf 0", "..b 2", "...shared* 1"),
                drawn(tree(parents("top", "a top", "b top", "shared a b", "leaf shared"))));
        assertEquals(List.of("Thing 5", ".disease 4", "..heart 2", "...cough 1", "....asthma 0", "..lung 2", "...cough* 1"),
                drawn(tree(parents("disease", "heart disease", "lung disease", "cough heart lung", "asthma cough"))));
    }

    @Test
    void aLoopShowsEachClassOnceAndCountsTheOthersInTheLoop() {
        assertEquals(List.of("Thing 2", ".a 1", "..b 1"), drawn(tree(parents("a b", "b a"))));
        ClassTree tree = tree(parents("top", "x top z", "y x", "z y"));
        assertEquals(List.of("Thing 4", ".top 3", "..x 2", "...y 2", "....z 2"), drawn(tree));
        assertEquals(List.of("z"), rows(tree).stream().filter(row -> (row.flags() & ClassOutline.LOOP) != 0)
                .map(ClassOutlinePages.Row::label).toList());
    }

    @Test
    void classesAboveALoopCountEverythingInsideItWhateverTheOrderOfTheNames() {
        assertEquals(3, countOf(tree(parents("r", "s", "x r y", "y x s", "z x")), "s"));
        assertEquals(3, countOf(tree(parents("r", "a", "x r y", "y x a", "z x")), "a"));
        assertEquals(3, countOf(tree(parents("alpha", "zeta", "loop1 alpha loop2", "loop2 loop1 zeta", "leaf loop1")), "zeta"));
        assertEquals(3, countOf(tree(parents("alpha", "zeta", "loop1 alpha loop2", "loop2 loop1 zeta", "leaf loop1")), "alpha"));
    }

    private static int countOf(ClassTree tree, String label) {
        return rows(tree).stream().filter(row -> row.label().equals(label)).findFirst().orElseThrow().count();
    }

    @Test
    void severalRoutesDownAreCountedOnce() {
        ClassTree tree = tree(parents("a", "b a", "c a", "d b c", "e d", "f a d"));

        assertEquals("...d 2", drawn(tree).stream().filter(line -> line.endsWith("d 2")).findFirst().orElse(null));
        assertEquals(5, countOf(tree, "a"));
    }

    @ParameterizedTest
    @ValueSource(longs = {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12})
    void randomHierarchiesWithSharedParentsAndLoopsKeepEveryRuleAndCountExactly(long seed) {
        Random random = new Random(seed);
        int size = 300;
        Map<String, List<String>> parents = new HashMap<>();
        for (int i = 0; i < size; i++) {
            List<String> above = new ArrayList<>();
            int wanted = random.nextInt(10) == 0 ? 0 : 1 + (random.nextInt(4) == 0 ? random.nextInt(3) : 0);
            for (int p = 0; p < wanted; p++) {
                int parent = seed % 2 == 0 && random.nextInt(seed > 8 ? 4 : 20) == 0 ? random.nextInt(size) : random.nextInt(i + 1);
                above.add("n" + parent);
            }
            parents.put("n" + i, above);
        }
        List<ClassOutlinePages.Row> rows = rows(tree(parents));

        Map<String, ClassOutlinePages.Row> main = new HashMap<>();
        Map<String, Set<String>> shown = new HashMap<>();
        for (ClassOutlinePages.Row row : rows.subList(1, rows.size())) {
            if ((row.flags() & ClassOutline.COPY) == 0) {
                assertTrue(main.put(row.label(), row) == null, "listed in full twice: " + row.label());
            } else {
                assertEquals(0, row.below());
            }
            if (row.parent() > 0) {
                String parent = rows.get(row.parent()).label();
                assertTrue(parents.get(row.label()).contains(parent), "not a real parent: " + row.label() + " under " + parent);
                shown.computeIfAbsent(parent, key -> new HashSet<>()).add(row.label());
            }
            for (int above = row.parent(); above > 0; above = rows.get(above).parent()) {
                assertTrue(!rows.get(above).label().equals(row.label()), "listed inside itself: " + row.label());
            }
        }
        assertEquals(size, main.size());
        for (ClassOutlinePages.Row row : rows) {
            for (int under = row.row() + 1; under <= row.row() + row.below(); under++) {
                assertTrue(rows.get(under).depth() > row.depth());
            }
            int after = row.row() + row.below() + 1;
            assertTrue(after >= rows.size() || rows.get(after).depth() <= row.depth());
        }
        parents.forEach((child, above) -> above.stream().filter(parent -> !parent.equals(child)).forEach(parent -> {
            if (!shown.getOrDefault(parent, Set.of()).contains(child)) {
                boolean loop = false;
                for (ClassOutlinePages.Row at = main.get(parent); at.row() > 0; at = rows.get(at.parent())) {
                    loop |= at.label().equals(child);
                }
                assertTrue(loop, "a link that is not a loop is missing: " + child + " under " + parent);
            }
        }));
        Map<String, List<String>> children = new HashMap<>();
        parents.forEach((child, above) -> above.forEach(parent -> children.computeIfAbsent(parent, key -> new ArrayList<>()).add(child)));
        for (ClassOutlinePages.Row row : rows.subList(1, rows.size())) {
            Set<String> below = new HashSet<>();
            Deque<String> waiting = new ArrayDeque<>(List.of(row.label()));
            while (!waiting.isEmpty()) {
                for (String child : children.getOrDefault(waiting.pop(), List.of())) {
                    if (below.add(child)) {
                        waiting.add(child);
                    }
                }
            }
            below.remove(row.label());
            assertEquals(below.size(), row.count(), "count below " + row.label());
        }
    }

    @Test
    void veryWideFlatAndDeepHierarchiesAreRead() {
        Map<String, List<String>> wide = new HashMap<>();
        wide.put("parent", List.of());
        IntStream.range(0, 30_000).forEach(i -> wide.put("child" + i, List.of("parent")));
        assertEquals(30_000, rows(tree(wide)).get(1).count());

        Map<String, List<String>> flat = IntStream.range(0, 120_000).boxed()
                .collect(Collectors.toMap(i -> "c" + i, i -> List.of()));
        ClassOutlinePages.Page first = ClassOutlinePages.page(tree(flat), "1", "0-999999999", true);
        assertEquals(120_001, first.total());
        assertEquals(120_000, first.topCount());
        assertEquals(ClassOutlinePages.MAX_TOPS, first.tops().size());
        assertEquals(ClassOutlinePages.MAX_ROWS, first.rows().size());

        Map<String, List<String>> deep = new HashMap<>();
        deep.put(String.format("%05d", 0), List.of());
        IntStream.range(1, 20_000).forEach(i -> deep.put(String.format("%05d", i), List.of(String.format("%05d", i - 1))));
        ClassOutlinePages.Page last = ClassOutlinePages.page(tree(deep), "1", "19999", false);
        assertEquals(20_000, last.maxDepth());
        assertEquals(IntStream.rangeClosed(19_999 - ClassOutlinePages.MAX_PARENTS, 19_999).boxed().toList(),
                last.rows().stream().map(ClassOutlinePages.Row::row).toList());
        assertEquals(ClassOutlinePages.MAX_PARENTS + 1, last.rows().get(0).count());
    }

    @Test
    void peopleOpeningTheSameOntologyTogetherShareOneOutline() {
        Map<String, List<String>> many = IntStream.range(0, 20_000).boxed()
                .collect(Collectors.toMap(i -> "c" + i, i -> i == 0 ? List.of() : List.of("c" + i / 2)));
        ClassTree tree = tree(many);

        assertEquals(1, IntStream.range(0, 8).parallel().mapToObj(i -> System.identityHashCode(tree.outline())).distinct().count());
    }

    private static List<String> names(ClassTree tree, String rows) {
        return ClassOutlinePages.page(tree, "7", rows, false).rows().stream().map(ClassOutlinePages.Row::label).toList();
    }

    @Test
    void theRowsAskedForComeWithTheirParents() {
        ClassTree tree = tree(parents("animal", "dog animal", "puppy dog", "kitten cat", "cat animal", "stone"));

        assertEquals(List.of("Thing", "animal", "cat", "kitten", "dog", "puppy", "stone"), names(tree, "0-6"));
        assertEquals(List.of("Thing", "animal", "dog", "puppy"), names(tree, "5"));
        assertEquals(List.of("Thing", "animal", "cat", "kitten", "stone"), names(tree, "3,6"));
        assertEquals(List.of("Thing", "animal", "cat", "stone"), names(tree, "6-900,2"));
        assertEquals(List.of(), names(tree, "7-20,99"));
        for (String wrong : List.of("", "-1", "1-", "a", "1,,2", "1 2", "12345678901", "1,".repeat(200) + "1")) {
            assertThrows(IllegalArgumentException.class, () -> names(tree, wrong), wrong);
        }
        assertEquals(List.of("Thing", "animal"), names(tree, "1,".repeat(199) + "1"));
    }

    @Test
    void theTopClassesAreSentWhenAskedFor() {
        ClassTree tree = tree(parents("animal", "dog animal", "puppy dog", "stone"));

        ClassOutlinePages.Page page = ClassOutlinePages.page(tree, "7", "0-1", true);

        assertEquals("7", page.revision());
        assertEquals(List.of(new ClassOutlinePages.Top(1, "animal", "animal", 2, 3), new ClassOutlinePages.Top(4, "stone", "stone", 0, 1)), page.tops());
        assertEquals(List.of(), ClassOutlinePages.page(tree, "7", "0-1", false).tops());
    }

    @Test
    void theNamesBelowAClassAreEachListedOnceEvenThroughOtherPlacesAndLoops() {
        ClassTree tree = tree(parents("body", "organ body", "kidney organ body loop", "left kidney", "loop kidney", "other"));

        ClassOutlinePages.Names names = ClassOutlinePages.names(tree, "7", "organ", 9);

        assertEquals("7", names.revision());
        assertEquals(3, names.classes());
        assertEquals(List.of("kidney", "left", "loop"), names.ids());
        assertEquals(names.ids().stream().map(tree::label).toList(), names.labels());
        assertEquals(List.of("kidney", "left"), ClassOutlinePages.names(tree, "7", "organ", 2).ids());
        assertEquals(3, ClassOutlinePages.names(tree, "7", "organ", 2).classes());
        assertEquals(0, ClassOutlinePages.names(tree, "7", "other", 9).classes());
        assertEquals(0, ClassOutlinePages.names(tree, "7", "unknown", 9).classes());
    }

    @Test
    void retiredClassesAreCountedApartAndNotListedAmongTheTopClasses() {
        Map<String, List<String>> parents = parents("animal", "dog animal", "old animal", "gone", "lost");
        Map<String, String> labels = parents.keySet().stream().collect(Collectors.toMap(id -> id, id -> id));

        ClassOutlinePages.Page page = ClassOutlinePages.page(ClassTree.of(labels, Map.of(), parents, Set.of("old", "gone", "lost"), 5), "1", "0-9", true);
        ClassOutlinePages.Page onlyOld = ClassOutlinePages.page(ClassTree.of(Map.of("gone", "gone"), Map.of(), Map.of(), Set.of("gone"), 1), "1", "0", true);

        assertEquals(List.of("animal"), page.tops().stream().map(ClassOutlinePages.Top::label).toList());
        assertEquals(1, page.topCount());
        assertEquals(new ClassOutlinePages.Retired(3, 2, 4), page.retired());
        assertEquals("gone", page.rows().get(4).label());
        assertEquals(List.of("gone"), onlyOld.tops().stream().map(ClassOutlinePages.Top::label).toList());
        assertEquals(new ClassOutlinePages.Retired(1, 0, 0), onlyOld.retired());
        assertNull(ClassOutlinePages.page(tree(parents), "1", "0", true).retired());
    }

    @Test
    void aClassInSeveralPlacesSaysWhereElseItIsListedAndEveryChildKnowsItsNumber() {
        List<ClassOutlinePages.Row> rows = rows(tree(parents("heart", "lung", "skin", "cough heart lung skin", "asthma lung")));

        assertEquals(List.of("Thing", "heart", "cough", "lung", "asthma", "cough", "skin", "cough"),
                rows.stream().map(ClassOutlinePages.Row::label).toList());
        assertEquals(new ClassOutlinePages.Elsewhere(5, "lung", 3), rows.get(2).elsewhere());
        assertEquals(new ClassOutlinePages.Elsewhere(2, "heart", 3), rows.get(5).elsewhere());
        assertEquals(new ClassOutlinePages.Elsewhere(2, "heart", 3), rows.get(7).elsewhere());
        assertNull(rows.get(4).elsewhere());
        assertEquals(List.of(0, 1, 1, 2, 1, 2, 3, 1), rows.stream().map(ClassOutlinePages.Row::ordinal).toList());
    }

    @Test
    void theShapeHasTheDepthTheNameLengthAndTheSecondPlacesOfEveryRow() {
        ClassTree tree = tree(parents("a", "bb", "ccc a bb", "l".repeat(300) + " a"));

        byte[] shape = ClassOutlinePages.shape(tree, "1").shape();

        assertEquals(List.of("Thing", "a", "ccc", "l".repeat(300), "bb", "ccc"), rows(tree).stream().map(ClassOutlinePages.Row::label).toList());
        assertEquals(List.of(0, 5, 1, 1, 2, 3, 2, 127, 1, 2, 2, 3 + 128),
                IntStream.range(0, shape.length).mapToObj(i -> Byte.toUnsignedInt(shape[i])).toList());
    }

    private static List<String> found(ClassTree tree, String text) {
        List<ClassOutlinePages.Row> rows = rows(tree);
        ClassOutlinePages.Matches matches = ClassOutlinePages.find(tree, "1", text, 0);
        assertEquals(matches.matches(), matches.rows().length);
        return Arrays.stream(matches.rows()).mapToObj(row -> rows.get(row).label()).toList();
    }

    @Test
    void searchFindsNamesInEveryLanguageAndAddresses() {
        Map<String, String> labels = Map.of("http://ex/obo#Disease", "Disease", "http://ex/obo#C_42", "Kidney stone",
                "http://ex/obo#C_43", "kidney failure");
        Map<String, List<String>> parents = Map.of("http://ex/obo#C_42", List.of("http://ex/obo#Disease"),
                "http://ex/obo#C_43", List.of("http://ex/obo#Disease", "http://ex/obo#C_42"));
        String chinese = "\u80be\u7ed3\u77f3";
        ClassTree tree = ClassTree.of(labels, Map.of("http://ex/obo#C_42", "Nierenstein\n" + chinese), parents, Set.of(), 3);

        assertEquals(List.of("kidney failure", "Kidney stone"), found(tree, "  KIDNEY "));
        assertEquals(List.of("kidney failure", "Kidney stone"), found(tree, "c_4"));
        assertEquals(List.of("Kidney stone"), found(tree, "nieren"));
        assertEquals(List.of("Kidney stone"), found(tree, chinese));
        assertEquals(List.of("Kidney stone"), found(tree, "http://ex/obo#C_42"));
        assertEquals(List.of("Disease", "kidney failure", "Kidney stone"), found(tree, "obo#"));
        assertEquals(List.of(), found(tree, "obo"));
    }

    private static List<String> called(ClassTree tree, String text) {
        List<ClassOutlinePages.Row> rows = rows(tree);
        return Arrays.stream(ClassOutlinePages.find(tree, "1", text, 0).first()).mapToObj(row -> rows.get(row).id()).toList();
    }

    @Test
    void searchPutsTheClassesWithExactlyThatNameFirstAndOtherwiseTheBestOne() {
        Map<String, String> labels = Map.of("http://ex/A", "acute lung disease", "http://ex/B", "Lung disease",
                "http://ex/C", "lung disease type 2", "http://ex/D", "pneumopathy");
        ClassTree tree = ClassTree.of(labels, Map.of("http://ex/D", "disease of the lung\nlung disease"), Map.of(), Set.of(), 4);

        assertEquals(List.of("http://ex/B", "http://ex/D"), called(tree, " LUNG disease "));
        assertEquals(List.of("http://ex/C"), called(tree, "c"));
        assertEquals(List.of("http://ex/C"), called(tree, "http://ex/C"));
        assertEquals(List.of("http://ex/B"), called(tree, "lung"));
        assertEquals(List.of(), called(tree, "heart"));
    }

    @Test
    void anExactNameIsToldEvenWhenItsRowIsNotAmongThoseSent() {
        Map<String, List<String>> parents = IntStream.range(0, ClassOutlinePages.MAX_MATCHES + 5).boxed()
                .collect(Collectors.toMap(i -> "item" + i, i -> List.of()));
        parents.put("zz item", List.of());
        Map<String, String> labels = parents.keySet().stream().collect(Collectors.toMap(id -> id, id -> id.equals("zz item") ? "zz item" : id));
        ClassTree tree = ClassTree.of(labels, Map.of("zz item", "item"), parents, Set.of(), labels.size());

        ClassOutlinePages.Matches matches = ClassOutlinePages.find(tree, "1", "item", 0);

        assertEquals(1, matches.first().length);
        assertTrue(matches.first()[0] > matches.rows()[matches.rows().length - 1]);
    }

    @Test
    void moreMatchesThanAreSentAreStillCounted() {
        Map<String, List<String>> parents = IntStream.range(0, ClassOutlinePages.MAX_MATCHES + 5).boxed()
                .collect(Collectors.toMap(i -> "item" + i, i -> List.of()));

        ClassOutlinePages.Matches matches = ClassOutlinePages.find(tree(parents), "1", "item", 0);

        assertEquals(ClassOutlinePages.MAX_MATCHES + 5, matches.matches());
        assertEquals(ClassOutlinePages.MAX_MATCHES, matches.rows().length);
    }

    @Test
    void aClassIsFoundAgainUnderTheParentItWasSeenUnder() {
        ClassTree tree = tree(parents("heart", "lung", "cough heart lung", "asthma lung"));

        List<ClassOutlinePages.Place> places = ClassOutlinePages.places(tree, "1", Arrays.asList(
                new ClassOutlinePages.Wanted("cough", null), new ClassOutlinePages.Wanted("cough", "lung"),
                new ClassOutlinePages.Wanted("cough", "asthma"), new ClassOutlinePages.Wanted("cough", "deleted"),
                new ClassOutlinePages.Wanted("lung", ClassTree.THING), new ClassOutlinePages.Wanted("deleted", null),
                new ClassOutlinePages.Wanted(ClassTree.THING, null), null)).places();

        assertEquals(Arrays.asList(new ClassOutlinePages.Place(2, 0), new ClassOutlinePages.Place(5, 0), new ClassOutlinePages.Place(2, 0),
                new ClassOutlinePages.Place(2, 0), new ClassOutlinePages.Place(3, 2), null, new ClassOutlinePages.Place(0, 5), null), places);
    }

    @Test
    void sharedNamesAndRetiredClassesAreMarked() {
        Map<String, String> labels = Map.of("http://a/x", "Heart", "http://b/x", "heart", "http://c/x", "Lung");
        ClassTree tree = ClassTree.of(labels, Map.of(), Map.of(), Set.of("http://c/x"), 3);

        Map<String, Integer> flags = rows(tree).stream().collect(Collectors.toMap(ClassOutlinePages.Row::id, ClassOutlinePages.Row::flags));

        assertEquals(ClassOutline.SHARED_NAME, flags.get("http://a/x"));
        assertEquals(ClassOutline.SHARED_NAME, flags.get("http://b/x"));
        assertEquals(ClassOutline.DEPRECATED, flags.get("http://c/x"));
    }

    @Test
    void countsThatWouldCostTooMuchAreLeftOutInsteadOfGuessed() {
        int[][] children = {{1, 2}, {3}, {3}, {}};
        int[][] parents = {{}, {0}, {0}, {1, 2}};
        String[] labels = {"a", "b", "c", "d"};

        ClassOutline exact = ClassOutline.of(new int[]{0}, children, parents, labels, new BitSet());
        ClassOutline tooCostly = ClassOutline.of(new int[]{0}, children, parents, labels, new BitSet(), 0);

        assertEquals(3, exact.count(1));
        assertEquals(-1, tooCostly.count(1));
        assertEquals(4, tooCostly.count(0));
    }
}
