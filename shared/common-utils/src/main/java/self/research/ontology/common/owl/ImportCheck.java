package self.research.ontology.common.owl;

public record ImportCheck(Status status, String detail, long tripleCount, boolean countCapped, String ontologyIri,
                          int importCount) {

    public enum Status {
        FOUND, NAME_ONLY, LOCAL_FILE, INVALID, NOT_ALLOWED, BLOCKED, UNREACHABLE, TOO_LARGE, NOT_ONTOLOGY, BUSY
    }

    static ImportCheck of(Status status) {
        return new ImportCheck(status, null, -1, false, null, 0);
    }

    static ImportCheck of(Status status, String detail) {
        return new ImportCheck(status, detail, -1, false, null, 0);
    }
}
