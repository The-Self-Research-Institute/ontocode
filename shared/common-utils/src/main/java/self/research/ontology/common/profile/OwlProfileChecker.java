package self.research.ontology.common.profile;

import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLEntity;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.SWRLRule;
import org.semanticweb.owlapi.model.parameters.Imports;
import org.semanticweb.owlapi.profiles.OWLProfileReport;
import org.semanticweb.owlapi.profiles.OWLProfileViolation;
import org.semanticweb.owlapi.profiles.Profiles;
import org.semanticweb.owlapi.vocab.OWLRDFVocabulary;
import self.research.ontology.common.rules.DisabledRules;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.stream.Stream;

public final class OwlProfileChecker {

    public static final String CONFORMS = "conforms";
    public static final String VIOLATES = "violates";
    public static final String INDETERMINATE = "indeterminate";

    private static final int MAX_TEXT = 400;

    private static final Map<String, Profiles> PROFILES = Map.of(
            "DL", Profiles.OWL2_DL,
            "EL", Profiles.OWL2_EL,
            "QL", Profiles.OWL2_QL,
            "RL", Profiles.OWL2_RL);

    private static final Map<String, String> NAMES = Map.of(
            "DL", "OWL 2 DL",
            "EL", "OWL 2 EL",
            "QL", "OWL 2 QL",
            "RL", "OWL 2 RL");

    private static final List<String> ORDER = List.of("DL", "EL", "QL", "RL");

    private OwlProfileChecker() {
    }

    public static List<String> knownProfiles() {
        return ORDER;
    }

    public static List<String> normalise(Collection<String> requested) {
        if (requested == null || requested.isEmpty()) {
            return ORDER;
        }
        Set<String> wanted = new LinkedHashSet<>();
        for (String raw : requested) {
            String key = raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT).replace("OWL2_", "").replace("OWL 2 ", "");
            if (!PROFILES.containsKey(key)) {
                throw new IllegalArgumentException("Unknown OWL 2 profile: " + raw);
            }
            wanted.add(key);
        }
        return ORDER.stream().filter(wanted::contains).toList();
    }

    public static Map<String, Object> check(OWLOntology ontology, Collection<String> requested, OwlProfileLimits limits,
                                            List<String> loadGaps, BooleanSupplier cancelled) {
        List<String> profiles = normalise(requested);
        List<String> reasons = new ArrayList<>(loadGaps == null ? List.of() : loadGaps);
        long axioms = ontology.getAxiomCount(Imports.INCLUDED);
        boolean tooLarge = limits.maxAxioms() > 0 && axioms > limits.maxAxioms();
        if (tooLarge) {
            reasons.add("This ontology has " + axioms + " axioms, above the limit of " + limits.maxAxioms()
                    + " for a profile check");
        }
        List<OWLProfileViolation> certain = tooLarge ? List.of() : OutsideOwl2Dl.in(ontology, reasons);
        if (axioms == 0 && ontology.getOntologyID().isAnonymous() && ontology.importsClosure().allMatch(OWLOntology::isEmpty)) {
            reasons.add("No ontology content was found. The project may be empty or its import may have failed");
        }
        boolean inputComplete = reasons.isEmpty();
        List<Map<String, Object>> results = new ArrayList<>();
        String stopReason = tooLarge ? reasons.get(reasons.size() - 1) : null;
        for (String key : profiles) {
            if (stopReason == null) {
                stopReason = stopBefore(limits, cancelled);
                if (stopReason != null) {
                    reasons.add(stopReason);
                }
            }
            results.add(stopReason != null
                    ? skipped(key, stopReason)
                    : checkOne(key, ontology, limits, !inputComplete, certain));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("success", true);
        out.put("complete", reasons.isEmpty());
        out.put("inputComplete", inputComplete);
        out.put("incompleteReasons", reasons);
        out.put("axiomCount", axioms);
        out.put("excludedRules", excludedRules(ontology));
        out.put("profiles", results);
        out.put("checkedAt", Instant.now().toString());
        return out;
    }

    private static long excludedRules(OWLOntology ontology) {
        return ontology.importsClosure()
                .flatMap(member -> member.axioms(AxiomType.SWRL_RULE))
                .filter(DisabledRules::isExcluded)
                .count();
    }

    public static Map<String, Object> refused(Collection<String> requested, String reason) {
        List<Map<String, Object>> results = new ArrayList<>();
        for (String key : normalise(requested)) {
            results.add(skipped(key, reason));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("success", true);
        out.put("complete", false);
        out.put("inputComplete", false);
        out.put("incompleteReasons", List.of(reason));
        out.put("refused", true);
        out.put("profiles", results);
        return out;
    }

    public static final long DEFAULT_MAX_TRIPLES = 5_000_000L;

    public static String sizeShortfall(long triples, long maxTriples) {
        if (maxTriples <= 0) {
            return null;
        }
        if (triples < 0) {
            return "The size of this ontology could not be determined, so it was not loaded for a profile check.";
        }
        if (triples > maxTriples) {
            return "This ontology has " + triples + " triples, above the limit of " + maxTriples
                    + " for a profile check, so it was not loaded.";
        }
        return null;
    }

    public static String memoryShortfall(OwlProfileLimits limits) {
        return lowOnMemory(limits) ? "Not enough free memory to load this ontology for a profile check. Try again later." : null;
    }

    private static boolean lowOnMemory(OwlProfileLimits limits) {
        Runtime rt = Runtime.getRuntime();
        double free = (rt.maxMemory() - (rt.totalMemory() - rt.freeMemory())) / (double) rt.maxMemory();
        return free < limits.minFreeHeapRatio();
    }

    private static String stopBefore(OwlProfileLimits limits, BooleanSupplier cancelled) {
        if (cancelled != null && cancelled.getAsBoolean()) {
            return "The check was stopped before it finished";
        }
        return lowOnMemory(limits) ? "Not enough free memory to check the remaining profiles" : null;
    }

    private static Map<String, Object> skipped(String key, String reason) {
        Map<String, Object> m = base(key);
        m.put("state", INDETERMINATE);
        m.put("reason", reason);
        m.put("violationCount", 0);
        m.put("shown", 0);
        m.put("truncated", false);
        m.put("violations", List.of());
        m.put("millis", 0L);
        return m;
    }

    private static Map<String, Object> checkOne(String key, OWLOntology ontology, OwlProfileLimits limits, boolean incomplete,
                                                List<OWLProfileViolation> certain) {
        long started = System.currentTimeMillis();
        OWLProfileReport report = PROFILES.get(key).checkOntology(ontology);
        int total = 0;
        int cap = Math.max(limits.maxViolations(), 0);
        PriorityQueue<Map.Entry<String, OWLProfileViolation>> kept =
                new PriorityQueue<>(Map.Entry.<String, OWLProfileViolation>comparingByKey().reversed());
        Iterable<OWLProfileViolation> found = () -> Stream.of(certain.stream(), report.getViolations().stream(),
                UseOfUnsupportedBuiltInProperty.in(key, ontology)).flatMap(violations -> violations).iterator();
        for (OWLProfileViolation v : found) {
            OWLAxiom violated = axiomOf(v);
            if (violated != null && DisabledRules.isExcluded(violated) || ProfileExceptions.applies(key, v)) {
                continue;
            }
            total++;
            String text = (v instanceof OutsideOwl2Dl ? " " : "") + v;
            if (kept.size() < cap) {
                kept.add(Map.entry(text, v));
            } else if (cap > 0 && text.compareTo(kept.peek().getKey()) < 0) {
                kept.poll();
                kept.add(Map.entry(text, v));
            }
        }
        List<Map<String, Object>> shown = new ArrayList<>();
        kept.stream().sorted(Map.Entry.comparingByKey()).forEach(entry -> shown.add(describe(entry.getValue())));
        Map<String, Object> m = base(key);
        boolean inProfile = total == 0;
        boolean undecided = incomplete && certain.isEmpty();
        m.put("state", undecided ? INDETERMINATE : inProfile ? CONFORMS : VIOLATES);
        if (incomplete && !undecided) {
            m.put("reason", "The ontology was not read completely, but it cannot fit " + NAMES.get(key)
                    + " whatever the missing part contains. There may be more problems than the ones listed.");
        }
        if (undecided) {
            m.put("reason", "The ontology was not read completely, so this result is not final."
                    + (total == 0 ? "" : " The problems found in the part that was read are listed (" + total + ")."));
        }
        m.put("violationCount", total);
        m.put("shown", shown.size());
        m.put("truncated", total > shown.size());
        m.put("violations", shown);
        m.put("millis", System.currentTimeMillis() - started);
        return m;
    }

    private static Map<String, Object> base(String key) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("profile", key);
        m.put("name", NAMES.get(key));
        return m;
    }

    private static Map<String, Object> describe(OWLProfileViolation v) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("kind", v.getClass().getSimpleName());
        OWLAxiom axiom = axiomOf(v);
        String[] parts = splitMessage(shortMessage(v, axiom));
        m.put("message", clip(parts[0]));
        m.put("detail", clip(parts[1]));
        m.put("source", parts[2]);
        m.put("axiomType", axiom == null ? null : axiom.getAxiomType().getName());
        m.put("label", axiom instanceof SWRLRule ? labelOf(axiom) : null);
        m.put("axiom", axiom == null ? null : clip(axiom.toString()));
        String entity = null;
        if (axiom != null && !(axiom instanceof SWRLRule)) {
            entity = axiom.signature().filter(e -> !e.isBuiltIn()).map(OwlProfileChecker::iriOf).findFirst().orElse(null);
        }
        m.put("entityIri", entity);
        return m;
    }

    private static OWLAxiom axiomOf(OWLProfileViolation violation) {
        try {
            return violation.getAxiom();
        } catch (IllegalStateException ontologyLevel) {
            return null;
        }
    }

    private static String shortMessage(OWLProfileViolation violation, OWLAxiom axiom) {
        String text = violation.toString();
        if (axiom != null) {
            text = text.replace(axiom.toString(), "");
        }
        return text.replaceAll("\\s*\\[\\s*\\]", "").trim();
    }

    private static final java.util.regex.Pattern SOURCE_TAIL =
            java.util.regex.Pattern.compile("\\s*\\[\\s*in\\s+OntologyID\\((?:OntologyIRI\\(<([^>]*)>\\))?.*\\)\\s*\\]\\s*$");

    private static final java.util.regex.Pattern EXPRESSION_START = java.util.regex.Pattern.compile("\\s[A-Z][A-Za-z]*\\(");

    private static String[] splitMessage(String text) {
        String source = null;
        java.util.regex.Matcher tail = SOURCE_TAIL.matcher(text);
        if (tail.find()) {
            source = tail.group(1);
            text = text.substring(0, tail.start()).trim();
        }
        int colon = text.indexOf(": ");
        if (colon > 0) {
            return new String[] {text.substring(0, colon), text.substring(colon + 2), source};
        }
        java.util.regex.Matcher term = EXPRESSION_START.matcher(text);
        if (term.find()) {
            return new String[] {text.substring(0, term.start()).trim(), text.substring(term.start()).trim(), source};
        }
        return new String[] {text, null, source};
    }

    private static String labelOf(OWLAxiom axiom) {
        return axiom.annotations()
                .filter(a -> a.getProperty().getIRI().equals(OWLRDFVocabulary.RDFS_LABEL.getIRI()))
                .map(a -> a.getValue().asLiteral().map(OWLLiteral::getLiteral).orElse(null))
                .filter(java.util.Objects::nonNull)
                .findFirst().orElse(null);
    }

    private static String iriOf(OWLEntity entity) {
        return entity.getIRI().toString();
    }

    private static String clip(String text) {
        if (text == null) {
            return null;
        }
        return text.length() <= MAX_TEXT ? text : text.substring(0, MAX_TEXT) + "...";
    }
}
