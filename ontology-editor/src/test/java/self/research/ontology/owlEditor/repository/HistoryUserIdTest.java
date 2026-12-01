package self.research.ontology.owlEditor.repository;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import self.research.ontology.owlEditor.TestDatabase;
import self.research.ontology.owlEditor.model.HistoryChange;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class HistoryUserIdTest {

    private final JdbcTemplate jdbc = TestDatabase.jdbc();
    private final JdbcHistoryChangeRepository history = new JdbcHistoryChangeRepository(jdbc, TestDatabase.transactions());

    @BeforeEach
    void users() {
        clean();
        jdbc.update("insert into app_user (id, username, email) values ('u-ana-hist', 'ana', 'Ana.Hist@Example.org')");
    }

    @AfterEach
    void clean() {
        jdbc.update("delete from history_change where project_id = 'uid-p'");
        jdbc.update("delete from app_user where id = 'u-ana-hist'");
    }

    private HistoryChange change(String id, String user, boolean draft) {
        HistoryChange change = new HistoryChange("uid-p", "edit-" + id, user, "Ana");
        change.setId(id);
        change.setDraft(draft);
        change.setOperationType("createClass");
        return change;
    }

    private String stored(String id) {
        return jdbc.queryForObject("select user_id from history_change where id = ?", String.class, id);
    }

    @Test
    void aPublicChangeRecordedWithAnEmailIsStoredUnderTheUserId() {
        history.save(change("h1", "ana.hist@example.org", false));

        assertThat(stored("h1")).isEqualTo("u-ana-hist");
    }

    @Test
    void aDraftChangeKeepsItsDraftOwnerAsGiven() {
        history.save(change("d1", "ana.hist@example.org", true));

        assertThat(stored("d1")).isEqualTo("ana.hist@example.org");
    }

    @Test
    void anEmailWithoutAnAccountAndAUserIdAreStoredAsGiven() {
        history.save(change("h1", "nobody@example.invalid", false));
        history.save(change("h2", "u-ana-hist", false));

        assertThat(stored("h1")).isEqualTo("nobody@example.invalid");
        assertThat(stored("h2")).isEqualTo("u-ana-hist");
    }

    @Test
    void aBulkSaveStoresEveryRowUnderTheUserId() {
        history.saveAll(List.of(change("b1", "ANA.HIST@EXAMPLE.ORG", false), change("b2", "ana.hist@example.org", false),
                change("b3", "ana.hist@example.org", true)));

        assertThat(stored("b1")).isEqualTo("u-ana-hist");
        assertThat(stored("b2")).isEqualTo("u-ana-hist");
        assertThat(stored("b3")).isEqualTo("ana.hist@example.org");
    }
}
