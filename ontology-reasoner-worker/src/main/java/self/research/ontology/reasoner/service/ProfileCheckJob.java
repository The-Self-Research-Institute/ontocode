package self.research.ontology.reasoner.service;

import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import self.research.ontology.common.profile.OwlLoadGaps;
import self.research.ontology.common.profile.OwlProfileChecker;
import self.research.ontology.common.profile.OwlProfileLimits;
import self.research.ontology.common.profile.TripleBudgetInputStream;
import self.research.ontology.reasoner.model.ReasoningJob;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class ProfileCheckJob {

    private final OntologySessionService sessions;

    public ProfileCheckJob(OntologySessionService sessions) {
        this.sessions = sessions;
    }

    public Map<String, Object> run(ReasoningJob job) {
        Map<String, Object> params = job.getParams() == null ? Map.of() : job.getParams();
        List<String> wanted = params.get("profiles") instanceof List<?> list
                ? list.stream().map(String::valueOf).toList() : null;
        List<String> profiles = OwlProfileChecker.normalise(wanted);
        String owner = job.getOwnerEmail() == null || job.getOwnerEmail().isBlank() ? null : job.getOwnerEmail();
        String projectId = job.getProjectId();
        OwlProfileLimits limits = limits();
        long maxTriples = Long.getLong("ontocode.profile.max-triples", OwlProfileChecker.DEFAULT_MAX_TRIPLES);
        String refusal = refusalBeforeLoading(projectId, owner, limits, maxTriples);
        if (refusal != null) {
            return decorate(new LinkedHashMap<>(OwlProfileChecker.refused(profiles, refusal)), projectId, owner, 0L);
        }
        long revisionBefore = owner == null ? sessions.currentRevision(projectId) : -1L;
        String draftBefore = owner == null ? null : sessions.currentDraftVersion(projectId, owner);
        long loadStarted = System.currentTimeMillis();
        OWLOntology ontology;
        try {
            ontology = sessions.loadForParse(projectId, owner, maxTriples);
        } catch (TripleBudgetInputStream.Exceeded exceeded) {
            return decorate(new LinkedHashMap<>(OwlProfileChecker.refused(profiles, "This ontology has more than "
                    + exceeded.limit() + " triples (counted while reading), above the limit for a profile check, so it was not loaded.")),
                    projectId, owner, 0L);
        }
        OWLOntologyManager manager = ontology.getOWLOntologyManager();
        try {
            long loadMs = System.currentTimeMillis() - loadStarted;
            long revisionLoaded = owner == null ? sessions.currentRevision(projectId) : -1L;
            String draftLoaded = owner == null ? null : sessions.currentDraftVersion(projectId, owner);
            boolean movedWhileLoading = (revisionBefore >= 0 && revisionLoaded >= 0 && revisionBefore != revisionLoaded)
                    || (draftBefore != null && draftLoaded != null && !draftBefore.equals(draftLoaded));
            boolean revisionVerified = revisionBefore >= 0 && revisionBefore == revisionLoaded;
            List<String> gaps = new ArrayList<>(OwlLoadGaps.of(ontology));
            if (movedWhileLoading) {
                gaps.add("The project was edited while it was being read, so the version that was checked is unclear. Run the check again.");
            }
            Thread caller = Thread.currentThread();
            Map<String, Object> report = decorate(new LinkedHashMap<>(OwlProfileChecker.check(
                    ontology, profiles, limits, gaps, caller::isInterrupted)), projectId, owner, loadMs);
            if (owner == null && revisionVerified) {
                report.put("ontologyRevision", revisionBefore);
                long now = sessions.currentRevision(projectId);
                if (now >= 0) {
                    report.put("revisionCurrent", now == revisionBefore);
                }
            }
            if (owner != null && draftBefore != null && draftBefore.equals(draftLoaded)) {
                report.put("draftVersion", draftBefore);
                String now = sessions.currentDraftVersion(projectId, owner);
                if (now != null) {
                    report.put("revisionCurrent", now.equals(draftBefore));
                }
            }
            return report;
        } finally {
            manager.clearOntologies();
        }
    }

    private String refusalBeforeLoading(String projectId, String owner, OwlProfileLimits limits, long maxTriples) {
        String memory = OwlProfileChecker.memoryShortfall(limits);
        if (memory != null) {
            return memory;
        }
        return maxTriples <= 0 || owner != null ? null : OwlProfileChecker.sizeShortfall(sessions.currentTripleCount(projectId), maxTriples);
    }

    static final String PRIVATE_OWNER = "privateOwner";

    private static Map<String, Object> decorate(Map<String, Object> report, String projectId, String owner, long loadMs) {
        report.put("projectId", projectId);
        report.put("scope", owner == null ? "saved" : "draft");
        report.put("loadMs", loadMs);
        if (owner != null) {
            report.put("privateOwner", owner);
        }
        return report;
    }

    static OwlProfileLimits limits() {
        OwlProfileLimits d = OwlProfileLimits.defaults();
        return new OwlProfileLimits(
                Integer.getInteger("ontocode.profile.max-violations", d.maxViolations()),
                Long.getLong("ontocode.profile.max-axioms", d.maxAxioms()),
                Double.parseDouble(System.getProperty("ontocode.profile.min-free-heap-ratio",
                        String.valueOf(d.minFreeHeapRatio()))));
    }
}
