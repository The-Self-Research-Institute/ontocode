package self.research.ontology.owlEditor.service;

import java.nio.file.Path;

final class ProjectPaths {

    private ProjectPaths() {
    }

    static Path within(Path dir, String relative) {
        if (relative == null || relative.isBlank() || relative.indexOf('\0') >= 0) {
            throw new IllegalArgumentException("Invalid file name");
        }
        Path base = dir.normalize();
        Path file = base.resolve(relative).normalize();
        if (!file.startsWith(base) || file.equals(base)) {
            throw new IllegalArgumentException("Invalid file name");
        }
        return file;
    }
}
