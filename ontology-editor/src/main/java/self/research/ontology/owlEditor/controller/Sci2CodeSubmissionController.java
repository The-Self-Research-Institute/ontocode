package self.research.ontology.owlEditor.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionList;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionRequest;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionResponse;
import self.research.ontology.owlEditor.service.Sci2CodeSubmissionService;


@RestController
@RequestMapping("/api/v1/sci2code")
public class Sci2CodeSubmissionController {

    private final Sci2CodeSubmissionService submissionService;

    public Sci2CodeSubmissionController(Sci2CodeSubmissionService submissionService) {
        this.submissionService = submissionService;
    }

    @PostMapping(value = "/submissions", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Sci2CodeSubmissionResponse> submit(
            @ModelAttribute Sci2CodeSubmissionRequest request,
            @RequestPart(value = "evidencePdf", required = false) MultipartFile evidencePdf) {
        Sci2CodeSubmissionResponse response = submissionService.submit(request, evidencePdf);
        return ResponseEntity.status(statusFor(response.outcome())).body(response);
    }

       
    @GetMapping("/submissions")
    public ResponseEntity<?> listSubmissions(
            @RequestParam(value = "zoteroUserId", required = false) String zoteroUserId) {
        if (!Sci2CodeSubmissionService.isValidZoteroUserId(zoteroUserId)) {
            return ResponseEntity.badRequest().body(Map.of("message", "A numeric Zotero user ID is required."));
        }
               Sci2CodeSubmissionList list = submissionService.listSubmissions(zoteroUserId);
        return ResponseEntity.status(listStatusFor(list.outcome())).body(list);
    }

    static HttpStatus listStatusFor(Sci2CodeSubmissionList.Outcome outcome) {
        return switch (outcome) {
            case LOADED -> HttpStatus.OK;
            case NOT_CONFIGURED -> HttpStatus.SERVICE_UNAVAILABLE;
            case FAILED -> HttpStatus.BAD_GATEWAY;
        };
    }
 

    static HttpStatus statusFor(Sci2CodeSubmissionResponse.Outcome outcome) {
        return switch (outcome) {
            case CREATED -> HttpStatus.CREATED;
            case REJECTED -> HttpStatus.BAD_REQUEST;
            case NOT_CONFIGURED -> HttpStatus.SERVICE_UNAVAILABLE;
            case FAILED -> HttpStatus.BAD_GATEWAY;
        };
    }
}