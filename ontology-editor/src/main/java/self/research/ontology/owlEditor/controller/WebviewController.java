package self.research.ontology.owlEditor.controller;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * Controller for serving the editor webview HTML and static assets.
 * Handles serving the React SPA for the ontology editor.
 */
@Controller
public class WebviewController {

    private static final Logger log = LoggerFactory.getLogger(WebviewController.class);

    /**
     * Serve webview static assets (CSS, JS files)
     * GET /assets/index-Dr73Jqxh.js
     * GET /assets/index-CSMnj1UI.css
     */
    @GetMapping("/assets/{filename}")
    public ResponseEntity<Resource> serveAsset(@PathVariable String filename) {
        if (!filename.matches("[A-Za-z0-9_-][A-Za-z0-9._-]*")) {
            return ResponseEntity.notFound().build();
        }
        try {
            // Try to load from the dist folder first (for local development)
            Path distPath = Paths.get("../ontology-vscode-extension/webview-src/dist/assets").normalize();
            File distFile = distPath.toFile();
            
            Resource resource = null;
            
            // Try filesystem first (development)
            if (distFile.exists()) {
                Path assetPath = distPath.resolve(filename);
                if (assetPath.normalize().startsWith(distPath) && Files.exists(assetPath)) {
                    resource = new FileSystemResource(assetPath);
                    log.debug("Serving asset from filesystem: {}", assetPath);
                }
            }
            
            // Fallback to classpath (production - if assets are packaged)
            if (resource == null || !resource.exists()) {
                resource = new ClassPathResource("static/assets/" + filename);
                log.debug("Serving asset from classpath: static/assets/{}", filename);
            }
            
            if (!resource.exists()) {
                log.warn("Asset not found: /assets/{}", filename);
                return ResponseEntity.notFound().build();
            }
            
            // Determine content type
            String contentType = determineContentType(filename);
            
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.parseMediaType(contentType));
            headers.setCacheControl("public, max-age=3600"); // Cache for 1 hour
            
            return new ResponseEntity<>(resource, headers, HttpStatus.OK);
            
        } catch (Exception e) {
            log.error("Error serving asset: {}", filename, e);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    /**
     * Serve the webview HTML for any /projects/** route
     * This is needed for the SPA to work - all non-API routes should serve index.html
     * GET /projects/data/files/test-merge-target.owl -> index.html
     */
    @GetMapping("/projects/**")
    public ResponseEntity<Resource> serveWebview() {
        try {
            // Try to load from the dist folder first (for local development)
            Path distPath = Paths.get("../ontology-vscode-extension/webview-src/dist/index.html").normalize();
            File distFile = distPath.toFile();
            
            Resource resource;
            if (distFile.exists()) {
                resource = new FileSystemResource(distFile);
                log.debug("Serving webview from filesystem: {}", distPath);
            } else {
                // Fallback to classpath (production)
                resource = new ClassPathResource("static/index.html");
                log.debug("Serving webview from classpath");
            }
            
            if (!resource.exists()) {
                log.error("Webview index.html not found!");
                return ResponseEntity.notFound().build();
            }
            
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.TEXT_HTML);
            headers.setCacheControl("no-cache, no-store, must-revalidate"); // Don't cache HTML
            
            return new ResponseEntity<>(resource, headers, HttpStatus.OK);
            
        } catch (Exception e) {
            log.error("Error serving webview", e);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    /**
     * Helper method to determine content type from file extension
     */
    private String determineContentType(String filename) {
        String lower = filename.toLowerCase();
        
        if (lower.endsWith(".js")) {
            return "application/javascript";
        } else if (lower.endsWith(".css")) {
            return "text/css";
        } else if (lower.endsWith(".json")) {
            return "application/json";
        } else if (lower.endsWith(".png")) {
            return "image/png";
        } else if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
            return "image/jpeg";
        } else if (lower.endsWith(".svg")) {
            return "image/svg+xml";
        } else if (lower.endsWith(".woff") || lower.endsWith(".woff2")) {
            return "font/woff2";
        } else if (lower.endsWith(".ttf")) {
            return "font/ttf";
        }
        
        return "application/octet-stream";
    }
}
