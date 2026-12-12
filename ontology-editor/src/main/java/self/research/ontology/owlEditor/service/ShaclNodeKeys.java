package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.graph.Node;
import org.apache.jena.graph.Triple;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;

final class ShaclNodeKeys {

    private static final int DOWN_DEPTH = 24;
    private static final int UP_DEPTH = 3;
    private static final int FANOUT = 64;
    private static final int BUDGET = 4_000;

    private ShaclNodeKeys() {
    }

    static String of(Graph graph, Node node) {
        if (node == null || !node.isBlank()) {
            return String.valueOf(node);
        }
        try {
            int[] budget = {BUDGET};
            String own = down(graph, node, DOWN_DEPTH, new HashSet<>(), budget);
            String owners = up(graph, node, UP_DEPTH, new HashSet<>(), budget);
            return "_:" + digest(own + "^" + owners);
        } catch (TooLarge e) {
            return null;
        }
    }

    private static String down(Graph graph, Node node, int depth, Set<Node> visiting, int[] budget) {
        if (!node.isBlank()) {
            return node.toString();
        }
        if (depth == 0 || !visiting.add(node)) {
            return "_:";
        }
        spend(budget);
        try {
            List<String> parts = new ArrayList<>();
            for (Triple triple : graph.find(node, Node.ANY, Node.ANY).toList()) {
                parts.add(triple.getPredicate() + " " + down(graph, triple.getObject(), depth - 1, visiting, budget));
            }
            Collections.sort(parts);
            return "[" + String.join(";", capped(parts)) + "]";
        } finally {
            visiting.remove(node);
        }
    }

    private static String up(Graph graph, Node node, int depth, Set<Node> visiting, int[] budget) {
        if (depth == 0 || !visiting.add(node)) {
            return "";
        }
        spend(budget);
        try {
            List<String> parts = new ArrayList<>();
            for (Triple triple : graph.find(Node.ANY, Node.ANY, node).toList()) {
                Node owner = triple.getSubject();
                String ownerKey = owner.isBlank()
                        ? "_:" + digest(flat(graph, owner) + "^" + up(graph, owner, depth - 1, visiting, budget))
                        : owner.toString();
                parts.add(triple.getPredicate() + " " + ownerKey);
            }
            Collections.sort(parts);
            return String.join(";", capped(parts));
        } finally {
            visiting.remove(node);
        }
    }

    private static String flat(Graph graph, Node node) {
        List<String> parts = new ArrayList<>();
        for (Triple triple : graph.find(node, Node.ANY, Node.ANY).toList()) {
            parts.add(triple.getPredicate() + " " + (triple.getObject().isBlank() ? "_:" : triple.getObject().toString()));
        }
        Collections.sort(parts);
        return String.join(";", capped(parts));
    }

    private static List<String> capped(List<String> sorted) {
        return sorted.size() > FANOUT ? sorted.subList(0, FANOUT) : sorted;
    }

    private static void spend(int[] budget) {
        if (--budget[0] < 0) {
            throw new TooLarge();
        }
    }

    private static String digest(String text) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash, 0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static final class TooLarge extends RuntimeException {
        TooLarge() {
            super(null, null, false, false);
        }
    }
}
