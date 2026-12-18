package self.research.ontology.owlEditor.repository;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import self.research.ontology.common.db.sql.Ids;
import self.research.ontology.common.db.sql.Instants;
import self.research.ontology.owlEditor.model.Sci2CodeSubmission;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;

@Repository
@ConditionalOnProperty(name = "ontocode.db.impl", havingValue = "jdbc", matchIfMissing = true)
public class JdbcSci2CodeSubmissionRepository implements Sci2CodeSubmissionRepository {

    private static final String INSERT = "insert into sci2code_submission (id, zotero_user_id, zotero_username, "
            + "work_package_id, work_package_url, title, feature_area, doi, attachment_uploaded, created_at) "
            + "values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";

    private static final RowMapper<Sci2CodeSubmission> MAPPER = JdbcSci2CodeSubmissionRepository::map;

    private final JdbcTemplate jdbc;

    public JdbcSci2CodeSubmissionRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Sci2CodeSubmission save(Sci2CodeSubmission s) {
        if (s.getId() == null || s.getId().isBlank()) {
            s.setId(Ids.newObjectId());
        }
        if (s.getCreatedAt() == null) {
            s.setCreatedAt(Instant.now());
        }
        EditorSql.update(jdbc, INSERT, s.getId(), s.getZoteroUserId(), s.getZoteroUsername(), s.getWorkPackageId(),
                s.getWorkPackageUrl(), s.getTitle(), s.getFeatureArea(), s.getDoi(), s.getAttachmentUploaded(),
                Instants.toDb(s.getCreatedAt()));
        return s;
    }

    @Override
    public List<Sci2CodeSubmission> findByZoteroUserId(String zoteroUserId, int limit) {
        return EditorSql.query(jdbc,
                "select * from sci2code_submission where zotero_user_id = ? order by created_at desc, id desc limit ?",
                MAPPER, zoteroUserId, limit);
    }

    @Override
    public long deleteAllByCreatedAtBefore(Instant cutoff) {
        return EditorSql.update(jdbc, "delete from sci2code_submission where created_at < ?", Instants.toDb(cutoff));
    }

    private static Sci2CodeSubmission map(ResultSet rs, int row) throws SQLException {
        return Sci2CodeSubmission.builder()
                .id(rs.getString("id"))
                .zoteroUserId(rs.getString("zotero_user_id"))
                .zoteroUsername(rs.getString("zotero_username"))
                .workPackageId(rs.getString("work_package_id"))
                .workPackageUrl(rs.getString("work_package_url"))
                .title(rs.getString("title"))
                .featureArea(rs.getString("feature_area"))
                .doi(rs.getString("doi"))
                .attachmentUploaded(rs.getObject("attachment_uploaded", Boolean.class))
                .createdAt(Instants.read(rs, "created_at"))
                .build();
    }
}