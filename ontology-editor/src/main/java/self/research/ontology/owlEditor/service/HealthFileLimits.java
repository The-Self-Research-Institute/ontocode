package self.research.ontology.owlEditor.service;

record HealthFileLimits(int maxBytes, int maxStatements) {

    static final String HEAP_PERCENT_ENV = "ONTOCODE_HEALTH_FILE_HEAP_PERCENT";
    static final int DEFAULT_HEAP_PERCENT = 25;
    static final int MIN_HEAP_PERCENT = 5;
    static final int MAX_HEAP_PERCENT = 50;
    private static final long NEED_PER_FILE_BYTE = 10;
    private static final long NEED_PER_STATEMENT = 600;
    private static final long MIN_BYTES = 4L * 1024 * 1024;
    private static final long MAX_BYTES = 128L * 1024 * 1024;
    private static final long NEED_PER_NOTE = 400;
    private static final long MIN_NOTES = 100_000;
    private static final long MAX_NOTES = 8_000_000;
    private static final long MIN_STATEMENTS = 50_000;
    private static final long MAX_STATEMENTS = 2_500_000;

    static HealthFileLimits forHeap(long heapBytes) {
        return forHeap(heapBytes, DEFAULT_HEAP_PERCENT);
    }

    static HealthFileLimits forHeap(long heapBytes, int heapPercent) {
        long heap = Math.max(0, heapBytes);
        long budget = heap / 100 * Math.min(MAX_HEAP_PERCENT, Math.max(MIN_HEAP_PERCENT, heapPercent));
        long statements = clamp(budget / NEED_PER_STATEMENT, MIN_STATEMENTS, MAX_STATEMENTS);
        long bytes = clamp(budget / NEED_PER_FILE_BYTE, MIN_BYTES, MAX_BYTES);
        return new HealthFileLimits((int) bytes, (int) statements);
    }

    static int parsePercent(String text) {
        if (text == null || text.isBlank()) {
            return DEFAULT_HEAP_PERCENT;
        }
        try {
            return Math.min(MAX_HEAP_PERCENT, Math.max(MIN_HEAP_PERCENT, Integer.parseInt(text.trim())));
        } catch (NumberFormatException e) {
            return DEFAULT_HEAP_PERCENT;
        }
    }

    static int maxNotes() {
        return maxNotes(Runtime.getRuntime().maxMemory(), parsePercent(System.getenv(HEAP_PERCENT_ENV)));
    }

    static int maxNotes(long heapBytes, int heapPercent) {
        long budget = Math.max(0, heapBytes) / 100 * Math.min(MAX_HEAP_PERCENT, Math.max(MIN_HEAP_PERCENT, heapPercent));
        return (int) clamp(budget / NEED_PER_NOTE, MIN_NOTES, MAX_NOTES);
    }

    static HealthFileLimits current() {
        return forHeap(Runtime.getRuntime().maxMemory(), parsePercent(System.getenv(HEAP_PERCENT_ENV)));
    }

    private static long clamp(long value, long low, long high) {
        return Math.min(high, Math.max(low, value));
    }
}
