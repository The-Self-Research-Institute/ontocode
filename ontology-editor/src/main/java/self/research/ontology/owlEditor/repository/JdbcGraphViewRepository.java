package self.research.ontology.owlEditor.repository;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import self.research.ontology.common.db.sql.Ids;
import self.research.ontology.common.db.sql.Instants;
import self.research.ontology.owlEditor.document.GraphView;

import java.time.Instant;
import java.util.Optional;

@Repository
@ConditionalOnProperty(name = "ontocode.db.impl", havingValue = "jdbc", matchIfMissing = true)
public class JdbcGraphViewRepository implements GraphViewRepository {

    private static final RowMapper<GraphView> MAPPER = (rs, i) -> {
        GraphView view = new GraphView();
        view.setId(rs.getString("id"));
        view.setShareCode(rs.getString("share_code"));
        view.setProjectId(rs.getString("project_id"));
        view.setName(rs.getString("name"));
        view.setCreatedByUserId(rs.getString("created_by_user_id"));
        view.setState(EditorSql.readMap(rs, "state_json"));
        view.setCreatedAt(Instants.read(rs, "created_at"));
        return view;
    };

    private final JdbcTemplate jdbc;

    public JdbcGraphViewRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public GraphView insert(GraphView view) {
        if (view.getId() == null || view.getId().isBlank()) {
            view.setId(Ids.newObjectId());
        }
        if (view.getCreatedAt() == null) {
            view.setCreatedAt(Instant.now());
        }
        EditorSql.update(jdbc, "insert into graph_view (id, share_code, project_id, name, created_by_user_id, "
                        + "state_json, created_at) values (?, ?, ?, ?, ?, ?, ?)",
                view.getId(), view.getShareCode(), view.getProjectId(), view.getName(), view.getCreatedByUserId(),
                view.getState(), Instants.toDb(view.getCreatedAt()));
        return view;
    }

    @Override
    public Optional<GraphView> findByShareCode(String shareCode) {
        return EditorSql.first(jdbc.query("select * from graph_view where share_code = ?", MAPPER, shareCode));
    }
}
