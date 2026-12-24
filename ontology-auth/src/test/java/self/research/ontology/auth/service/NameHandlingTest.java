package self.research.ontology.auth.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.auth.repository.FileMetadataRepository;
import self.research.ontology.auth.repository.InvitationRepository;
import self.research.ontology.auth.repository.ProjectDataPurgeRepository;
import self.research.ontology.auth.repository.ProjectRepository;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.auth.repository.WorkspaceRepository;
import self.research.ontology.common.db.BlobStore;

import java.time.Duration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.mockito.Mockito.mock;

class NameHandlingTest {

    private ProjectService projects;
    private WorkspaceService workspaces;

    @BeforeEach
    void setUp() {
        projects = new ProjectService(mock(ProjectRepository.class), mock(WorkspaceRepository.class),
                mock(UserRepository.class), mock(SystemSettingsService.class), mock(FileMetadataRepository.class),
                mock(ProjectDataPurgeRepository.class), mock(BlobStore.class));
        workspaces = new WorkspaceService(mock(WorkspaceRepository.class), mock(UserRepository.class),
                mock(ProjectRepository.class), mock(FileMetadataRepository.class), mock(PlanFeatureConfigService.class),
                mock(SystemSettingsService.class), mock(InvitationRepository.class), mock(ProjectService.class));
    }

    @ParameterizedTest
    @ValueSource(strings = {"a<b", "a>b", "a/b", "a\\b", "a:b", "a*b", "a?b", "a\"b", "a'b", "a|b", "\"", "ok|",
            "|ok", "a\nb|"})
    void projectNamesWithUnsafeCharactersAreRefusedOnCreate(String name) {
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> projects.createProject("w1", "u1", "user", "u@x.org", name, null));

        assertTrue(e.getMessage().startsWith("Project name"), e.getMessage());
    }

    @Test
    void aLongRunOfQuotesIsRefusedQuickly() {
        String name = "\"".repeat(255);

        assertTimeoutPreemptively(Duration.ofSeconds(2), () -> assertThrows(IllegalArgumentException.class,
                () -> projects.createProject("w1", "u1", "user", "u@x.org", name, null)));
    }

    @Test
    void anOverlongNameIsStillRefusedForLength() {
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> projects.createProject("w1", "u1", "user", "u@x.org", "a".repeat(256), null));

        assertEquals("Project name cannot exceed 255 characters", e.getMessage());
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "My Workspace|my-workspace",
            "  --My Workspace!! |my-workspace",
            "-a-|a",
            "A  B   C|a-b-c",
            "!!!|",
            "Team_1.0|team-1-0",
            "x|x"})
    void workspaceIdsKeepTheirShape(String name, String expected) {
        String id = ReflectionTestUtils.invokeMethod(workspaces, "generateWorkspaceId", name);

        assertEquals(expected == null ? "" : expected, id);
    }

    @Test
    void aLongRunOfDashesBuildsAWorkspaceIdQuickly() {
        String name = "-".repeat(255);

        String id = assertTimeoutPreemptively(Duration.ofSeconds(2),
                () -> ReflectionTestUtils.<String>invokeMethod(workspaces, "generateWorkspaceId", name));

        assertEquals("", id);
    }
}
