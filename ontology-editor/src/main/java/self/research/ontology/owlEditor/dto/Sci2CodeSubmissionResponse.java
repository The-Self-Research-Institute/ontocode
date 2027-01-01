package self.research.ontology.owlEditor.dto;

import java.util.Map;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;


@JsonInclude(JsonInclude.Include.NON_NULL)
public record Sci2CodeSubmissionResponse(
        @JsonIgnore Outcome outcome,
        boolean success,
        String message,
        String workPackageId,
        String workPackageUrl,
        Boolean attachmentUploaded,
        Map<String, String> fieldErrors) {

    public enum Outcome {
        
        CREATED,
     
        REJECTED,
        
        NOT_CONFIGURED,
       
        FAILED
    }

    public static Sci2CodeSubmissionResponse created(String workPackageId, String workPackageUrl, Boolean attachmentUploaded) {
        String message = Boolean.FALSE.equals(attachmentUploaded)
                ? "Work package created, but the evidence PDF could not be attached."
                : "Work package created.";
        return new Sci2CodeSubmissionResponse(Outcome.CREATED, true, message, workPackageId, workPackageUrl,
                attachmentUploaded, null);
    }

    public static Sci2CodeSubmissionResponse rejected(Map<String, String> fieldErrors) {
        return new Sci2CodeSubmissionResponse(Outcome.REJECTED, false,
                "Fix the highlighted fields, then submit again.", null, null, null, Map.copyOf(fieldErrors));
    }

    public static Sci2CodeSubmissionResponse notConfigured() {
        return new Sci2CodeSubmissionResponse(Outcome.NOT_CONFIGURED, false,
                "Research requirements aren't configured on this OntoCode server yet.", null, null, null, null);
    }

    public static Sci2CodeSubmissionResponse failed(String reason) {
        return new Sci2CodeSubmissionResponse(Outcome.FAILED, false,
                "OpenProject didn't create the work package: " + reason, null, null, null, null);
    }
}