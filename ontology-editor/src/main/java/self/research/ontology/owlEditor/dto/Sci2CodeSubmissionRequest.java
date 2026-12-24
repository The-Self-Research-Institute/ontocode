package self.research.ontology.owlEditor.dto;

public record Sci2CodeSubmissionRequest(
        String zoteroUserId,
        String zoteroUsername,
        String requirementTitle,
        String requirementDescription,
        String researchPaperTitle,
        String doi,
        String featureArea) {

    
    public Sci2CodeSubmissionRequest normalized() {
        return new Sci2CodeSubmissionRequest(
                clean(zoteroUserId),
                clean(zoteroUsername),
                clean(requirementTitle),
                clean(requirementDescription),
                clean(researchPaperTitle),
                clean(doi),
                clean(featureArea));
    }

    private static String clean(String value) {
        return value == null ? "" : value.strip();
    }
}