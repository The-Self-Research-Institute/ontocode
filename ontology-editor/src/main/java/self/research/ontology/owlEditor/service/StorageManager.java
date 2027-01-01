package self.research.ontology.owlEditor.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import self.research.ontology.owlEditor.util.AtomicFiles;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;

@Service
public class StorageManager {

    private static final Logger log = LoggerFactory.getLogger(StorageManager.class);

    private final Path projectsRoot;
    private final CitationPositions citations;
    private final OntologyExporter exporter;
    private final CodeViewFileStore codeViewFiles;

    public StorageManager(@Value("${ontocode.data.dir:./data}") String rootDir,
                          SparqlDatasetService datasetService) throws IOException {
        this.projectsRoot = Path.of(rootDir).toAbsolutePath().normalize().resolve("projects");
        Files.createDirectories(this.projectsRoot);
        this.citations = new CitationPositions(this::projectDir);
        this.exporter = new OntologyExporter(datasetService, this::projectDir, citations);
        this.codeViewFiles = new CodeViewFileStore(this::projectDir, exporter);
    }

    public Path prepareProjectDir(String projectId) throws IOException {
        Path dir = projectDir(projectId);
        Files.createDirectories(dir);
        return dir;
    }

    public Path projectsRoot() {
        return projectsRoot;
    }

    public Path projectDir(String projectId) {
        return singleSegmentUnder(projectsRoot, projectId, "project id");
    }

    public Path resolveProjectFile(String projectId, String filename) {
        Path dir = projectDir(projectId);
        Path file = ProjectPaths.within(dir, filename);
        ProjectPaths.within(dir, filename.replace('\\', '/'));
        return file;
    }

    /** Scratch directory for in-progress chunked uploads, keyed by client-generated upload session id. */
    public Path chunkUploadDir(String uploadId) throws IOException {
        Path dir = singleSegmentUnder(projectsRoot.getParent().resolve("chunk-uploads"), uploadId, "upload id");
        Files.createDirectories(dir);
        return dir;
    }

    private static Path singleSegmentUnder(Path base, String name, String what) {
        if (name == null || name.isBlank() || name.equals(".") || name.equals("..")
                || name.indexOf('/') >= 0 || name.indexOf('\\') >= 0 || name.indexOf('\0') >= 0) {
            throw new IllegalArgumentException("Invalid " + what);
        }
        Path resolved = base.resolve(name).normalize();
        if (!resolved.startsWith(base) || resolved.equals(base)) {
            throw new IllegalArgumentException("Invalid " + what);
        }
        return resolved;
    }

    /** Root of all in-progress chunked uploads — used by the cleanup sweep to find abandoned sessions. */
    public Path chunkUploadsRoot() throws IOException {
        Path dir = projectsRoot.getParent().resolve("chunk-uploads");
        Files.createDirectories(dir);
        return dir;
    }

    public void writeRestoreSnapshot(String projectId, Path target) throws IOException  {
        exporter.writeRestoreSnapshot(projectId, target);
    }

    public void writeRestoreSnapshot(String projectId, String userId, Path target) throws IOException  {
        exporter.writeRestoreSnapshot(projectId, userId, target);
    }

    public record ContentScope(boolean draft, String userId) {
        public static ContentScope publicScope() {
            return new ContentScope(false, null);
        }
    }

    public Path resolveCodeViewFile(String projectId, String format, ContentScope scope) throws IOException {
        return scope.draft() ? ensureDraftCodeViewFile(projectId, scope.userId(), format)
                             : ensureCodeViewFile(projectId, format);
    }

    public Path ensureDraftCodeViewFile(String projectId, String userId, String format) throws IOException {
        return codeViewFiles.ensureDraftCodeViewFile(projectId, userId, format);
    }

    public long resolveGraphVersion(String projectId, ContentScope scope) {
        return scope.draft() ? getDraftGraphVersion(projectId, scope.userId()) : getPublicGraphVersion(projectId);
    }

    public CodeViewPage resolveCodeViewPage(String projectId, String format, long startLine, int lineCount,
                                            ContentScope scope) throws IOException {
        if (!scope.draft()) {
            return readCodeViewPage(projectId, format, startLine, lineCount);
        }
        Path file = ensureDraftCodeViewFile(projectId, scope.userId(), format);
        return readPageSequential(file, startLine, lineCount);
    }

    private static CodeViewPage readPageSequential(Path file, long startLine, int lineCount) throws IOException {
        StringBuilder page = new StringBuilder();
        long line = 0;
        int collected = 0;
        try (BufferedReader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
            String current;
            while ((current = reader.readLine()) != null) {
                if (line >= startLine && collected < lineCount) {
                    if (collected > 0) {
                        page.append('\n');
                    }
                    page.append(current);
                    collected++;
                }
                line++;
            }
        }
        return new CodeViewPage(page.toString(), startLine, collected, line, Files.size(file));
    }

    public Path exportOntology(String projectId, String format) throws IOException  {
        return exporter.exportOntology(projectId, format);
    }

    public Path exportOntologyForJob(String projectId, String format) throws IOException  {
        return exporter.exportOntologyForJob(projectId, format);
    }

    public Path refreshOriginal(String projectId) throws IOException {
        return exporter.refreshOriginal(projectId);
    }

    public Path exportDownload(String projectId, String format) throws IOException {
        Path cached = codeViewFiles.getCodeViewCachePath(projectId, format);
        if (!Files.isRegularFile(cached)) {
            return exportOntologyForJob(projectId, format);
        }
        Path target = exporter.exportPath(projectId, format);
        AtomicFiles.copy(cached, target);
        return target;
    }

    public static boolean supportsExportFormat(String format) {
        try {
            OntologyExporter.extensionFor(format);
            return true;
        } catch (IllegalArgumentException unsupported) {
            return false;
        }
    }

    public String extensionFor(String format) {
        return OntologyExporter.extensionFor(format);
    }

    public boolean requiresOwlApiFormat(String format) {
        return OntologyExporter.requiresOwlApiFormat(format);
    }

    public String convertRdfXmlToOwlApiFormat(String rdfXmlContent, String format) throws IOException {
        return exporter.convertRdfXmlToOwlApiFormat(rdfXmlContent, format);
    }

    public List<String> listProjectIds() {
        if (!Files.exists(projectsRoot)) {
            return List.of();
        }
        try (Stream<Path> paths = Files.list(projectsRoot)) {
            return paths.filter(Files::isDirectory)
                    .map(path -> path.getFileName().toString())
                    .sorted()
                    .toList();
        } catch (IOException e) {
            throw new UncheckedIOException("Failed to list projects", e);
        }
    }

    public Optional<Path> findCurrentOntology(String projectId) {
        Path dir = projectDir(projectId);
        List<String> candidates = List.of(
                "ontology.current.owl",
                "ontology.current.ttl",
                "ontology.current.nt",
                "ontology.current.jsonld"
        );
        for (String candidate : candidates) {
            Path file = dir.resolve(candidate);
            if (Files.exists(file)) {
                return Optional.of(file);
            }
        }
        Path original = dir.resolve("ontology.original.owl");
        return Files.exists(original) ? Optional.of(original) : Optional.empty();
    }

    // ── Desktop draft (unsaved working copy) ─────────────────────────────────
    // Mutations autosave into draft/ontology.draft.owl; an explicit Save promotes
    // the draft to ontology.current.owl. A draft left on disk after a crash or
    // unsaved exit is the recovery source for the next open.

    public Path draftDir(String projectId) {
        return projectDir(projectId).resolve("draft");
    }

    public Path draftOntologyPath(String projectId) {
        return draftDir(projectId).resolve("ontology.draft.owl");
    }

    public boolean hasDraft(String projectId) {
        return Files.exists(draftOntologyPath(projectId));
    }

    /**
     * Working state of the project: the unsaved draft when present, otherwise the
     * last saved ontology. Fuseki sync and OWLAPI warm should read this so views
     * always mirror what the user is editing.
     */
    public Optional<Path> findWorkingOntology(String projectId) {
        Path draft = draftOntologyPath(projectId);
        if (Files.exists(draft)) {
            return Optional.of(draft);
        }
        return findCurrentOntology(projectId);
    }

    /**
     * Explicit Save: atomically promote the draft to ontology.current.owl and
     * remove the draft folder. No-op (returns false) when no draft exists.
     */
    public boolean promoteDraft(String projectId) throws IOException {
        Path draft = draftOntologyPath(projectId);
        if (!Files.exists(draft)) {
            return false;
        }
        Path target = projectDir(projectId).resolve("ontology.current.owl");
        Files.createDirectories(target.getParent());
        AtomicFiles.replace(draft, target);
        deleteDraft(projectId);
        log.info("Draft promoted to saved ontology for project {}", projectId);
        return true;
    }

    /** Discard unsaved changes: delete the draft folder entirely. */
    public void deleteDraft(String projectId) throws IOException {
        Path dir = draftDir(projectId);
        if (!Files.exists(dir)) {
            return;
        }
        try (Stream<Path> paths = Files.walk(dir)) {
            paths.sorted(java.util.Comparator.reverseOrder()).forEach(p -> {
                try {
                    Files.deleteIfExists(p);
                } catch (IOException e) {
                    log.warn("Could not delete draft file {}: {}", p, e.getMessage());
                }
            });
        }
    }

    public record CodeViewPage(String content, long startLine, int lineCount, long totalLines, long totalBytes) {}

    public void storeCodeViewCache(String projectId, String content, String format) throws IOException  {
        codeViewFiles.storeCodeViewCache(projectId, content, format);
    }

    public void storeCodeViewCacheFile(String projectId, String format, Path source) throws IOException  {
        codeViewFiles.storeCodeViewCacheFile(projectId, format, source);
    }

    public Optional<String> getCodeViewCache(String projectId, String format) {
        return codeViewFiles.getCodeViewCache(projectId, format);
    }

    public void clearCodeViewCache(String projectId) {
        codeViewFiles.clearCodeViewCache(projectId);
    }

    public void setPublicGraphVersionStore(PublicGraphVersionStore publicGraphVersionStore) {
        codeViewFiles.setPublicGraphVersionStore(publicGraphVersionStore);
    }

    public long getPublicGraphVersion(String projectId) {
        return codeViewFiles.getPublicGraphVersion(projectId);
    }

    public void bumpDraftGraphVersion(String projectId, String userId) {
        codeViewFiles.bumpDraftGraphVersion(projectId, userId);
    }

    public long getDraftGraphVersion(String projectId, String userId) {
        return codeViewFiles.getDraftGraphVersion(projectId, userId);
    }

    public void clearCodeViewCacheFormat(String projectId, String format) {
        codeViewFiles.clearCodeViewCacheFormat(projectId, format);
    }

    public Path ensureCodeViewFile(String projectId, String format) throws IOException  {
        return codeViewFiles.ensureCodeViewFile(projectId, format);
    }

    public CodeViewPage readCodeViewPage(String projectId, String format, long startLine, int lineCount) throws IOException  {
        return codeViewFiles.readCodeViewPage(projectId, format, startLine, lineCount);
    }

    public void storeCitationEntityMapping(String projectId, String citationUri, String entityUri) throws IOException  {
        citations.storeCitationEntityMapping(projectId, citationUri, entityUri);
    }

    public Map<String, String> getCitationEntityMappings(String projectId) {
        return citations.getCitationEntityMappings(projectId);
    }

    public void clearCitationEntityMappings(String projectId) {
        citations.clearCitationEntityMappings(projectId);
    }

    public void extractCitationMappingsFromFile(Path filePath, String projectId) {
        citations.extractCitationMappingsFromFile(filePath, projectId);
    }

    public String repositionCitations(String content, Map<String, String> citationMappings, String format) {
        return citations.repositionCitations(content, citationMappings, format);
    }
}
