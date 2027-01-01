package self.research.ontology.owlEditor.service;

import java.nio.file.Path;

record CheckedCopy(Path original, Path file) {

    static CheckedCopy of(Path file) {
        return new CheckedCopy(file, file);
    }
}
