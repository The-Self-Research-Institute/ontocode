package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFHandlerException;
import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;
import org.eclipse.rdf4j.rio.helpers.StatementCollector;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import self.research.ontology.common.owl.OntologyImports;
import self.research.ontology.common.owl.SafeRdfParsing;
import self.research.ontology.owlEditor.util.OWLFormatConverter;
import self.research.ontology.owlEditor.util.OwlAxiomSparqlWriter;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;

final class ImportSourceResolver {

    private static final Logger log = LoggerFactory.getLogger(ImportSourceResolver.class);

    private final StorageManager storageManager;
    private final Function<Path, RDFFormat> detectFormat;

    ImportSourceResolver(StorageManager storageManager, Function<Path, RDFFormat> detectFormat) {
        this.storageManager = storageManager;
        this.detectFormat = detectFormat;
    }
    /**
     * Fetches and parses a single owl:imports target for the "add import" dialog — a user
     * adding one import mid-project, as opposed to the transitive resolution that runs after
     * a full ontology upload (see {@link #resolveOwlImports}). Read-only: callers decide how
     * and where (draft vs. public graph) to merge the returned triples.
     */
    ProjectImportService.ImportFetchResult fetchImportContent(String projectId, String importIri) {
        Path projectDir = storageManager.projectDir(projectId);
        Path tempFile = resolveImportToTemp(projectId, importIri, projectDir);
        if (tempFile == null) {
            return ProjectImportService.ImportFetchResult.declaredOnly(
                    "Could not reach or locate this IRI — the import was declared but its content was not fetched.");
        }

        try {
            try {
                OWLFormatConverter.sanitizeFileOnDisk(tempFile, false, detectFormat.apply(tempFile));
            } catch (Exception sanitizeEx) {
                log.warn("[Import {}] Sanitization of manual import {} failed: {}",
                        projectId, importIri, sanitizeEx.getMessage());
            }

            long sizeBytes = Files.size(tempFile);
            if (sizeBytes > Limit.MANUAL_IMPORT_MAX_MB.mb()) {
                log.info("[Import {}] Manual import {} is {} bytes, exceeds {} byte cap — leaving as declaration only",
                        projectId, importIri, sizeBytes, Limit.MANUAL_IMPORT_MAX_MB.mb());
                return ProjectImportService.ImportFetchResult.tooLarge(String.format(
                        "This import is %.1f MB — too large to merge automatically. It was declared, but use " +
                        "\"Import Ontology\" (file upload) to bring in its content.",
                        sizeBytes / (1024.0 * 1024.0)));
            }

            RDFFormat format = detectFormat.apply(tempFile);
            Model model = new LinkedHashModel();
            RDFParser parser = SafeRdfParsing.secure(Rio.createParser(format));
            parser.setRDFHandler(new StatementCollector(model));
            try (InputStream in = Files.newInputStream(tempFile)) {
                parser.parse(in, importIri);
            }
            for (org.eclipse.rdf4j.model.Resource header : new LinkedHashSet<>(model.filter(null,
                    org.eclipse.rdf4j.model.vocabulary.RDF.TYPE, org.eclipse.rdf4j.model.vocabulary.OWL.ONTOLOGY).subjects())) {
                model.remove(header, null, null);
            }

            if (model.size() > Limit.MANUAL_IMPORT_MAX_TRIPLES.value()) {
                log.info("[Import {}] Manual import {} has {} triples, exceeds {} triple cap — leaving as declaration only",
                        projectId, importIri, model.size(), Limit.MANUAL_IMPORT_MAX_TRIPLES.value());
                return ProjectImportService.ImportFetchResult.tooLarge(String.format(
                        "This import has %,d triples — too large to merge automatically. It was declared, but use " +
                        "\"Import Ontology\" (file upload) to bring in its content.",
                        model.size()));
            }

            StringBuilder body = new StringBuilder();
            for (var statement : model) {
                body.append(OwlAxiomSparqlWriter.toSparqlTerm(statement.getSubject())).append(" ")
                        .append(OwlAxiomSparqlWriter.toSparqlTerm(statement.getPredicate())).append(" ")
                        .append(OwlAxiomSparqlWriter.toSparqlTerm(statement.getObject())).append(" .\n");
            }
            log.info("[Import {}] Fetched manual import {}: {} triples", projectId, importIri, model.size());
            return ProjectImportService.ImportFetchResult.loaded(body.toString(), model.size(), model);
        } catch (Exception e) {
            log.warn("[Import {}] Failed to fetch/parse manual import {}: {}", projectId, importIri, e.getMessage());
            return ProjectImportService.ImportFetchResult.failed(e.getMessage() != null ? e.getMessage() : "Unknown error while fetching import");
        } finally {
            try {
                Files.deleteIfExists(tempFile);
            } catch (Exception ignored) {
            }
        }
    }

    Path resolveImportToTemp(String projectId, String importUri, Path baseDirectory) {
        if (importUri.startsWith("http://") || importUri.startsWith("https://")) {
            return downloadToTemp(importUri);
        }

        Path local = resolveLocalImportPath(projectId, importUri, baseDirectory);
        if (local == null) {
            log.warn("[Import {}] Declared import is not resolvable on server: {}", projectId, importUri);
            return null;
        }

        try {
            String fileName = local.getFileName() != null ? local.getFileName().toString() : "import.owl";
            String suffix = fileName.contains(".") ? fileName.substring(fileName.lastIndexOf('.')) : ".owl";
            Path tmp = Files.createTempFile("owl-import-local-", suffix);
            Files.copy(local, tmp, StandardCopyOption.REPLACE_EXISTING);
            log.info("[Import {}] Resolved local import {} -> {} ({} bytes)",
                    projectId, importUri, local, Files.size(local));
            return tmp;
        } catch (Exception e) {
            log.warn("[Import {}] Failed to copy local import {}: {}", projectId, importUri, e.getMessage());
            return null;
        }
    }

    private Path resolveLocalImportPath(String projectId, String importUri, Path baseDirectory) {
        Path projectDir = storageManager.projectDir(projectId).toAbsolutePath().normalize();
        Path base = baseDirectory != null ? baseDirectory.toAbsolutePath().normalize() : projectDir;

        try {
            if (importUri.startsWith("file://")) {
                Path filePath = Path.of(URI.create(importUri)).toAbsolutePath().normalize();
                if (Files.isRegularFile(filePath) && filePath.startsWith(projectDir)) {
                    return filePath;
                }
                log.warn("[Import {}] file:// import is outside project directory or missing: {}", projectId, importUri);
                return null;
            }

            Path catalogMatch = resolveFromCatalog(projectId, importUri, projectDir, base);
            if (catalogMatch != null) {
                return catalogMatch;
            }

            Path candidate = base.resolve(importUri).normalize();
            if (Files.isRegularFile(candidate) && candidate.startsWith(projectDir)) {
                return candidate;
            }

            String leaf = Path.of(importUri).getFileName() != null
                    ? Path.of(importUri).getFileName().toString()
                    : importUri;
            if (leaf == null || leaf.isBlank()) {
                return null;
            }
            try (java.util.stream.Stream<Path> stream = Files.walk(projectDir, 4)) {
                Path leafMatch = stream
                        .filter(Files::isRegularFile)
                        .filter(path -> path.getFileName() != null && leaf.equals(path.getFileName().toString()))
                        .findFirst()
                        .orElse(null);
                if (leafMatch != null) {
                    return leafMatch;
                }
            }

            return findOntologyDocumentByDeclaredIri(projectId, importUri, projectDir);
        } catch (Exception e) {
            log.warn("[Import {}] Could not resolve local import {}: {}", projectId, importUri, e.getMessage());
            return null;
        }
    }

    private Path resolveFromCatalog(String projectId, String importUri, Path projectDir, Path baseDirectory) {
        List<Path> catalogs = new ArrayList<>();
        catalogs.add(projectDir.resolve("catalog-v001.xml"));
        if (baseDirectory != null && !baseDirectory.equals(projectDir)) {
            catalogs.add(baseDirectory.resolve("catalog-v001.xml"));
        }
        catalogs.add(projectDir.resolve("ontology-library").resolve("catalog-v001.xml"));

        for (Path catalog : catalogs) {
            if (!Files.isRegularFile(catalog)) {
                continue;
            }
            try {
            javax.xml.parsers.DocumentBuilderFactory factory = javax.xml.parsers.DocumentBuilderFactory.newInstance();
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setNamespaceAware(true);
            org.w3c.dom.Document doc = factory.newDocumentBuilder().parse(catalog.toFile());
            Path catalogBase = catalog.getParent() != null ? catalog.getParent().toAbsolutePath().normalize() : projectDir;
            org.w3c.dom.NodeList uriNodes = doc.getElementsByTagNameNS("*", "uri");
            for (int i = 0; i < uriNodes.getLength(); i++) {
                org.w3c.dom.Element entry = (org.w3c.dom.Element) uriNodes.item(i);
                String name = entry.getAttribute("name");
                String uri = entry.getAttribute("uri");
                if (!importUri.equals(name) || uri == null || uri.isBlank()) {
                    continue;
                }

                Path resolved = uri.startsWith("file:")
                        ? Path.of(URI.create(uri)).toAbsolutePath().normalize()
                        : catalogBase.resolve(uri).normalize();
                if (Files.isRegularFile(resolved) && resolved.startsWith(projectDir)) {
                    log.info("[Import {}] Catalog resolved {} -> {}", projectId, importUri, resolved);
                    return resolved;
                }
                log.warn("[Import {}] Catalog entry for {} points outside project directory or is missing: {}",
                        projectId, importUri, uri);
            }
            } catch (Exception e) {
                log.warn("[Import {}] Failed to read catalog-v001.xml at {}: {}", projectId, catalog, e.getMessage());
            }
        }
        return null;
    }

    private Path findOntologyDocumentByDeclaredIri(String projectId, String importUri, Path projectDir) {
        try (java.util.stream.Stream<Path> stream = Files.walk(projectDir, 4)) {
            return stream
                    .filter(Files::isRegularFile)
                    .filter(this::looksLikeOntologyDocument)
                    .filter(path -> ontologyDocumentDeclaresIri(projectId, path, importUri))
                    .findFirst()
                    .orElse(null);
        } catch (Exception e) {
            log.warn("[Import {}] Failed while scanning project directory for import {}: {}",
                    projectId, importUri, e.getMessage());
            return null;
        }
    }

    private boolean looksLikeOntologyDocument(Path path) {
        String name = path.getFileName() != null ? path.getFileName().toString().toLowerCase(Locale.ROOT) : "";
        return name.endsWith(".owl")
                || name.endsWith(".rdf")
                || name.endsWith(".xml")
                || name.endsWith(".ttl")
                || name.endsWith(".nt")
                || name.endsWith(".jsonld");
    }

    private boolean ontologyDocumentDeclaresIri(String projectId, Path path, String importUri) {
        try {
            if (Files.size(path) > 100L * 1024 * 1024) {
                log.debug("[Import {}] Skipping ontology IRI scan for large candidate {}", projectId, path);
                return false;
            }

            RDFFormat format = detectFormat.apply(path);
            AtomicReference<String> ontologyIri = new AtomicReference<>();
            AtomicReference<String> versionIri = new AtomicReference<>();
            RDFParser parser = SafeRdfParsing.secure(Rio.createParser(format));
            parser.setRDFHandler(new AbstractRDFHandler() {
                @Override
                public void handleStatement(org.eclipse.rdf4j.model.Statement st) throws RDFHandlerException {
                    if (st.getPredicate().equals(org.eclipse.rdf4j.model.vocabulary.RDF.TYPE)
                            && st.getObject().equals(org.eclipse.rdf4j.model.vocabulary.OWL.ONTOLOGY)
                            && st.getSubject().isIRI()) {
                        ontologyIri.set(st.getSubject().stringValue());
                    } else if (st.getPredicate().equals(org.eclipse.rdf4j.model.vocabulary.OWL.VERSIONIRI)
                            && st.getObject().isIRI()) {
                        versionIri.set(st.getObject().stringValue());
                    }

                    if (importUri.equals(ontologyIri.get()) || importUri.equals(versionIri.get())) {
                        throw new RDFHandlerException("MATCH");
                    }
                }
            });

            try (InputStream in = Files.newInputStream(path)) {
                parser.parse(in, path.toUri().toString());
            } catch (RDFHandlerException match) {
                if ("MATCH".equals(match.getMessage())) {
                    log.info("[Import {}] Folder scan resolved {} -> {}", projectId, importUri, path);
                    return true;
                }
                throw match;
            }

            boolean matched = importUri.equals(ontologyIri.get()) || importUri.equals(versionIri.get());
            if (matched) {
                log.info("[Import {}] Folder scan resolved {} -> {}", projectId, importUri, path);
            }
            return matched;
        } catch (Exception e) {
            log.debug("[Import {}] Candidate {} did not resolve import {}: {}",
                    projectId, path, importUri, e.getMessage());
            return false;
        }
    }

    private Path downloadToTemp(String uri) {
        Optional<Path> cached = OntologyImports.download(uri);
        if (cached.isEmpty()) {
            log.warn("[Import] Download failed or not allowed for {}", uri);
            return null;
        }
        try {
            Path tmp = Files.createTempFile("owl-import-", suffixOf(uri));
            Files.copy(cached.get(), tmp, StandardCopyOption.REPLACE_EXISTING);
            log.info("[Import] Downloaded {} -> {} ({} bytes)", uri, tmp.getFileName(), Files.size(tmp));
            return tmp;
        } catch (IOException e) {
            log.warn("[Import] Could not copy the download of {}: {}", uri, e.getMessage());
            return null;
        }
    }

    private static String suffixOf(String uri) {
        try {
            String path = URI.create(uri).getPath();
            String leaf = path == null ? "" : path.substring(path.lastIndexOf('/') + 1);
            String suffix = leaf.contains(".") ? leaf.substring(leaf.lastIndexOf('.')) : "";
            boolean plain = suffix.length() > 1 && suffix.length() <= 9
                    && suffix.substring(1).chars().allMatch(c -> c < 128 && Character.isLetterOrDigit(c));
            return plain ? suffix : ".owl";
        } catch (IllegalArgumentException e) {
            return ".owl";
        }
    }
}
