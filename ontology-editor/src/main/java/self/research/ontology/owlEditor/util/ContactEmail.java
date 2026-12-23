package self.research.ontology.owlEditor.util;

public final class ContactEmail {

    private ContactEmail() {
    }

    public static boolean isValid(String address) {
        if (address == null) {
            return false;
        }
        int at = -1;
        for (int i = 0; i < address.length(); i++) {
            char c = address.charAt(i);
            if (isSpace(c)) {
                return false;
            }
            if (c == '@') {
                if (at >= 0) {
                    return false;
                }
                at = i;
            }
        }
        if (at < 1) {
            return false;
        }
        int domainStart = at + 1;
        int last = address.length() - 1;
        for (int i = domainStart + 1; i < last; i++) {
            if (address.charAt(i) == '.') {
                return true;
            }
        }
        return false;
    }

    private static boolean isSpace(char c) {
        return c == ' ' || c == '\t' || c == '\n' || c == '\u000B' || c == '\f' || c == '\r';
    }
}
