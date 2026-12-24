package self.research.ontology.owlEditor.dto;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;


@JsonInclude(JsonInclude.Include.NON_NULL)
public record Sci2CodeSubmissionList(
        @JsonIgnore Outcome outcome,
        boolean liveStatus,
        List<Item> submissions,
        String message) {

    public enum Outcome {
    
        LOADED,
    
        NOT_CONFIGURED,
     
        FAILED
    }

    public static Sci2CodeSubmissionList loaded(List<Item> submissions) {
        return new Sci2CodeSubmissionList(Outcome.LOADED, true, submissions, null);
    }

    public static Sci2CodeSubmissionList notConfigured() {
        return new Sci2CodeSubmissionList(Outcome.NOT_CONFIGURED, false, List.of(),
                "My Submissions isn't set up on this OntoCode server yet.");
    }

    public static Sci2CodeSubmissionList failed() {
        return new Sci2CodeSubmissionList(Outcome.FAILED, false, List.of(),
                "OpenProject didn't answer, so your submissions couldn't be loaded. Try again in a moment.");
    }

   
    public record Item(String workPackageId, String title, String status, String workPackageUrl, String createdAt) {
    }
}