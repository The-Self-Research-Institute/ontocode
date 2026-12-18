package self.research.ontology.owlEditor.model;

import java.time.Instant;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;


@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Sci2CodeSubmission {

    private String id;

    private String zoteroUserId;

    private String zoteroUsername;

    private String workPackageId;

    private String workPackageUrl;


    private String title;

    private String featureArea;

    private String doi;

 
    private Boolean attachmentUploaded;

    private Instant createdAt;
}