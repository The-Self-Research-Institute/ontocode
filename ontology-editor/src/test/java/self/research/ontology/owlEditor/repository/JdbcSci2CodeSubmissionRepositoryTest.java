package self.research.ontology.owlEditor.repository;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import self.research.ontology.owlEditor.TestDatabase;
import self.research.ontology.owlEditor.model.Sci2CodeSubmission;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JdbcSci2CodeSubmissionRepositoryTest {

    private final JdbcTemplate jdbc = TestDatabase.jdbc();
    private final JdbcSci2CodeSubmissionRepository submissions = new JdbcSci2CodeSubmissionRepository(jdbc);

    @BeforeEach
    void clean() {
        jdbc.update("delete from sci2code_submission");
    }

    private static Sci2CodeSubmission submission(String zoteroUserId, String workPackageId, Instant createdAt) {
        return Sci2CodeSubmission.builder()
                .zoteroUserId(zoteroUserId)
                .zoteroUsername("kavi_bs")
                .workPackageId(workPackageId)
                .workPackageUrl("https://openproject.test/work_packages/" + workPackageId)
                .title("Requirement " + workPackageId)
                .createdAt(createdAt)
                .build();
    }

    @Test
    void saveFillsInIdAndTimeAndKeepsEveryField() {
        Sci2CodeSubmission saved = submissions.save(Sci2CodeSubmission.builder()
                .zoteroUserId("1234567")
                .zoteroUsername("kavi_bs")
                .workPackageId("6906")
                .workPackageUrl("https://openproject.test/work_packages/6906")
                .title("Quick Log recurrence")
                .featureArea("Quick Log")
                .doi("10.1111/cdev.13890")
                .attachmentUploaded(true)
                .build());

        assertNotNull(saved.getId());
        assertNotNull(saved.getCreatedAt());
        Sci2CodeSubmission loaded = submissions.findByZoteroUserId("1234567", 50).getFirst();
        assertEquals(saved.getId(), loaded.getId());
        assertEquals("kavi_bs", loaded.getZoteroUsername());
        assertEquals("6906", loaded.getWorkPackageId());
        assertEquals("https://openproject.test/work_packages/6906", loaded.getWorkPackageUrl());
        assertEquals("Quick Log recurrence", loaded.getTitle());
        assertEquals("Quick Log", loaded.getFeatureArea());
        assertEquals("10.1111/cdev.13890", loaded.getDoi());
        assertEquals(Boolean.TRUE, loaded.getAttachmentUploaded());
        assertEquals(saved.getCreatedAt().truncatedTo(ChronoUnit.MILLIS),
                loaded.getCreatedAt().truncatedTo(ChronoUnit.MILLIS));
    }

    @Test
    void attachmentUploadedStaysNullWhenNoPdfWasSent() {
        submissions.save(submission("1234567", "6906", Instant.now()));

        assertNull(submissions.findByZoteroUserId("1234567", 50).getFirst().getAttachmentUploaded());
    }

    @Test
    void findReturnsOnlyThatUsersRowsNewestFirstUpToTheLimit() {
        Instant now = Instant.now();
        submissions.save(submission("1234567", "1", now.minus(Duration.ofDays(3))));
        submissions.save(submission("1234567", "2", now.minus(Duration.ofDays(1))));
        submissions.save(submission("1234567", "3", now.minus(Duration.ofDays(2))));
        submissions.save(submission("7654321", "4", now));

        assertEquals(List.of("2", "3", "1"), workPackageIds(submissions.findByZoteroUserId("1234567", 50)));
        assertEquals(List.of("2", "3"), workPackageIds(submissions.findByZoteroUserId("1234567", 2)));
        assertTrue(submissions.findByZoteroUserId("999", 50).isEmpty());
    }

    @Test
    void aWorkPackageCanBeRecordedOnlyOnce() {
        submissions.save(submission("1234567", "6906", Instant.now()));

        assertThrows(DuplicateKeyException.class,
                () -> submissions.save(submission("1234567", "6906", Instant.now())));
    }

    @Test
    void deleteRemovesOnlyRowsOlderThanTheCutoff() {
        Instant now = Instant.now();
        submissions.save(submission("1234567", "1", now.minus(Duration.ofDays(800))));
        submissions.save(submission("1234567", "2", now));

        assertEquals(1, submissions.deleteAllByCreatedAtBefore(now.minus(Duration.ofDays(730))));
        assertEquals(List.of("2"), workPackageIds(submissions.findByZoteroUserId("1234567", 50)));
    }

    private static List<String> workPackageIds(List<Sci2CodeSubmission> rows) {
        return rows.stream().map(Sci2CodeSubmission::getWorkPackageId).toList();
    }
}