package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ClassTreeTest {

    private static ClassTree tree(Map<String, List<String>> parents, String... deprecated) {
        Map<String, String> labels = new HashMap<>();
        parents.keySet().forEach(iri -> labels.put(iri, iri));
        return ClassTree.of(labels, Map.of(), parents, Set.of(deprecated), labels.size());
    }

    private static Set<String> clickThroughEverything(ClassTree tree, int perClick) {
        Set<String> seen = new LinkedHashSet<>();
        List<String> waiting = new ArrayList<>(List.of(ClassTree.THING));
        while (!waiting.isEmpty()) {
            String parent = waiting.remove(waiting.size() - 1);
            List<String> all = new ArrayList<>();
            for (int offset = 0; offset < tree.childCount(parent); offset += perClick) {
                all.addAll(tree.children(parent, offset, perClick));
            }
            assertEquals(tree.childCount(parent), all.size());
            assertEquals(all.size(), new HashSet<>(all).size());
            for (String child : all) {
                if (seen.add(child)) {
                    waiting.add(child);
                }
            }
        }
        return seen;
    }

    @Test
    void theFirstPictureShowsClassesInUseBeforeRetiredOnes() {
        Map<String, List<String>> parents = new HashMap<>();
        IntStream.range(0, 50).forEach(i -> parents.put("old" + i, List.of()));
        parents.put("part", List.of());
        parents.put("process", List.of());
        IntStream.range(0, 6).forEach(i -> parents.put("process " + i, List.of("process")));
        String[] retired = IntStream.range(0, 50).mapToObj(i -> "old" + i).toArray(String[]::new);

        ClassTree.Start start = tree(parents, retired).start(35, 20);

        assertEquals(8, start.classes().size());
        assertEquals(new ClassTree.Branch(ClassTree.THING, 2, 52), start.branches().get(0));
        assertTrue(start.classes().stream().noneMatch(iri -> iri.startsWith("old")));
        Map<String, List<String>> onlyOld = IntStream.range(0, 50).boxed().collect(Collectors.toMap(i -> "old" + i, i -> List.of()));
        assertEquals(35, tree(onlyOld, retired).start(35, 20).classes().size());
    }

    private static List<String> allBelow(ClassTree tree, String parent) {
        return tree.children(parent, 0, tree.childCount(parent));
    }

    @ParameterizedTest
    @ValueSource(longs = {1, 2, 3, 4, 5, 6, 7, 8})
    void everyClassCanBeReachedByClickingEvenInsideLoops(long seed) {
        Random random = new Random(seed);
        int size = 400;
        Map<String, List<String>> parents = new HashMap<>();
        for (int i = 0; i < size; i++) {
            List<String> above = new ArrayList<>();
            for (int p = random.nextInt(4); p > 0; p--) {
                above.add("c" + random.nextInt(size + 20));
            }
            parents.put("c" + i, above);
        }
        ClassTree tree = tree(parents);

        assertEquals(parents.keySet(), clickThroughEverything(tree, 7));
        for (String iri : parents.keySet()) {
            List<String> path = tree.pathFromTop(iri);
            assertEquals(iri, path.get(path.size() - 1));
            assertTrue(allBelow(tree, ClassTree.THING).contains(path.get(0)));
            for (int i = 1; i < path.size(); i++) {
                assertTrue(allBelow(tree, path.get(i - 1)).contains(path.get(i)));
            }
        }
    }

    @Test
    void theFirstScreenIsSmallAndNeverSkipsAClassInALongList() {
        Map<String, List<String>> parents = new HashMap<>(Map.of("a", List.of(), "b", List.of(), "z", List.of()));
        for (int i = 0; i < 300; i++) {
            parents.put("a" + (1000 + i), List.of("a"));
            parents.put("b" + (1000 + i), List.of("b"));
        }
        ClassTree tree = tree(parents);
        ClassTree.Start start = tree.start(35, 20);

        assertEquals(35, start.classes().size());
        assertEquals(List.of("a", "b", "z"), start.classes().subList(0, 3));
        for (ClassTree.Branch branch : start.branches()) {
            assertTrue(start.classes().containsAll(tree.children(branch.parent(), 0, branch.shown())));
            assertEquals(tree.childCount(branch.parent()), branch.total());
        }
        assertEquals(300, start.branches().stream().filter(b -> b.parent().equals("a")).findFirst().orElseThrow().total());
    }

    @Test
    void usefulTopClassesComeBeforeEmptyAndDeprecatedOnes() {
        ClassTree tree = tree(Map.of("a-old", List.of(), "b-alone", List.of(), "c-parent", List.of(), "d", List.of("c-parent")), "a-old");

        assertEquals(List.of("c-parent", "b-alone", "a-old"), tree.children(ClassTree.THING, 0, 10));
        assertTrue(tree.isDeprecated("a-old"));
        assertFalse(tree.isDeprecated("d"));
    }

    @Test
    void onlyTheTopLoopIsListedAtTheTop() {
        ClassTree oneLoop = tree(Map.of("alpha", List.of("b"), "b", List.of("c"), "c", List.of("b")));
        assertEquals(List.of("b"), oneLoop.children(ClassTree.THING, 0, 10));
        assertEquals(List.of("b", "alpha"), oneLoop.pathFromTop("alpha"));

        ClassTree twoLoops = tree(Map.of("a", List.of("b"), "b", List.of("a", "x"), "x", List.of("y"), "y", List.of("x")));
        assertEquals(List.of("x"), twoLoops.children(ClassTree.THING, 0, 10));
        assertEquals(Set.of("a", "b", "x", "y"), clickThroughEverything(twoLoops, 20));
    }

    @Test
    void sameNamesKeepAFixedOrder() {
        Map<String, String> labels = Map.of("http://x/2", "Same", "http://x/1", "same", "http://x/3", "");
        ClassTree tree = ClassTree.of(labels, Map.of(), Map.of(), Set.of(), 3);

        assertEquals(List.of("http://x/3", "http://x/1", "http://x/2"), tree.children(ClassTree.THING, 0, 10));
        assertEquals("3", tree.label("http://x/3"));
    }

    @Test
    void anUnknownClassHasNothingBelowIt() {
        ClassTree tree = tree(Map.of("a", List.of()));

        assertEquals(Collections.emptyList(), tree.children("missing", 0, 10));
        assertEquals(Collections.emptyList(), tree.children("a", 50, 10));
        assertEquals(Collections.emptyList(), tree.pathFromTop("missing"));
        assertEquals(0, tree.childCount("missing"));
    }

    @Test
    void anEmptyOntologyOpensEmpty() {
        ClassTree.Start start = tree(Map.of()).start(35, 20);

        assertTrue(start.classes().isEmpty());
        assertTrue(start.branches().isEmpty());
    }
}
