package self.research.ontology.owlEditor.service;

public class TreeTooLargeException extends RuntimeException {

    public TreeTooLargeException() {
        super("This ontology is too large to open class by class");
    }
}
