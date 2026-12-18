package self.research.ontology.owlEditor.dto;

import java.util.List;


public record Sci2CodeSubmissionList(boolean liveStatus, List<Item> submissions) {

   
    public record Item(
            String workPackageId,
            String title,
            String status,
            String workPackageUrl,
            String createdAt,
            String featureArea,
            Boolean attachmentUploaded,
            boolean available) {
    }
}