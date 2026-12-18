package self.research.ontology.owlEditor.service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import lombok.extern.slf4j.Slf4j;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionList;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionRequest;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionResponse;

import self.research.ontology.owlEditor.model.Sci2CodeSubmission;
import self.research.ontology.owlEditor.repository.Sci2CodeSubmissionRepository;


@Slf4j
@Service
public class Sci2CodeSubmissionService {

   
    static final List<String> FEATURE_AREAS = List.of("Quick Log", "Symptoms", "Apple Health");
    static final int MAX_PDF_MB = 20;
    static final long MAX_PDF_BYTES = MAX_PDF_MB * 1024L * 1024L;
    static final int MAX_TITLE_CHARS = 255;
    static final int MAX_TEXT_CHARS = 20_000;
    static final int MAX_ID_CHARS = 100;
    static final int MAX_LISTED_SUBMISSIONS = 50;

    private static final Pattern ZOTERO_USER_ID = Pattern.compile("^\\d{1,20}$");
    private static final Pattern DOI = Pattern.compile("^10\\.\\d{4,9}/\\S+$");
    private static final Pattern UNSAFE_FILE_NAME_CHARS = Pattern.compile("[^A-Za-z0-9._ -]");
    private static final byte[] PDF_SIGNATURE = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private static final String DEFAULT_PDF_NAME = "evidence.pdf";

    private final OpenProjectService openProjectService;

    private final Sci2CodeSubmissionRepository submissionRepository;

    @Value("${openproject.sci2code.project.id:}")
    String projectId;

    @Value("${openproject.sci2code.type:Task}")
    String workPackageType;

    @Value("${openproject.sci2code.parent.id:}")
    String parentWorkPackage;

    public Sci2CodeSubmissionService(OpenProjectService openProjectService,
                                     Sci2CodeSubmissionRepository submissionRepository) {
        this.openProjectService = openProjectService;
        this.submissionRepository = submissionRepository;
    }

    public Sci2CodeSubmissionResponse submit(Sci2CodeSubmissionRequest rawRequest, MultipartFile evidencePdf) {
        Sci2CodeSubmissionRequest request = rawRequest == null
                ? new Sci2CodeSubmissionRequest(null, null, null, null, null, null, null).normalized()
                : rawRequest.normalized();
        MultipartFile pdf = evidencePdf == null || evidencePdf.isEmpty() ? null : evidencePdf;

        Map<String, String> fieldErrors = validate(request);
        byte[] pdfBytes = null;
        if (pdf != null) {
            pdfBytes = readPdf(pdf, fieldErrors);
        }
        if (!fieldErrors.isEmpty()) {
            return Sci2CodeSubmissionResponse.rejected(fieldErrors);
        }

        if (!isConfigured()) {
            log.warn("Sci2Code submission refused: openproject.sci2code.project.id is not set or OpenProject is disabled");
            return Sci2CodeSubmissionResponse.notConfigured();
        }

        log.info("Creating Sci2Code research requirement for Zotero user {} in OpenProject project {}",
                request.zoteroUserId(), projectId);
        OpenProjectService.OpenProjectIssueResult created = openProjectService.createWorkPackage(
                projectId, request.requirementTitle(), buildDescription(request), workPackageType,parentWorkPackage);
        if (!created.isSuccess()) {
            return Sci2CodeSubmissionResponse.failed(created.getErrorMessage());
        }

        Boolean attached = pdfBytes == null
                ? null
                : openProjectService.uploadAttachment(created.getIssueKey(), safePdfName(pdf.getOriginalFilename()), pdfBytes);
        
                recordSubmission(request, created, attached);
        return Sci2CodeSubmissionResponse.created(created.getIssueKey(), created.getIssueUrl(), attached);
    }

   
    private void recordSubmission(Sci2CodeSubmissionRequest request, OpenProjectService.OpenProjectIssueResult created,
                                  Boolean attachmentUploaded) {
        try {
            submissionRepository.save(Sci2CodeSubmission.builder()
                    .zoteroUserId(request.zoteroUserId())
                    .zoteroUsername(request.zoteroUsername())
                    .workPackageId(created.getIssueKey())
                    .workPackageUrl(created.getIssueUrl())
                    .title(request.requirementTitle())
                    .featureArea(blankToNull(request.featureArea()))
                    .doi(blankToNull(request.doi()))
                    .attachmentUploaded(attachmentUploaded)
                    .build());
        } catch (RuntimeException e) {
            log.error("Work package {} was created, but its Sci2Code submission record could not be saved",
                    created.getIssueKey(), e);
        }
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }

       
    public Sci2CodeSubmissionList listSubmissions(String zoteroUserId) {
        if (!isValidZoteroUserId(zoteroUserId)) {
            throw new IllegalArgumentException("A numeric Zotero user ID is required.");
        }
        List<Sci2CodeSubmission> saved =
                submissionRepository.findByZoteroUserId(zoteroUserId.trim(), MAX_LISTED_SUBMISSIONS);
        Optional<Map<String, OpenProjectService.WorkPackageSummary>> live = fetchLiveDetails(saved);
        List<Sci2CodeSubmissionList.Item> items = saved.stream()
                .map(submission -> toListItem(submission, live))
                .toList();
        return new Sci2CodeSubmissionList(live.isPresent(), items);
    }

    public static boolean isValidZoteroUserId(String zoteroUserId) {
        return zoteroUserId != null && ZOTERO_USER_ID.matcher(zoteroUserId.trim()).matches();
    }


    private Optional<Map<String, OpenProjectService.WorkPackageSummary>> fetchLiveDetails(List<Sci2CodeSubmission> saved) {
        if (saved.isEmpty()) {
            return Optional.of(Map.of());
        }
        if (!openProjectService.isConnectionConfigured()) {
            return Optional.empty();
        }
        try {
            List<String> ids = saved.stream().map(Sci2CodeSubmission::getWorkPackageId).toList();
            return Optional.of(openProjectService.findWorkPackages(ids));
        } catch (RuntimeException e) {
            log.warn("Could not read Sci2Code work package statuses from OpenProject: {}", e.getMessage());
            return Optional.empty();
        }
    }

    private static Sci2CodeSubmissionList.Item toListItem(
            Sci2CodeSubmission submission, Optional<Map<String, OpenProjectService.WorkPackageSummary>> live) {
        OpenProjectService.WorkPackageSummary current =
                live.map(found -> found.get(submission.getWorkPackageId())).orElse(null);
        boolean available = live.isEmpty() || current != null;
        String title = current != null && !current.subject().isBlank() ? current.subject() : submission.getTitle();
        return new Sci2CodeSubmissionList.Item(
                submission.getWorkPackageId(),
                title,
                current != null ? current.status() : "",
                submission.getWorkPackageUrl(),
                submission.getCreatedAt() == null ? null : submission.getCreatedAt().toString(),
                submission.getFeatureArea(),
                submission.getAttachmentUploaded(),
                available);
    }


    boolean isConfigured() {
        return projectId != null && !projectId.isBlank() && openProjectService.isConnectionConfigured();
    }

   
    static Map<String, String> validate(Sci2CodeSubmissionRequest request) {
        Map<String, String> errors = new LinkedHashMap<>();
        if (!isValidZoteroUserId(request.zoteroUserId())) {
            errors.put("zoteroUserId", "A numeric Zotero user ID is required.");
        }
        if (request.zoteroUsername().isEmpty() || request.zoteroUsername().length() > MAX_ID_CHARS) {
            errors.put("zoteroUsername", "A Zotero username is required.");
        }
        requireText(errors, "requirementTitle", request.requirementTitle(), MAX_TITLE_CHARS, "Enter a requirement title.");
        requireText(errors, "requirementDescription", request.requirementDescription(), MAX_TEXT_CHARS, "Describe the requirement.");
        if (request.researchPaperTitle().length() > MAX_TITLE_CHARS * 4) {
            errors.put("researchPaperTitle", "This paper title is too long.");
        }
        if (!request.doi().isEmpty() && !DOI.matcher(request.doi()).matches()) {
            errors.put("doi", "Enter a DOI like 10.1234/abcd, or leave it empty.");
        }
        if (!request.featureArea().isEmpty() && !FEATURE_AREAS.contains(request.featureArea())) {
            errors.put("featureArea", "Choose a feature area from the list.");
        }
        return errors;
    }

    private static void requireText(Map<String, String> errors, String field, String value, int maxChars, String emptyMessage) {
        if (value.isEmpty()) {
            errors.put(field, emptyMessage);
        } else if (value.length() > maxChars) {
            errors.put(field, "Keep this under " + maxChars + " characters.");
        }
    }

    
    private static byte[] readPdf(MultipartFile pdf, Map<String, String> fieldErrors) {
        if (pdf.getSize() > MAX_PDF_BYTES) {
            fieldErrors.put("evidencePdf", "The PDF is larger than " + MAX_PDF_MB + " MB.");
            return null;
        }
        try {
            byte[] bytes = pdf.getBytes();
            if (!isPdf(bytes)) {
                fieldErrors.put("evidencePdf", "This file is not a PDF.");
                return null;
            }
            return bytes;
        } catch (IOException e) {
            log.warn("Could not read the Sci2Code evidence PDF: {}", e.getMessage());
            fieldErrors.put("evidencePdf", "The PDF couldn't be read. Choose it again.");
            return null;
        }
    }

    static boolean isPdf(byte[] bytes) {
        return bytes.length >= PDF_SIGNATURE.length
                && Arrays.equals(Arrays.copyOf(bytes, PDF_SIGNATURE.length), PDF_SIGNATURE);
    }

   
    static String safePdfName(String originalName) {
        if (originalName == null || originalName.isBlank()) {
            return DEFAULT_PDF_NAME;
        }
        String baseName = originalName.substring(Math.max(originalName.lastIndexOf('/'), originalName.lastIndexOf('\\')) + 1);
        String safe = UNSAFE_FILE_NAME_CHARS.matcher(baseName).replaceAll("_").strip();
        if (safe.isEmpty() || safe.startsWith(".")) {
            return DEFAULT_PDF_NAME;
        }
        return safe.toLowerCase().endsWith(".pdf") ? safe : safe + ".pdf";
    }

    
    static String buildDescription(Sci2CodeSubmissionRequest request) {
        return request.requirementDescription()
                + "\n\n---\n\n"
                + "### Research evidence\n\n"
                + line("Research paper title", request.researchPaperTitle())
                + line("DOI", doiLink(request.doi()))
                + line("SHW feature area", request.featureArea())
                + "\n### Submitted by\n\n"
                + line("Zotero user ID", request.zoteroUserId())
                + line("Zotero username", request.zoteroUsername())
                + line("Submitted from", "Sci2Code");
    }

    private static String line(String label, String value) {
        String shown = value == null || value.isBlank() ? "Not provided" : singleLine(value);
        return "- **" + label + ":** " + shown + "\n";
    }

    private static String doiLink(String doi) {
        return doi.isEmpty() ? "" : "[" + doi + "](https://doi.org/" + doi + ")";
    }

    private static String singleLine(String value) {
        return value.replaceAll("\\s+", " ").strip();
    }
}