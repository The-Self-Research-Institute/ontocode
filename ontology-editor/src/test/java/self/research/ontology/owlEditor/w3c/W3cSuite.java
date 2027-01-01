package self.research.ontology.owlEditor.w3c;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DynamicTest;
import org.opentest4j.TestAbortedException;

import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

public final class W3cSuite {

    public static final class Mismatch extends AssertionError {
        public Mismatch(String message) {
            super(message);
        }

        public Mismatch(String message, Throwable cause) {
            super(message, cause);
        }
    }

    @FunctionalInterface
    public interface Check {
        void run() throws Exception;
    }

    private final String name;
    private final int expectedTests;
    private final Path knownFailuresFile;
    private final Map<String, String> knownFailures;
    private final Map<String, String> policyRefusals;
    private final Set<String> registered = new LinkedHashSet<>();
    private final Set<String> refused = new LinkedHashSet<>();
    private final Map<String, Integer> failureReasons = new TreeMap<>();
    private int executed;
    private int passed;
    private int known;
    private int unexpected;

    public W3cSuite(String folder, String name, int expectedTests) {
        this.name = name;
        this.expectedTests = expectedTests;
        Path directory = W3cFiles.directory(folder);
        this.knownFailuresFile = directory.resolve("known-failures-" + name + ".tsv");
        this.knownFailures = W3cFiles.table(knownFailuresFile);
        this.policyRefusals = W3cFiles.table(directory.resolve("policy-refusals-" + name + ".tsv"));
    }

    public DynamicTest test(String key, String displayName, Path source, Check check) {
        if (!registered.add(key)) {
            throw new IllegalStateException("Registered twice: " + key);
        }
        URI uri = source.toUri();
        return DynamicTest.dynamicTest(displayName, uri, () -> run(key, check));
    }

    private void run(String key, Check check) throws Exception {
        executed++;
        String reason = knownFailures.get(key);
        try {
            check.run();
        } catch (Mismatch e) {
            if (reason == null) {
                unexpected++;
                throw new Mismatch(key + ": " + e.getMessage(), e);
            }
            known++;
            failureReasons.merge(reason, 1, Integer::sum);
            throw new TestAbortedException("Known failure: " + reason + " [" + e.getMessage() + "]");
        } catch (Exception | Error e) {
            unexpected++;
            throw e;
        }
        if (reason != null) {
            unexpected++;
            Assertions.fail(key + " passes now; remove it from " + knownFailuresFile.getFileName());
        }
        passed++;
    }

    public void refusedByPolicy(String key, String message) {
        refused.add(key);
        String listed = policyRefusals.get(key);
        if (!message.equals(listed)) {
            throw new AssertionError("Unlisted policy refusal\t" + key + "\t" + message);
        }
    }

    public void notRefusedByPolicy(String key) {
        if (policyRefusals.containsKey(key)) {
            throw new AssertionError(key + " is no longer refused by policy; remove it from the list");
        }
    }

    public void verifyLists() {
        Assertions.assertEquals(expectedTests, registered.size(), "number of tests in suite " + name);
        assertRegistered(knownFailures.keySet());
        assertRegistered(policyRefusals.keySet());
    }

    private void assertRegistered(Set<String> listed) {
        Set<String> unknown = new LinkedHashSet<>(listed);
        unknown.removeAll(registered);
        Assertions.assertTrue(unknown.isEmpty(), "Listed tests that do not exist in suite " + name + ": " + unknown);
    }

    public void writeCounts() throws IOException {
        Map<String, Object> counts = new LinkedHashMap<>();
        counts.put("suite", name);
        counts.put("total", registered.size());
        counts.put("passed", passed);
        counts.put("knownFailures", known);
        counts.put("skipped", registered.size() - executed);
        counts.put("unexpected", unexpected);
        counts.put("refusedByPolicy", refused.size());
        counts.put("knownFailureReasons", failureReasons);
        Path directory = Files.createDirectories(Path.of("target", "w3c"));
        new ObjectMapper().writerWithDefaultPrettyPrinter().writeValue(directory.resolve(name + ".json").toFile(), counts);
    }
}
