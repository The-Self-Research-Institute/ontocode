package self.research.ontology.auth.controller;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import self.research.ontology.auth.model.FileMetadata;
import self.research.ontology.auth.model.Project;
import self.research.ontology.auth.repository.FileMetadataRepository;
import self.research.ontology.auth.repository.OntologyFileNameRepository;
import self.research.ontology.auth.repository.ProjectRepository;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.auth.service.EmailService;
import self.research.ontology.auth.service.ProjectService;
import self.research.ontology.auth.service.SystemSettingsService;
import self.research.ontology.auth.service.WorkspaceService;
import self.research.ontology.auth.util.JwtUtil;
import self.research.ontology.common.db.BlobStore;

import java.net.InetSocketAddress;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static self.research.ontology.auth.controller.AuthTestSupport.signInAs;
import static self.research.ontology.auth.controller.AuthTestSupport.stubUser;

class ProjectDestructiveActionsOrderTest {

    private final List<HttpServer> fakeEditors = new ArrayList<>();
    private final List<String> editorCalls = new CopyOnWriteArrayList<>();
    private ProjectController controller;
    private ProjectService projects;
    private FileMetadataRepository files;
    private BlobStore blobs;

    @BeforeEach
    void setUp() throws Exception {
        for (int port : new int[] {8081, 8083}) {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
            server.createContext("/", exchange -> {
                editorCalls.add(exchange.getRequestMethod() + " " + exchange.getRequestURI());
                exchange.sendResponseHeaders(200, -1);
                exchange.close();
            });
            server.start();
            fakeEditors.add(server);
        }

        UserRepository users = mock(UserRepository.class);
        projects = mock(ProjectService.class);
        files = mock(FileMetadataRepository.class);
        blobs = mock(BlobStore.class);
        ProjectRepository projectRepository = mock(ProjectRepository.class);
        controller = new ProjectController(projects, users, files, mock(JwtUtil.class),
                mock(WorkspaceService.class), projectRepository,
                blobs, mock(EmailService.class), mock(SystemSettingsService.class),
                mock(OntologyFileNameRepository.class));

        Project victim = new Project();
        victim.setProjectId("victim-project");
        victim.addMember("u-owner", "owner", "owner@x.org", "OWNER");
        when(projects.getProject("victim-project")).thenReturn(Optional.of(victim));
        when(projectRepository.findAllByProjectId("victim-project")).thenReturn(List.of(victim));
        Project own = new Project();
        own.setProjectId("mallory-project");
        own.addMember("u-mallory", "mallory", "mallory@x.org", "OWNER");
        when(projects.getProject("mallory-project")).thenReturn(Optional.of(own));
        when(projectRepository.findAllByProjectId("mallory-project")).thenReturn(List.of(own));
        stubUser(users, "u-owner", "owner@x.org");
        stubUser(users, "u-mallory", "mallory@x.org");

        doThrow(new SecurityException("no permission")).when(projects)
                .removeFile(anyString(), org.mockito.ArgumentMatchers.eq("u-mallory"), anyString());
        doThrow(new SecurityException("no permission")).when(projects).deleteProject("victim-project", "u-mallory");
        doThrow(new SecurityException("no permission")).when(projects)
                .restoreFile("victim-project", "u-mallory", "victim-file");

        FileMetadata meta = new FileMetadata("victim-file", "v.owl", "victim-project", "ws");
        meta.setBlobId("victim-blob");
        when(files.findByFileId("victim-file")).thenReturn(Optional.of(meta));
    }

    @AfterEach
    void tearDown() {
        fakeEditors.forEach(server -> server.stop(0));
        SecurityContextHolder.clearContext();
    }

    @Test
    void aNonMemberDeletingAFileChangesNothingBeforeBeingRefused() {
        signInAs("mallory@x.org");

        ResponseEntity<?> response = controller.deleteFile("victim-project", "victim-file");

        assertEquals(403, response.getStatusCode().value());
        assertTrue(editorCalls.isEmpty());
        verify(files, never()).save(any(FileMetadata.class));
        verify(blobs, never()).delete(anyString());
    }

    @Test
    void aNonMemberDeletingAProjectChangesNothingBeforeBeingRefused() {
        signInAs("mallory@x.org");

        ResponseEntity<?> response = controller.deleteProject("victim-project");

        assertEquals(403, response.getStatusCode().value());
        assertTrue(editorCalls.isEmpty());
    }

    @Test
    void aNonMemberRestoringAFileChangesNothingBeforeBeingRefused() {
        signInAs("mallory@x.org");

        ResponseEntity<?> response = controller.restoreFile("victim-project", "victim-file");

        assertEquals(403, response.getStatusCode().value());
        verify(files, never()).save(any(FileMetadata.class));
    }

    @Test
    void aFileOfAnotherProjectIsNeverTouchedThroughAProjectTheCallerOwns() {
        signInAs("mallory@x.org");
        org.mockito.Mockito.doReturn(null).when(projects).removeFile("mallory-project", "u-mallory", "victim-file");

        ResponseEntity<?> response = controller.deleteFile("mallory-project", "victim-file");

        assertEquals(200, response.getStatusCode().value());
        verify(files, never()).save(any(FileMetadata.class));
        verify(files, never()).deleteById(anyString());
        verify(blobs, never()).delete(anyString());
    }

    @Test
    void theOwnerStillDeletesTheirOwnFile() {
        signInAs("owner@x.org");

        ResponseEntity<?> response = controller.deleteFile("victim-project", "victim-file");

        assertEquals(200, response.getStatusCode().value());
        verify(files).save(any(FileMetadata.class));
        verify(blobs).delete("victim-blob");
    }

    @Test
    void theOwnerStillDeletesTheirProjectAndItsGraphsAreCleanedAfterwards() {
        signInAs("owner@x.org");

        ResponseEntity<?> response = controller.deleteProject("victim-project");

        assertEquals(200, response.getStatusCode().value());
        verify(projects).deleteProject("victim-project", "u-owner");
        assertTrue(editorCalls.stream().anyMatch(call -> call.contains("victim-project")));
    }
}
