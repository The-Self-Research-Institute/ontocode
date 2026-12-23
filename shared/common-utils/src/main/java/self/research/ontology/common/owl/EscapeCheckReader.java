package self.research.ontology.common.owl;

import java.io.IOException;
import java.io.Reader;

final class EscapeCheckReader extends Reader {

    private enum Place { TEXT, COMMENT, IRI, OPENING_QUOTE, STRING }

    private static final String STRING_ESCAPES = "tbnrf\"'\\";
    private static final String NAME_ESCAPES = "_~.-!$&'()*+,;=/?#@%";
    private static final char BYTE_ORDER_MARK = '\uFEFF';

    private final Reader source;
    private Place place = Place.TEXT;
    private boolean started;
    private boolean iriStarted;
    private char quote;
    private int quotes;
    private boolean longString;
    private boolean afterBackslash;
    private int digitsLeft;
    private boolean shortCode;
    private boolean secondHalfDue;
    private long code;
    private long line = 1;
    private long escapeLine;
    private boolean afterCarriageReturn;
    private InvalidEscapeException failure;

    EscapeCheckReader(Reader source) {
        this.source = source;
    }

    @Override
    public int read(char[] buffer, int offset, int length) throws IOException {
        if (failure != null) {
            throw failure;
        }
        if (length == 0) {
            return 0;
        }
        int count = source.read(buffer, offset, length);
        if (!started && count > 0) {
            started = true;
            if (buffer[offset] == BYTE_ORDER_MARK) {
                buffer[offset] = ' ';
            }
        }
        for (int i = 0; i < count; i++) {
            if (!accept(buffer[offset + i])) {
                failure = new InvalidEscapeException(escapeLine);
                if (i == 0) {
                    throw failure;
                }
                return i;
            }
        }
        return count;
    }

    @Override
    public void close() throws IOException {
        source.close();
    }

    private boolean accept(char c) {
        countLine(c);
        if (digitsLeft > 0) {
            return hexDigit(c);
        }
        if (secondHalfDue && c != (afterBackslash ? 'u' : '\\')) {
            return false;
        }
        if (afterBackslash) {
            afterBackslash = false;
            return escaped(c);
        }
        if (c == '\\' && place != Place.COMMENT) {
            settleQuotes();
            afterBackslash = true;
            escapeLine = line;
            return true;
        }
        advance(c);
        return true;
    }

    private void countLine(char c) {
        if (c == '\r' || c == '\n' && !afterCarriageReturn) {
            line++;
        }
        afterCarriageReturn = c == '\r';
    }

    private boolean hexDigit(char c) {
        int digit = c < 128 ? Character.digit(c, 16) : -1;
        if (digit < 0) {
            return false;
        }
        code = code * 16 + digit;
        digitsLeft--;
        if (digitsLeft > 0) {
            return true;
        }
        if (secondHalfDue) {
            secondHalfDue = false;
            return code >= Character.MIN_LOW_SURROGATE && code <= Character.MAX_LOW_SURROGATE;
        }
        if (shortCode && code >= Character.MIN_HIGH_SURROGATE && code <= Character.MAX_HIGH_SURROGATE) {
            secondHalfDue = true;
            return true;
        }
        return code < Character.MIN_SURROGATE
                || code > Character.MAX_SURROGATE && code <= Character.MAX_CODE_POINT;
    }

    private boolean escaped(char c) {
        if (place == Place.TEXT) {
            return NAME_ESCAPES.indexOf(c) >= 0;
        }
        if (c == 'u' || c == 'U') {
            iriStarted = true;
            code = 0;
            shortCode = c == 'u';
            digitsLeft = shortCode ? 4 : 8;
            return true;
        }
        return place == Place.STRING && STRING_ESCAPES.indexOf(c) >= 0;
    }

    private void settleQuotes() {
        if (place == Place.OPENING_QUOTE) {
            place = quotes == 1 ? Place.STRING : Place.TEXT;
            longString = false;
        }
        quotes = 0;
    }

    private void advance(char c) {
        if (place == Place.OPENING_QUOTE) {
            if (c == quote) {
                quotes++;
                if (quotes == 3) {
                    place = Place.STRING;
                    longString = true;
                    quotes = 0;
                }
                return;
            }
            settleQuotes();
        }
        switch (place) {
            case COMMENT -> {
                if (c == '\n' || c == '\r') {
                    place = Place.TEXT;
                }
            }
            case IRI -> {
                if (c == '>' || c == '<' && !iriStarted) {
                    place = Place.TEXT;
                }
                iriStarted = true;
            }
            case STRING -> {
                quotes = c == quote ? quotes + 1 : 0;
                if (quotes == (longString ? 3 : 1)) {
                    place = Place.TEXT;
                    quotes = 0;
                }
            }
            default -> startToken(c);
        }
    }

    private void startToken(char c) {
        if (c == '#') {
            place = Place.COMMENT;
        } else if (c == '<') {
            place = Place.IRI;
            iriStarted = false;
        } else if (c == '"' || c == '\'') {
            place = Place.OPENING_QUOTE;
            quote = c;
            quotes = 1;
        }
    }
}
