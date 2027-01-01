package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

class LocalCheckMainTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String COWS = "@prefix : <http://example.org/farm#> .\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\n"
            + "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n:Cow a owl:Class .\n";

    @TempDir
    Path folder;

    private static List<String> answers(String content, String... request) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] input = (JSON.writeValueAsString(request) + "\n" + content).getBytes(StandardCharsets.UTF_8);
        LocalCheckMain.run(new String[]{"-"}, new ByteArrayInputStream(input), new PrintStream(out, true, StandardCharsets.UTF_8));
        return out.toString(StandardCharsets.UTF_8).lines().toList();
    }

    private String write(String name) throws IOException {
        return Files.writeString(folder.resolve(name), COWS).toString();
    }

    @Test
    void readsTheFileNamesFromTheInputInAnyAlphabet() throws Exception {
        String now = write("பசு 牛.ttl");
        String before = write("பழைய 旧.ttl");

        List<JsonNode> reports = answers("", "check", "--original", now, "--thorough-seconds", "0", "--older", before, now)
                .stream().map(JSON::readTree).toList();

        assertEquals(List.of(now, before), reports.stream().map(report -> report.get("file").asString()).toList());
        reports.forEach(report -> assertFalse(report.has("error"), report.toString()));
    }

    @Test
    void readsTheTextsOfAnEditAfterTheRequest() throws Exception {
        String after = COWS + ":Cow rdfs:label \"பசு\\n牛\"@ta .\n";

        assertEquals(List.of("OK"), answers(COWS + "\0" + after, "edit", "ttl", "add", "http://example.org/farm#Cow",
                "http://www.w3.org/2000/01/rdf-schema#label", "lit", "பசு\n牛", "ta", "", ""));
    }
}
