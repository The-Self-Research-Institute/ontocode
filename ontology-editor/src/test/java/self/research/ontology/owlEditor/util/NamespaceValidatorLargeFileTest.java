package self.research.ontology.owlEditor.util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.BufferedWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class NamespaceValidatorLargeFileTest {

    private static final String OK = "@prefix ok: <http://example.org/ok#> .\n";
    private static final String BAD = "@prefix oboInOwl: <http://www.geneontology.org/formats/oboInOwl#%3rdf> .\n";

    private static void triples(BufferedWriter w, int from, int count) throws Exception {
        for (int i = from; i < from + count; i++) {
            w.write("<http://example.org/s" + i + "> <http://example.org/p> \"value " + i + "\" .\n");
        }
    }

    private static Path write(Path dir, String name, String head, String middle, int triples, String tail)
            throws Exception {
        Path file = dir.resolve(name);
        try (BufferedWriter w = Files.newBufferedWriter(file, StandardCharsets.UTF_8)) {
            w.write(head);
            triples(w, 0, triples);
            w.write(middle);
            triples(w, triples, 10);
            w.write(tail);
        }
        return file;
    }

    @Test
    void invalidDeclarationAfterTensOfThousandsOfTriplesIsCaught(@TempDir Path dir) throws Exception {
        Path file = write(dir, "late.ttl", OK, BAD, 60000, "");
        assertTrue(Files.size(file) > 3_000_000);
        assertTrue(NamespaceValidator.headDeclaresInvalidNamespace(file));
    }

    @Test
    void invalidDeclarationInSecondPrefixBlockAfterDataIsCaught(@TempDir Path dir) throws Exception {
        Path file = write(dir, "second.ttl", OK, "@prefix more: <http://example.org/more#> .\n" + BAD, 40000, "");
        assertTrue(NamespaceValidator.headDeclaresInvalidNamespace(file));
    }

    @Test
    void sparqlStyleInvalidDeclarationLateInFileIsCaught(@TempDir Path dir) throws Exception {
        Path file = write(dir, "sparql.ttl", OK, "PREFIX bad: <http://example.org/a b#>\n", 50000, "");
        assertTrue(NamespaceValidator.headDeclaresInvalidNamespace(file));
    }

    @Test
    void invalidDeclarationAtVeryEndOfFileIsCaught(@TempDir Path dir) throws Exception {
        Path file = write(dir, "end.ttl", OK, "", 50000, BAD);
        assertTrue(NamespaceValidator.headDeclaresInvalidNamespace(file));
    }

    @Test
    void largeValidFileWithManyPrefixBlocksIsNotRejected(@TempDir Path dir) throws Exception {
        Path file = write(dir, "valid.ttl", OK,
                "@prefix more: <http://example.org/more#> .\nPREFIX é: <http://münchen.example/ns#>\n", 80000, "");
        assertTrue(Files.size(file) > 4_000_000);
        assertFalse(NamespaceValidator.headDeclaresInvalidNamespace(file));
    }

    @Test
    void largeValidFileWithPrefixLikeTextInLiteralsIsNotRejected(@TempDir Path dir) throws Exception {
        Path file = dir.resolve("literals.ttl");
        try (BufferedWriter w = Files.newBufferedWriter(file, StandardCharsets.UTF_8)) {
            w.write(OK);
            for (int i = 0; i < 30000; i++) {
                w.write("<http://example.org/s" + i + "> <http://example.org/p> \"see http://example.org/a%20b#\" .\n");
            }
        }
        assertFalse(NamespaceValidator.headDeclaresInvalidNamespace(file));
    }

    @Test
    void declarationStraddlingScanBufferBoundaryIsStillCaught(@TempDir Path dir) throws Exception {
        for (int pad = 65000; pad < 66100; pad += 97) {
            Path file = dir.resolve("edge" + pad + ".ttl");
            Files.writeString(file, OK + "# " + "x".repeat(pad) + "\n" + BAD + "<http://e/s> <http://e/p> <http://e/o> .\n");
            assertTrue(NamespaceValidator.headDeclaresInvalidNamespace(file), "pad " + pad);
        }
    }

    @Test
    void validOnlyScalesToManyDeclarations() {
        Map<String, String> in = new LinkedHashMap<>();
        for (int i = 0; i < 20000; i++) {
            in.put("p" + i, "http://example.org/ns" + i + "#");
        }
        in.put("bad", "http://example.org/%3");
        Map<String, String> out = NamespaceValidator.validOnly(in);
        assertEquals(20000, out.size());
        assertFalse(out.containsKey("bad"));
    }
}
