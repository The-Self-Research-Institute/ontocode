package self.research.ontology.owlEditor.repository;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;
import java.util.Optional;

final class EditorUsers {

    private EditorUsers() {
    }

    static Optional<String> idForEmail(JdbcTemplate jdbc, String email) {
        if (email == null || email.isBlank()) {
            return Optional.empty();
        }
        return EditorSql.first(jdbc.queryForList("select id from app_user where lower(email) = lower(?) limit 1",
                String.class, email.trim()));
    }

    static String idOrSelf(JdbcTemplate jdbc, String userId, Map<String, String> known) {
        if (userId == null || !userId.contains("@")) {
            return userId;
        }
        return known.computeIfAbsent(userId.trim().toLowerCase(java.util.Locale.ROOT),
                email -> idForEmail(jdbc, email).orElse(userId));
    }
}
