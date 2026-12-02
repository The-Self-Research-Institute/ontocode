package self.research.ontology.common.db;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class UserIdsInChangeHistoryMigrationTest {

    private final EmbeddedPostgres server = PostgresTestSupport.postgres();
    private DataSource dataSource;
    private JdbcTemplate jdbc;

    @BeforeEach
    void freshDatabaseAtTheVersionBefore() {
        String name = "uid_" + UUID.randomUUID().toString().replace("-", "");
        new JdbcTemplate(server.getPostgresDatabase()).execute("CREATE DATABASE " + name);
        dataSource = server.getDatabase("postgres", name);
        Flyway.configure().dataSource(dataSource).target("64").load().migrate();
        jdbc = new JdbcTemplate(dataSource);
        jdbc.update("insert into app_user (id, username, email) values ('u-ana', 'ana', 'Ana@Example.org')");
        jdbc.update("insert into app_user (id, username, email) values ('u-bob', 'bob', 'bob@example.org')");
    }

    private void history(String id, String userId, boolean draft) {
        jdbc.update("insert into history_change (id, project_id, user_id, draft) values (?, 'p', ?, ?)", id, userId, draft);
    }

    private String historyUser(String id) {
        return jdbc.queryForObject("select user_id from history_change where id = ?", String.class, id);
    }

    private void migrate() {
        Flyway.configure().dataSource(dataSource).load().migrate();
    }

    @Test
    void publicHistoryRowsWithAKnownEmailGetTheUserIdIgnoringCase() {
        history("h1", "ana@example.org", false);
        history("h2", "ANA@EXAMPLE.ORG", false);
        history("h3", "bob@example.org", false);

        migrate();

        assertThat(historyUser("h1")).isEqualTo("u-ana");
        assertThat(historyUser("h2")).isEqualTo("u-ana");
        assertThat(historyUser("h3")).isEqualTo("u-bob");
    }

    @Test
    void draftRowsUnknownEmailsAndUserIdsAreLeftAlone() {
        history("d1", "ana@example.org", true);
        history("h1", "gone@example.invalid", false);
        history("h2", "u-ana", false);
        history("h3", null, false);

        migrate();

        assertThat(historyUser("d1")).isEqualTo("ana@example.org");
        assertThat(historyUser("h1")).isEqualTo("gone@example.invalid");
        assertThat(historyUser("h2")).isEqualTo("u-ana");
        assertThat(historyUser("h3")).isNull();
    }

    @Test
    void undoAuditAndUndoIntentsGetTheUserIdToo() {
        jdbc.update("insert into rollback_audit (id, project_id, reverted_by_user_id) values ('r1', 'p', 'ana@example.org')");
        jdbc.update("insert into rollback_audit (id, project_id, reverted_by_user_id) values ('r2', 'p', 'gone@example.invalid')");
        jdbc.update("insert into undo_intent (id, project_id, actor) values ('i1', 'p', 'Bob@Example.org')");

        migrate();

        assertThat(jdbc.queryForObject("select reverted_by_user_id from rollback_audit where id = 'r1'", String.class))
                .isEqualTo("u-ana");
        assertThat(jdbc.queryForObject("select reverted_by_user_id from rollback_audit where id = 'r2'", String.class))
                .isEqualTo("gone@example.invalid");
        assertThat(jdbc.queryForObject("select actor from undo_intent where id = 'i1'", String.class)).isEqualTo("u-bob");
    }

    @Test
    void runningTheSameUpdatesAgainChangesNothing() {
        history("h1", "ana@example.org", false);
        migrate();

        int changed = jdbc.update("update history_change h set user_id = u.id from app_user u where not h.draft "
                + "and h.user_id like '%@%' and lower(h.user_id) = lower(u.email)");

        assertThat(changed).isZero();
        assertThat(historyUser("h1")).isEqualTo("u-ana");
    }
}
