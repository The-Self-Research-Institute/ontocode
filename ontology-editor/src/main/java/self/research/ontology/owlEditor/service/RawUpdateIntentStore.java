package self.research.ontology.owlEditor.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import self.research.ontology.common.db.sql.Ids;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;

@Component
public class RawUpdateIntentStore {

    public static final String STARTED = "STARTED";
    public static final String GRAPH_APPLIED = "GRAPH_APPLIED";

    public record Intent(String id, String projectId, String actor, String username, boolean draft, String graphUri,
                         List<String> seeds, String beforeNt, String stage) {}

    private final JdbcTemplate jdbc;

    public RawUpdateIntentStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public String begin(String projectId, String actor, String username, boolean draft, String graphUri,
                        List<String> seeds, String beforeNt) {
        String id = Ids.newObjectId();
        Timestamp now = Timestamp.from(Instant.now());
        jdbc.update("insert into raw_update_intent (id, project_id, actor, username, draft, graph_uri, seeds, before_nt, "
                        + "stage, status, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)",
                id, projectId, actor, username, draft, graphUri, String.join("\n", seeds), beforeNt, STARTED, now, now);
        return id;
    }

    public void graphApplied(String id) {
        jdbc.update("update raw_update_intent set stage = ?, updated_at = ? where id = ?", GRAPH_APPLIED,
                Timestamp.from(Instant.now()), id);
    }

    public void resolve(String id) {
        jdbc.update("delete from raw_update_intent where id = ?", id);
    }

    public List<Intent> pendingOlderThan(Instant cutoff) {
        return jdbc.query("select id, project_id, actor, username, draft, graph_uri, seeds, before_nt, stage "
                        + "from raw_update_intent where status = 'PENDING' and created_at < ? order by created_at, id",
                (rs, i) -> new Intent(rs.getString("id"), rs.getString("project_id"), rs.getString("actor"),
                        rs.getString("username"), rs.getBoolean("draft"), rs.getString("graph_uri"),
                        List.of(rs.getString("seeds").split("\n")), rs.getString("before_nt"), rs.getString("stage")),
                Timestamp.from(cutoff));
    }
}
