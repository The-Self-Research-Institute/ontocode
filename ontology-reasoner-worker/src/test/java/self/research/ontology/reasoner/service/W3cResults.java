package self.research.ontology.reasoner.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.DynamicTest;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.concurrent.Callable;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.fail;

final class W3cResults {

    static final String TIMEOUT_MARK = "TIMEOUT ";
    static final String INCOMPLETE_MARK = "INCOMPLETE ";

    static final class TimedOut extends RuntimeException {
        TimedOut(String message) {
            super(message);
        }
    }

    private final Map<String, String> known = new LinkedHashMap<>();
    private final Set<String> names = new LinkedHashSet<>();
    private final Set<String> passed = new TreeSet<>();
    private final Map<String, String> knownFailures = new TreeMap<>();
    private final Map<String, String> notApplicable = new TreeMap<>();
    private final Map<String, String> unexpected = new TreeMap<>();

    W3cResults(String knownFailuresFile) throws Exception {
        try (InputStream in = W3cResults.class.getResourceAsStream(W3cOwlSuite.RESOURCES + knownFailuresFile)) {
            for (String line : new String(in.readAllBytes(), StandardCharsets.UTF_8).split("\\R")) {
                if (line.isBlank() || line.startsWith("#")) {
                    continue;
                }
                String[] parts = line.split("\t", 2);
                if (parts.length != 2 || parts[1].isBlank() || known.put(parts[0], parts[1]) != null
                        || parts[1].startsWith(INCOMPLETE_MARK) && !mayBeIncomplete(parts[0])) {
                    throw new IllegalStateException("Bad or repeated line in " + knownFailuresFile + ": " + line);
                }
            }
        }
    }

    DynamicTest check(String name, Callable<String> check) {
        register(name);
        return DynamicTest.dynamicTest(name, () -> judge(name, failureOf(check)));
    }

    DynamicTest skipped(String name, String reason) {
        register(name);
        return DynamicTest.dynamicTest(name, () -> {
            notApplicable.put(name, reason);
            Assumptions.abort("Not applicable: " + reason);
        });
    }

    private void register(String name) {
        if (!names.add(name)) {
            throw new IllegalStateException("Two checks are called " + name);
        }
    }

    private static Throwable failureOf(Callable<String> check) {
        try {
            String problem = check.call();
            return problem == null ? null : new AssertionError(problem);
        } catch (Exception | AssertionError | StackOverflowError e) {
            return e;
        }
    }

    private static boolean mayBeIncomplete(String name) {
        return name.endsWith(" InconsistencyTest ELK") || name.endsWith(" PositiveEntailmentTest ELK");
    }

    boolean timeoutExpected(String name) {
        return known.getOrDefault(name, "").startsWith(TIMEOUT_MARK);
    }

    private static String shorten(Throwable failure) {
        String text = String.valueOf(failure);
        return text.length() > 600 ? text.substring(0, 600) + "..." : text;
    }

    void judge(String name, Throwable failure) {
        String reason = known.get(name);
        boolean timeoutExpected = timeoutExpected(name);
        boolean incomplete = reason != null && reason.startsWith(INCOMPLETE_MARK);
        if (incomplete && failure instanceof AssertionError) {
            notApplicable.put(name, reason);
            Assumptions.abort("Not applicable: " + reason);
        }
        if (failure == null && (reason == null || timeoutExpected)) {
            passed.add(name);
        } else if (failure != null && reason != null && !incomplete && timeoutExpected == failure instanceof TimedOut) {
            knownFailures.put(name, reason);
        } else if (failure == null) {
            unexpected.put(name, "listed as a known failure but passes now");
            fail(name + " passes now, remove it from the known failures: " + reason);
        } else {
            unexpected.put(name, shorten(failure));
            throw new AssertionError(name + ": " + failure + (reason == null ? "" : " (listed for another reason: "
                    + reason + ")"), failure);
        }
    }

    void assertListedNamesExist() {
        Set<String> unknown = new LinkedHashSet<>(known.keySet());
        unknown.removeAll(names);
        assertEquals(Set.of(), unknown, "known failures that name no check");
    }

    void write(String file, String suite) throws Exception {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("suite", suite);
        out.put("total", passed.size() + knownFailures.size() + unexpected.size() + notApplicable.size());
        out.put("passed", passed.size());
        out.put("knownFailures", knownFailures.size());
        out.put("unexpected", unexpected.size());
        out.put("notApplicable", notApplicable.size());
        out.put("knownFailureReasons", knownFailures);
        out.put("unexpectedReasons", unexpected);
        out.put("notApplicableReasons", notApplicable);
        Path target = Path.of("target", "w3c", file);
        Files.createDirectories(target.getParent());
        new ObjectMapper().writerWithDefaultPrettyPrinter().writeValue(target.toFile(), out);
    }
}
