package self.research.ontology.owlEditor.service;

import org.semanticweb.elk.owlapi.ElkReasonerFactory;
import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.LenientHermitReasonerFactory;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

final class LocalFileCheck {

    private static final int STREAMED_HEALTH_ABOVE_BYTES = 5 * 1024 * 1024;
    private static final long MISTAKE_SEARCH_BYTES = 5_000_000L;
    private static final long THOROUGH_STACK_BYTES = 256L << 20;

    private final Consumer<Map<String, Object>> reports;

    LocalFileCheck(Consumer<Map<String, Object>> reports) {
        this.reports = reports;
    }

    record Request(Path file, Path original, Path older, Path before, int thoroughSeconds) {
    }

    void run(Request request) {
        AtomicReference<OWLOntology> loaded = new AtomicReference<>();
        Map<String, Object> quick = quick(request.file(), request.original(), false, loaded);
        boolean thorough = request.thoroughSeconds() > 0 && loaded.get() != null && !quick.containsKey("error");
        quick.put("deepComing", thorough);
        if (request.before() != null && loaded.get() != null) addKinds(request, loaded.get(), quick);
        reports.accept(quick);
        if (!thorough) loaded.set(null);
        if (request.older() != null) {
            reports.accept(quick(request.older(), request.original(), true, new AtomicReference<>()));
        }
        if (thorough) reports.accept(thorough(loaded.get(), request.thoroughSeconds()));
    }

    private static void addKinds(Request request, OWLOntology after, Map<String, Object> report) {
        try (ReadableOntology readable = ReadableOntology.of(request.before())) {
            OWLOntology before = readable.load(NearbyOntologies.around(request.original()));
            before.removeAxioms(before.axioms(AxiomType.SWRL_RULE));
            KindChanges.between(before, after, new ElkReasonerFactory()).ifPresent(changes -> report.put("kinds", changes));
        } catch (Throwable e) {
            System.err.println("Could not compare the kinds: " + describe(e));
        }
    }

    private Map<String, Object> quick(Path file, Path original, boolean brief, AtomicReference<OWLOntology> loaded) {
        Map<String, Object> report = new LinkedHashMap<>();
        report.put("file", file.toString());
        report.put("brief", brief);
        report.put("findings", List.of());
        NearbyOntologies nearby = NearbyOntologies.around(original);
        try (ReadableOntology readable = ReadableOntology.of(file)) {
            if (!readable.needsOntologyFirst()) health(ReadableOntology.triplesOf(readable, original), report);
            OWLOntology ontology = load(readable, nearby, report);
            if (readable.needsOntologyFirst()) health(readable.triples(ontology), report);
            reason(ontology, brief, report);
            if (!brief && !readable.converted() && Files.size(file) < MISTAKE_SEARCH_BYTES) addMistake(file, report);
            loaded.set(ontology);
        } catch (ReadableOntology.Unreadable e) {
            report.put("error", describe(e));
            if (e.line() > 0) report.put("errorLine", e.line());
            report.put("errorText", SyntaxMistake.firstLine(e.getMessage()));
        } catch (Throwable e) {
            report.put("error", describe(e));
            if (e instanceof Exception) addMistake(file, report);
        }
        report.put("solved", nearby.foundEverything());
        report.put("imports", nearby.used());
        report.put("missing", nearby.missing());
        return report;
    }

    private static void health(Path file, Map<String, Object> report) {
        long start = System.nanoTime();
        HealthFileLimits limits = HealthFileLimits.current();
        var result = DesktopSavedHealthGraph.inspectFile(new OntologyValidationService(null),
                new DesktopSavedHealthGraph.SavedFile(file, "local"), HealthScanOptions.all(),
                new HealthFileLimits(Math.min(limits.maxBytes(), STREAMED_HEALTH_ABOVE_BYTES), limits.maxStatements()),
                HealthFileLimits.maxNotes());
        report.put("findings", result.findings().stream().map(finding -> row(
                "code", finding.code(), "iri", finding.entityIri(),
                "label", finding.entityLabel(), "message", finding.message())).toList());
        report.put("health", result.checks().stream().filter(check -> !check.status().equals("COMPLETE"))
                .map(check -> Arrays.asList(check.code(), check.status(), check.reason())).toList());
        report.put("healthMs", millisSince(start));
    }

    private static OWLOntology load(ReadableOntology readable, NearbyOntologies nearby, Map<String, Object> report) throws Exception {
        long start = System.nanoTime();
        OWLOntology ontology = readable.load(nearby);
        report.putAll(new OntologyOutline(ontology, new ReasonSentences(ontology)).describe());
        report.put("loadMs", millisSince(start));
        return ontology;
    }

    private static void reason(OWLOntology ontology, boolean brief, Map<String, Object> report) {
        long start = System.nanoTime();
        ontology.removeAxioms(ontology.axioms(AxiomType.SWRL_RULE));
        var search = new ContradictionSearch(ontology, new ReasonSentences(ontology), new ElkReasonerFactory());
        search.run(!brief, result -> add(report, result));
        report.put("reasonMs", millisSince(start));
    }

    private static Map<String, Object> thorough(OWLOntology ontology, int seconds) {
        long start = System.nanoTime();
        AtomicReference<Map<String, Object>> outcome = new AtomicReference<>();
        Thread worker = new Thread(null, () -> thoroughOutcome(ontology, outcome), "thorough-check", THOROUGH_STACK_BYTES);
        worker.setDaemon(true);
        worker.start();
        try {
            worker.join(seconds * 1000L);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        Map<String, Object> report = Optional.ofNullable(outcome.get()).orElseGet(() -> row("deep", "stopped"));
        report.put("deepMs", millisSince(start));
        return report;
    }

    private static void thoroughOutcome(OWLOntology ontology, AtomicReference<Map<String, Object>> outcome) {
        try {
            new ContradictionSearch(ontology, new ReasonSentences(ontology), new LenientHermitReasonerFactory()).run(true, result -> {
                Map<String, Object> report = row("deep", result.complete() ? "done" : "stopped");
                add(report, result);
                outcome.set(report);
            });
        } catch (Throwable e) {
            outcome.compareAndSet(null, row("deep", "failed", "message", describe(e)));
        }
    }

    private static void add(Map<String, Object> report, ContradictionSearch.Result result) {
        report.put("consistent", result.consistent());
        report.put("impossible", result.impossible());
        report.put("why", result.why());
        report.put("follows", result.follows());
    }

    private static void addMistake(Path file, Map<String, Object> report) {
        SyntaxMistake.find(file).ifPresent(mistake -> {
            if (mistake.line() > 0) report.put("errorLine", mistake.line());
            report.put("errorText", mistake.text());
        });
    }

    private static String describe(Throwable e) {
        return e.getClass().getSimpleName() + ": " + SyntaxMistake.firstLine(String.valueOf(e.getMessage()));
    }

    private static long millisSince(long start) {
        return (System.nanoTime() - start) / 1_000_000;
    }

    static Map<String, Object> row(Object... pairs) {
        Map<String, Object> row = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) row.put((String) pairs[i], pairs[i + 1]);
        return row;
    }
}
