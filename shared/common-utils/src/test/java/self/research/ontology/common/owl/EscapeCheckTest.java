package self.research.ontology.common.owl;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFHandler;
import org.eclipse.rdf4j.rio.RDFParseException;
import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;
import org.eclipse.rdf4j.rio.helpers.StatementCollector;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.Reader;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

class EscapeCheckTest {

    private static final String HEAD = "@prefix ex: <http://ex/> .\n";

    private static Model parse(RDFFormat format, String text) throws IOException {
        Model model = new LinkedHashModel();
        RDFParser parser = SafeRdfParsing.checked(format).setRDFHandler(new StatementCollector(model));
        parser.parse(new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)), "http://base/");
        return model;
    }

    private static long brokenLine(RDFFormat format, String text) {
        InvalidEscapeException e = catchThrowableOfType(InvalidEscapeException.class, () -> parse(format, text));
        assertThat(e).as(text).isNotNull();
        return e.getLineNumber();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "ex:s ex:p \"\\u12\" .", "ex:s ex:p \"\\u12G4\" .", "ex:s ex:p \"\\U00110000\" .", "ex:s ex:p \"\\UFFFFFFFF\" .",
            "ex:s ex:p \"\\uD800\" .", "ex:s ex:p <http://ex/\\uDFFF> .", "ex:s ex:p \"\\uD83Dx\" .", "ex:s ex:p \"\\uD83D\\n\" .",
            "ex:s ex:p \"\\uD83D\\u0041\" .", "ex:s ex:p \"\\uDE00\\uD83D\" .",
            "ex:s ex:p \"\\uD83D\\U0000DE00\" .", "ex:s ex:p \"\\U0000D83D\\uDE00\" .",
            "ex:s ex:p \"\\uDBFF\" .", "ex:s ex:p \"\\U0000004\" .", "ex:s ex:p \"\\z\" .", "ex:s ex:p '\\a' .", "ex:s ex:p \"\"\"a\"\\z\"\"\" .",
            "ex:s ex:p '''it's \\q''' .", "ex:s ex:p <http://ex/\\n> .", "ex:s ex:p <http://ex/\\u00zz> .",
            "ex:s ex:p <\\z> .", "ex:s ex:a\\u0062 1 .", "ex:s ex:p \"\", \"\\z\" .", "ex:s ex:p '' , '\\z' .",
            "ex:s ex:p <http://ex/a#b>, \"\\z\" .", "ex:s ex:a\\#b \"\\z\" ."})
    void aBrokenEscapeIsRefusedWithItsLine(String statement) {
        assertThat(brokenLine(RDFFormat.TURTLE, HEAD + "ex:ok ex:p 1 .\n" + statement)).isEqualTo(3);
        assertThat(brokenLine(RDFFormat.TRIG, HEAD + "ex:g {\n" + statement + "\n}")).isEqualTo(3);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "ex:s ex:p \"\\t\\b\\n\\r\\f\\\"\\'\\\\\\u0041\\U0001F600\" .", "ex:s ex:p \"\\uD7FF\\uE000\\U0010FFFF\" .", "ex:s ex:p \"\\uD83D\\uDE00\\uD83D\\uDE01\" .",
            "ex:s ex:p '\\\\' .", "ex:s ex:p \"\\\\z\" .",
            "ex:s ex:p <http://ex/\\u0041\\U00000042> .", "ex:a\\-b ex:p\\.q ex:c\\#d , ex:it\\'s , ex:x\\~y .",
            "ex:s ex:p 1 . # comment with \\z and \\u12 and \"", "ex:s ex:p \"# not a comment\" . # C:\\temp",
            "ex:s ex:p \"\"\"say \"hi\" and \"\"two\"\" \\u0041\"\"\" . # \\z", "ex:s ex:p \"\" . # \\z",
            "ex:s ex:p '''it's''' . # \\z", "<http://ex/a#b> ex:p 'x'@en-GB, \"1\"^^<http://ex/t#u> . # \\z"})
    void validEscapesAndCommentsAreReadAsBefore(String statement) throws IOException {
        Model plain = Rio.parse(new StringReader(HEAD + statement), "http://base/", RDFFormat.TURTLE);
        assertThat(parse(RDFFormat.TURTLE, HEAD + statement)).isNotEmpty().isEqualTo(plain);
        assertThat(parse(RDFFormat.TURTLE, '\uFEFF' + HEAD + statement)).isEqualTo(plain);
    }

    @Test
    void aCharacterWrittenAsTwoHalvesIsReadAsOneCharacter() throws IOException {
        assertThat(parse(RDFFormat.TURTLE, HEAD + "ex:s ex:p \"\\uD83D\\uDE00\" ."))
                .isEqualTo(parse(RDFFormat.TURTLE, HEAD + "ex:s ex:p \"\\U0001F600\" ."));
    }

    @Test
    void linesAreCountedForEveryLineEndingAndInsideLongStrings() {
        assertThat(brokenLine(RDFFormat.TURTLE, "@prefix ex: <http://ex/> .\r\n# c \\z\r\nex:s ex:p \"\\z\" .\r\n")).isEqualTo(3);
        assertThat(brokenLine(RDFFormat.TURTLE, "@prefix ex: <http://ex/> .\r# c\rex:s ex:p \"\\z\" .\r")).isEqualTo(3);
        assertThat(brokenLine(RDFFormat.TURTLE, HEAD + "ex:s ex:p \"\"\"one\ntwo\n\\z\"\"\" .")).isEqualTo(4);
        assertThat(brokenLine(RDFFormat.TURTLE, HEAD + "ex:s ex:p \"\"\"one\\\ntwo\"\"\" .")).isEqualTo(2);
        assertThat(brokenLine(RDFFormat.NTRIPLES, "<http://a> <http://b> \"x\" .\n<http://a> <http://b> \"\\z\" .\n")).isEqualTo(2);
        assertThat(brokenLine(RDFFormat.NQUADS, "<http://a> <http://b> \"\\u1\" <http://g> .\n")).isEqualTo(1);
    }

    @Test
    void anEarlierSyntaxErrorIsStillReportedFirst() {
        RDFParseException e = catchThrowableOfType(RDFParseException.class,
                () -> parse(RDFFormat.TURTLE, HEAD + "ex:s ex:p ex:o ex:q ;;; [ .\nex:s ex:p \"\\z\" ."));
        assertThat(e).isNotNull().isNotInstanceOf(InvalidEscapeException.class);
    }

    @Test
    void anEscapeSplitBetweenReadsIsStillChecked() throws IOException {
        String text = "\"\\U0001F600\" <http://ex/\\u0041> \"\\u004\"";
        try (Reader reader = new EscapeCheckReader(new StringReader(text))) {
            InvalidEscapeException e = catchThrowableOfType(InvalidEscapeException.class, () -> {
                char[] one = new char[1];
                while (reader.read(one, 0, 1) > 0) {
                    assertThat(one[0]).isNotEqualTo((char) 0);
                }
            });
            assertThat(e.getLineNumber()).isEqualTo(1);
        }
    }

    @Test
    void theToleratingParserAndRdfXmlAreUntouched() throws IOException {
        Model kept = new LinkedHashModel();
        SafeRdfParsing.secure(Rio.createParser(RDFFormat.TURTLE)).setRDFHandler(new StatementCollector(kept))
                .parse(new StringReader(HEAD + "ex:s ex:p \"\\z\" ."), "http://base/");
        assertThat(kept).hasSize(1);
        assertThat(parse(RDFFormat.RDFXML, "<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" "
                + "xmlns:ex=\"http://ex/\"><rdf:Description rdf:about=\"http://ex/s\"><ex:p>C:\\z</ex:p>"
                + "</rdf:Description></rdf:RDF>")).hasSize(1);
    }

    @Test
    void aLongFileIsReadAsAStream() throws IOException {
        int rows = 400_000;
        byte[] row = "<http://ex/s> <http://ex/p> \"caf\\u00E9 \\\\ value\" .\n".getBytes(StandardCharsets.UTF_8);
        byte[] last = "<http://ex/s> <http://ex/p> \"\\z\" .\n".getBytes(StandardCharsets.UTF_8);
        long[] seen = new long[1];
        RDFHandler counter = new AbstractRDFHandler() {
            @Override
            public void handleStatement(org.eclipse.rdf4j.model.Statement statement) {
                seen[0]++;
            }
        };
        InputStream endless = new InputStream() {
            private long at;

            @Override
            public int read() {
                long line = at / row.length;
                int column = (int) (at++ % row.length);
                return line < rows ? row[column] : line == rows && column < last.length ? last[column] : -1;
            }
        };
        InvalidEscapeException e = catchThrowableOfType(InvalidEscapeException.class,
                () -> SafeRdfParsing.checked(RDFFormat.TURTLE).setRDFHandler(counter).parse(endless, "http://base/"));
        assertThat(e.getLineNumber()).isEqualTo(rows + 1L);
        assertThat(seen[0]).isEqualTo(rows);
    }

    @Test
    void theImportCheckNamesTheLineWithoutQuotingTheFile(@TempDir Path folder) throws IOException {
        Path file = Files.writeString(folder.resolve("a.ttl"), HEAD + "ex:s ex:p \"TOPSECRET \\z\" .\n");
        ImportCheck check = ImportProbe.inspect(file);
        assertThat(check.status()).isEqualTo(ImportCheck.Status.NOT_ONTOLOGY);
        assertThat(check.detail())
                .isEqualTo("The file has a broken character escape (a wrong code after a backslash) on line 2");
    }
}
