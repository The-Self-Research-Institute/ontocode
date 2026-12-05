package self.research.ontology.owlEditor.service;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

final class NamedSubclassCycles {

    private NamedSubclassCycles() {
    }

    static Set<String> find(List<Map<String, String>> edges) {
        Map<String, List<String>> parents = new HashMap<>();
        Map<String, List<String>> children = new HashMap<>();
        for (var edge : edges) {
            String child = edge.get("child");
            String parent = edge.get("parent");
            parents.computeIfAbsent(child, key -> new ArrayList<>()).add(parent);
            parents.computeIfAbsent(parent, key -> new ArrayList<>());
            children.computeIfAbsent(parent, key -> new ArrayList<>()).add(child);
        }

        var finished = new ArrayDeque<String>();
        var seen = new HashSet<String>();
        for (String node : parents.keySet()) {
            if (seen.add(node)) {
                finishDepthFirst(node, parents, seen, finished);
            }
        }

        var cycles = new TreeSet<String>();
        seen.clear();
        for (String node : finished) {
            if (seen.add(node)) {
                var component = collectComponent(node, children, seen);
                if (component.size() > 1 || parents.get(node).contains(node)) {
                    cycles.addAll(component);
                }
            }
        }
        return cycles;
    }

    private static void finishDepthFirst(String root, Map<String, List<String>> next, Set<String> seen,
                                         Deque<String> finished) {
        var stack = new ArrayDeque<Frame>();
        stack.push(new Frame(root, next.get(root).iterator()));
        while (!stack.isEmpty()) {
            Frame frame = stack.peek();
            if (!frame.successors().hasNext()) {
                finished.push(stack.pop().node());
                continue;
            }
            String target = frame.successors().next();
            if (seen.add(target)) {
                stack.push(new Frame(target, next.get(target).iterator()));
            }
        }
    }

    private static List<String> collectComponent(String root, Map<String, List<String>> next, Set<String> seen) {
        var pending = new ArrayDeque<String>();
        var component = new ArrayList<String>();
        pending.push(root);
        while (!pending.isEmpty()) {
            String node = pending.pop();
            component.add(node);
            for (String target : next.getOrDefault(node, List.of())) {
                if (seen.add(target)) {
                    pending.push(target);
                }
            }
        }
        return component;
    }

    private record Frame(String node, Iterator<String> successors) {
    }
}

