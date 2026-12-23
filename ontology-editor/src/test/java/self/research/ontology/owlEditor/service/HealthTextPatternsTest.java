package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.rdf.model.ModelFactory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.Duration;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

class HealthTextPatternsTest {
    private static final String HEAD = """
            @prefix sh: <http://www.w3.org/ns/shacl#> .
            @prefix ex: <urn:x:> .
            """;

    @ParameterizedTest
    @CsvSource(delimiter = ';', value = {
            "^[A-Z]{2}\\d{4}$ ; ; AB1234 ; ab1234",
            "joh ; i ; JOHN ; Mary",
            "^b$ ; m ; 'a\nb' ; ab",
            "a.b ; s ; 'a\nb' ; ab",
            "a.b ; q ; xa.bx ; acb",
            "a.b ; qi ; A.B ; acb",
            "\\Qa\\E ; q ; x\\Qa\\E ; a",
            "C:\\\\value ; ; C:\\value ; C:value",
            "^[\\w.-]+@[\\w-]+$ ; ; a.b-c@d-e ; a b@c",
            "^[]a]+$ ; ; ]a ; b",
            "^[\\d-.]+$ ; ; 1-2.3 ; a",
            "^[a-c-9]+$ ; ; a-9 ; 8",
            "^\\p{Alpha}[\\p{Alnum}_]*$ ; ; Ab_9 ; 9a",
            "^\\uD83D\\uDE00$ ; ; 😀 ; 😁",
            "^(?<year>\\d{4})(?i:ad)$ ; ; 2026AD ; 26ad",
            "^[a-z\\x{10000}-\\x{10FFFF}]+$ ; i ; A😀 ; é",
            "^\\Qa.b\\E+$ ; ; a.bbb ; axb",
            "^\\u0041+$ ; ; AAA ; B",
            "^\\p{L}+$ ; ; été ; a1",
            "^(?:a|bc)+$ ; ; abca ; abcd",
            "^[A-Z]{2}\\d{2}[A-Z0-9]{4}\\d{7}([A-Z0-9]?){0,16}$ ; ; GB82WEST12345698765432 ; GB82"})
    void matchesAndRejectsText(String pattern, String flags, String good, String bad) {
        assertEquals(0, issues(rule(pattern, flags), data(good)));
        assertEquals(1, issues(rule(pattern, flags), data(bad)));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "sh:property [ sh:path ex:n ; sh:pattern \"a$\" ]",
            "sh:property [ sh:path ex:n ; sh:node [ sh:pattern \"a$\" ] ]",
            "sh:property [ sh:path ex:n ; sh:and ( [ sh:pattern \"a$\" ] ) ]",
            "sh:property [ sh:path ex:n ; sh:or ( [ sh:pattern \"a$\" ] [ sh:pattern \"b$\" ] ) ]",
            "sh:property [ sh:path ex:n ; sh:xone ( [ sh:pattern \"a$\" ] ) ]",
            "sh:property [ sh:path ex:n ; sh:not [ sh:not [ sh:pattern \"a$\" ] ] ]",
            "sh:property [ sh:path ex:n ; sh:qualifiedValueShape [ sh:pattern \"a$\" ] ; sh:qualifiedMinCount 1 ]",
            "sh:node [ sh:property [ sh:path ex:n ; sh:pattern \"a$\" ] ]"})
    void nestedPatternsAlsoRunOnTheSafeEngine(String constraint) {
        String shapes = HEAD + "ex:S a sh:NodeShape ; sh:targetNode ex:a ; " + constraint + " .";
        assertEquals(0, issues(shapes, data("a")), constraint);
        assertEquals(1, issues(shapes, data("a\n")), constraint);
    }

    @Test
    void slowPatternsFinishQuickly() {
        assertTimeoutPreemptively(Duration.ofSeconds(5), () ->
                assertEquals(1, issues(rule("^(a+)+$", null), data("a".repeat(50_000) + "!"))));
    }

    @Test
    void aLongTextStopsAtTheDeadline() {
        String shapes = rule("(x+x+)+y", null);
        Graph data = data("x".repeat(3_000_000));
        long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(50);
        var result = assertTimeoutPreemptively(Duration.ofSeconds(5),
                () -> HealthShaclTrial.validate(shapes, data, deadline, 100));
        assertEquals("NOT_RUN", result.check().status());
        assertTrue(result.findings().isEmpty());
    }

    @ParameterizedTest
    @ValueSource(strings = {"(?=a)b", "(?<=a)b", "(?<!a)b", "(a)\\1", "a*+b", "(?>a)b", "[a-z&&[b-d]]", "[a[bc]]", "(?U)\\w",
            "(?iU:a)", "(?x)a b", "\\v", "\\R", "\\X", "\\b{g}", "\\uD83D", "[a-z&&[^aeiou]]",
            "((a{1000}){1000}){1000}", "(\\w{500}){500}",
            "((a{100}){100}){100}", "a{99999}", "^\\0101$", "(a)\\12", "x{99}(?i){99}(?i){99}", "x{50}(?i){50}(?i){50}(?i){50}(?i){50}", "a(?i){2}",
            "(?i)[\\u00C0-\\uFFFD]", "(?i)\u1C80", "(\\Q\\E?i)[\\u00C0-\\uFFFD]", "x{50}(?i)\\Q\\E{50}(?i)\\Q\\E{50}(?i)\\Q\\E{50}",
            "x{20}(?i)\\Q\\E{20}", "[\\d--\\uFFFD]", "[\\pL--\\uFFFD]", "[\\Q\\E][:digit:]--\\uFFFD]", "(?i:[ -\\uFFFD])", "(a{900}){0,3}"})
    void patternsTheSafeEngineCannotRunTheSameWayAreRefused(String pattern) {
        var result = assertTimeoutPreemptively(Duration.ofSeconds(5),
                () -> HealthShaclTrial.validate(rule(pattern, null), data("a"), later(), 100));
        assertEquals("SHAPES_UNSUPPORTED", result.check().reason(), pattern);
        String message = HealthShapeSaveCheck.inspect(rule(pattern, null)).message();
        assertTrue(message.contains("the text pattern " + pattern), message);
    }

    @Test
    void oversizedPatternsAndUnknownFlagsAreRefused() {
        assertEquals("SHAPES_UNSUPPORTED", reason(rule("a".repeat(HealthTextPatterns.MAX_CHARS + 1), null)));
        assertEquals("SHAPES_UNSUPPORTED", reason(rule("(".repeat(150) + "a" + ")".repeat(150), null)));
        assertEquals("SHAPES_UNSUPPORTED", reason(rule("a b", "x")));
        StringBuilder many = new StringBuilder(HEAD);
        for (int i = 0; i < 12; i++) many.append("ex:S").append(i).append(" a sh:NodeShape ; sh:pattern \"a{950}\" .\n");
        assertEquals("SHAPES_UNSUPPORTED", reason(many.toString()));
    }

    @ParameterizedTest
    @ValueSource(strings = {"^[\\u00C0-\\uFFFD]+$", "[^ -\uFFFD]", "\u1C80", "\\x{1c88}", "[a\u1C85]", "\\Q\u1C80\\E"})
    void ignoringCaseNeverStartsAnEndlessCompile(String pattern) {
        for (String flags : new String[] {"i", "iq"}) {
            boolean harmless = flags.equals("iq") && pattern.chars().noneMatch(c -> c >= 0x1C80 && c <= 0x1C88);
            String reason = assertTimeoutPreemptively(Duration.ofSeconds(5), () -> reason(rule(pattern, flags)));
            assertEquals(harmless ? null : "SHAPES_UNSUPPORTED", reason, pattern + " " + flags);
        }
        assertNull(reason(rule(pattern, null)), pattern);
    }

    @Test
    void ordinaryPatternsThatIgnoreCaseStillRun() {
        for (String pattern : new String[] {"^[a-z0-9 _-]+$", "[^a]", "\\p{L}+", "[\\u0400-\\u04FF]"}) {
            assertNull(reason(rule(pattern, "i")), pattern);
        }
    }

    @Test
    void manyLargeClassesThatIgnoreCaseAreRefusedQuickly() {
        StringBuilder many = new StringBuilder(HEAD);
        for (int i = 0; i < 30; i++) {
            many.append("ex:S").append(i).append(" a sh:NodeShape ; sh:flags \"i\" ; sh:pattern \"[")
                    .append("\u1C8A-\uD83A\uDD42".repeat(200)).append("]\" .\n");
        }
        assertEquals("SHAPES_UNSUPPORTED",
                assertTimeoutPreemptively(Duration.ofSeconds(2), () -> reason(many.toString())));
    }

    @Test
    void manyFailedPatternsOnAHugeValueKeepShortMessages() {
        StringBuilder shapes = new StringBuilder(HEAD + "ex:S a sh:NodeShape ; sh:targetNode ex:a ; sh:property [ sh:path ex:n");
        for (int i = 0; i < 480; i++) shapes.append(" ; sh:pattern \"b").append(i).append("\"");
        String rules = shapes + " ] .";
        var result = HealthShaclTrial.validate(rules, data("x".repeat(20_000)), later(), 1_000);
        assertEquals("COMPLETE", result.check().status(), () -> String.valueOf(result.check()));
        assertEquals(480, result.findings().size());
        assertTrue(result.findings().stream().allMatch(f -> f.message().length() < 400));

        Graph huge = data("x".repeat(3_000_000));
        long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(500);
        var stopped = assertTimeoutPreemptively(Duration.ofSeconds(5),
                () -> HealthShaclTrial.validate(rules, huge, deadline, 1_000));
        assertEquals("NOT_RUN", stopped.check().status());
    }

    @Test
    void repeatedFlagsAndCrowdedClassesCannotMultiplyTheWork() {
        String crowded = "[" + "\\\\pL\\\\pN".repeat(120) + "x]";
        StringBuilder oneShape = new StringBuilder(HEAD + "ex:S a sh:NodeShape ; sh:flags \"i\", \"ii\" ; sh:pattern \"a\" .");
        assertEquals("SHAPES_UNSUPPORTED", reason(oneShape.toString()));
        assertTrue(HealthShapeSaveCheck.inspect(oneShape.toString()).message().contains("more than one sh:flags value"));

        StringBuilder accepted = new StringBuilder(HEAD);
        for (int i = 0; i < 19; i++) {
            accepted.append("ex:S").append(i).append(" a sh:NodeShape ; sh:flags \"i\" ; sh:pattern \"").append(crowded)
                    .append("{").append(i + 1).append("}\" .\n");
        }
        assertNull(assertTimeoutPreemptively(Duration.ofSeconds(3), () -> reason(accepted.toString())));
    }

    @Test
    void brokenPatternsAreInvalid() {
        assertEquals("SHAPES_INVALID", reason(rule("(", null)));
        assertEquals("SHAPES_INVALID", reason(rule("[a", null)));
    }

    @Test
    void savingAndSummarisingAllowAPattern() {
        String shapes = rule("^A", null);
        assertNull(HealthShapeSaveCheck.inspect(shapes));
        assertTrue(HealthShapeSummary.summarize(shapes).toString().contains("must match the pattern ^A"));
    }

    private static String reason(String shapes) {
        return HealthShaclTrial.validate(shapes, data("a"), later(), 100).check().reason();
    }

    private static int issues(String shapes, Graph data) {
        var result = HealthShaclTrial.validate(shapes, data, later(), 100);
        assertEquals("COMPLETE", result.check().status(), () -> String.valueOf(result.check()));
        return result.findings().size();
    }

    private static String rule(String pattern, String flags) {
        return HEAD + "ex:S a sh:NodeShape ; sh:targetNode ex:a ; sh:property [ sh:path ex:n ; sh:pattern \""
                + pattern.replace("\\", "\\\\") + "\"" + (flags == null ? "" : " ; sh:flags \"" + flags + "\"") + " ] .";
    }

    private static Graph data(String value) {
        var model = ModelFactory.createDefaultModel();
        model.createResource("urn:x:a").addProperty(model.createProperty("urn:x:n"), value);
        return model.getGraph();
    }

    private static long later() {
        return System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
    }
}
