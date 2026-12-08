package self.research.ontology.owlEditor.util;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.MalformedInputException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.regex.Pattern;

public final class TurtleIriSanitizer {
    private static final Pattern XML_START = Pattern.compile(
            "^(<\\?xml|<!doctype|<!--|<([\\w.-]+:)?rdf[\\s>]|<ontology[\\s>])", Pattern.CASE_INSENSITIVE);

    private static final Pattern EXPLICIT_TURTLE_XML_START = Pattern.compile(
            "^(<\\?xml|<!doctype|<!--|<[\\w.-]+:rdf[\\s>]|<(rdf|ontology)\\s)", Pattern.CASE_INSENSITIVE);

    private static final Pattern TURTLE_START = Pattern.compile(
            "^(@prefix\\s|@base\\s|prefix\\s|base\\s|<[^>\\s]+>\\s+<[^>\\s]+>\\s)", Pattern.CASE_INSENSITIVE);

    private static final Logger log = LoggerFactory.getLogger(TurtleIriSanitizer.class);

    private TurtleIriSanitizer() {
    }

    public static void sanitizeFile(Path filePath) throws IOException {
        sanitizeFile(filePath, null);
    }

    public static void sanitizeFile(Path filePath, RDFFormat format) throws IOException {
        long fileSize = Files.size(filePath);
        byte[] headerBuf;
        try (InputStream in = Files.newInputStream(filePath)) {
            headerBuf = in.readNBytes((int) Math.min(8192, fileSize));
        }
        String header = new String(headerBuf, StandardCharsets.ISO_8859_1);
        if (looksLikeXml(header, format)) {
            log.info("File is XML, skipping IRI sanitization");
            return;
        }
        if (!isRepairable(header, format)) {
            log.info("File is not N-Triples/Turtle (format: {}), skipping IRI sanitization", format);
            return;
        }
        log.info("Sanitizing IRIs in N-Triples/Turtle file: {} ({} MB)", filePath.getFileName(), fileSize / (1024 * 1024));

        Path tempFile = filePath.getParent().resolve("sanitized-" + filePath.getFileName());
        LineScanner scanner = new LineScanner();
        try (BufferedReader reader = Files.newBufferedReader(filePath, StandardCharsets.UTF_8);
             BufferedWriter writer = Files.newBufferedWriter(tempFile, StandardCharsets.UTF_8)) {
            String line;
            while ((line = reader.readLine()) != null) {
                writer.write(scanner.next(line));
                writer.newLine();
            }
        } catch (MalformedInputException e) {
            log.info("File contains non-UTF-8 bytes, skipping IRI sanitization");
            Files.deleteIfExists(tempFile);
            return;
        }

        if (scanner.fixedIris() > 0) {
            AtomicFiles.replaceOrDiscard(tempFile, filePath);
            log.info("Sanitized {} IRIs with encoding issues in: {}", scanner.fixedIris(), filePath.getFileName());
        } else {
            Files.deleteIfExists(tempFile);
            log.info("No IRI encoding issues found in: {}", filePath.getFileName());
        }
    }

    private static boolean isTurtleFamily(RDFFormat format) {
        return RDFFormat.TURTLE.equals(format) || RDFFormat.N3.equals(format) || RDFFormat.NTRIPLES.equals(format);
    }

    private static boolean isRepairable(String header, RDFFormat format) {
        if (isTurtleFamily(format)) {
            return true;
        }
        if (RDFFormat.RDFXML.equals(format)) {
            return TURTLE_START.matcher(skipLeadingComments(header)).find();
        }
        if (format != null) {
            return false;
        }
        String lowerHeader = header.toLowerCase(Locale.ROOT);
        return header.matches("(?s).*<https?://[^>]+>\\s+<[^>]+>\\s+.*")
                || lowerHeader.contains("@prefix") || lowerHeader.contains("@base");
    }

    private static String skipLeadingComments(String header) {
        String rest = stripBom(header).stripLeading();
        while (rest.startsWith("#")) {
            int eol = rest.indexOf('\n');
            if (eol < 0) {
                return "";
            }
            rest = rest.substring(eol + 1).stripLeading();
        }
        return rest;
    }

    private static String stripBom(String header) {
        return header.startsWith("ï»¿") ? header.substring(3) : header;
    }

    private static boolean looksLikeXml(String header, RDFFormat format) {
        Pattern marker = isTurtleFamily(format) ? EXPLICIT_TURTLE_XML_START : XML_START;
        return marker.matcher(stripBom(header).stripLeading()).find();
    }

    static final class LineScanner {
        private String openLongQuote;
        private int fixed;

        int fixedIris() {
            return fixed;
        }

        String next(String line) {
            StringBuilder out = null;
            int copied = 0;
            int n = line.length();
            int i = 0;
            while (i < n) {
                if (openLongQuote != null) {
                    int close = longQuoteClose(line, i, openLongQuote);
                    if (close < 0) {
                        break;
                    }
                    openLongQuote = null;
                    i = close + 3;
                    continue;
                }
                char c = line.charAt(i);
                if (c == '#') {
                    break;
                }
                if (c == '\\') {
                    i += 2;
                } else if (c == '"' || c == '\'') {
                    String triple = c == '"' ? "\"\"\"" : "'''";
                    if (line.startsWith(triple, i)) {
                        openLongQuote = triple;
                        i += 3;
                    } else {
                        i = shortStringEnd(line, i + 1, c);
                    }
                } else if (c == '<') {
                    int end = line.indexOf('>', i + 1);
                    if (end < 0) {
                        break;
                    }
                    String iri = line.substring(i + 1, end);
                    String encoded = encode(iri);
                    if (!encoded.equals(iri)) {
                        if (out == null) {
                            out = new StringBuilder(n + 32);
                        }
                        out.append(line, copied, i + 1).append(encoded);
                        copied = end;
                        fixed++;
                    }
                    i = end + 1;
                } else {
                    i++;
                }
            }
            return out == null ? line : out.append(line, copied, n).toString();
        }

        private static int shortStringEnd(String line, int from, char quote) {
            int i = from;
            while (i < line.length()) {
                char c = line.charAt(i);
                if (c == '\\') {
                    i += 2;
                } else if (c == quote) {
                    return i + 1;
                } else {
                    i++;
                }
            }
            return line.length();
        }

        private static int longQuoteClose(String line, int from, String close) {
            int i = from;
            while (i < line.length()) {
                char c = line.charAt(i);
                if (c == '\\') {
                    i += 2;
                } else if (line.startsWith(close, i)) {
                    return i;
                } else {
                    i++;
                }
            }
            return -1;
        }
    }

    static String encode(String iri) {
        StringBuilder sb = null;
        int i = 0;
        while (i < iri.length()) {
            char c = iri.charAt(i);
            int escape = c == '\\' ? unicodeEscapeLength(iri, i) : 0;
            String replacement = escape > 0 ? null : replacement(c);
            if (replacement != null && sb == null) {
                sb = new StringBuilder(iri.length() + 16).append(iri, 0, i);
            }
            if (sb != null) {
                if (escape > 0) {
                    sb.append(iri, i, i + escape);
                } else {
                    sb.append(replacement != null ? replacement : String.valueOf(c));
                }
            }
            i += Math.max(1, escape);
        }
        return sb == null ? iri : sb.toString();
    }

    private static String replacement(char c) {
        if (c < 0x20 || c == 0x7F) {
            return String.format("%%%02X", (int) c);
        }
        return switch (c) {
            case ' ' -> "%20";
            case '[' -> "%5B";
            case ']' -> "%5D";
            case '{' -> "%7B";
            case '}' -> "%7D";
            case '|' -> "%7C";
            case '\\' -> "%5C";
            case '^' -> "%5E";
            case '`' -> "%60";
            default -> null;
        };
    }

    private static int unicodeEscapeLength(String iri, int backslash) {
        if (backslash + 1 >= iri.length()) {
            return 0;
        }
        char kind = iri.charAt(backslash + 1);
        int digits = kind == 'u' ? 4 : kind == 'U' ? 8 : 0;
        if (digits == 0 || backslash + 2 + digits > iri.length()) {
            return 0;
        }
        for (int k = backslash + 2; k < backslash + 2 + digits; k++) {
            if (Character.digit(iri.charAt(k), 16) < 0) {
                return 0;
            }
        }
        return 2 + digits;
    }
}
