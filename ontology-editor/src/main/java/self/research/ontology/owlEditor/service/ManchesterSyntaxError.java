package self.research.ontology.owlEditor.service;

public class ManchesterSyntaxError extends IllegalArgumentException {

    private final String suggestion;

    ManchesterSyntaxError(String message, String suggestion, Throwable cause) {
        super(message, cause);
        this.suggestion = suggestion;
    }

    public String suggestion() {
        return suggestion;
    }
}
