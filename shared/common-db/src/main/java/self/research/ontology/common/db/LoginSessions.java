package self.research.ontology.common.db;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class LoginSessions {
    private final JdbcTemplate jdbc;
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ACTIVE = " AND expires_at > now()";

    public LoginSessions(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void create(UUID subject, UUID access, String refresh, Map<String, Object> profile) {
        jdbc.update("INSERT INTO login_session(subject,access_id,refresh_hash,profile,expires_at) " +
                "VALUES(?,?,?,?::jsonb,now()+interval '24 hours')", subject, access, hash(refresh), encode(profile));
    }

    public Map<String, Object> access(String subject, String access) {
        return read("subject=? AND access_id=?", UUID.fromString(subject), UUID.fromString(access));
    }

    public Map<String, Object> refresh(String refresh) {
        return read("refresh_hash=?", hash(refresh));
    }

    private Map<String, Object> read(String predicate, Object... params) {
        List<Map<String, Object>> rows = jdbc.query(
                "SELECT subject,access_id,profile FROM login_session WHERE " + predicate + ACTIVE,
                (rs, row) -> {
                    Map<String, Object> profile = decode(rs.getString(3));
                    profile.put("sessionSubject", rs.getString(1));
                    profile.put("sid", rs.getString(2));
                    return profile;
                }, params);
        if (rows.size() != 1) {
            throw new IllegalArgumentException("Session unavailable");
        }
        return rows.getFirst();
    }

    public void rotate(UUID subject, UUID previous, UUID access, String oldSecret, String nextSecret,
                       Map<String, Object> profile) {
        int updated = jdbc.update("UPDATE login_session SET access_id=?,refresh_hash=?,profile=?::jsonb," +
                "expires_at=now()+interval '24 hours' WHERE subject=? AND access_id=? AND refresh_hash=?" + ACTIVE,
                access, hash(nextSecret), encode(profile), subject, previous, hash(oldSecret));
        requireUpdate(updated);
    }

    public void switchProfile(UUID subject, UUID previous, UUID access, Map<String, Object> profile) {
        requireUpdate(jdbc.update("UPDATE login_session SET access_id=?,profile=?::jsonb " +
                "WHERE subject=? AND access_id=?" + ACTIVE, access, encode(profile), subject, previous));
    }

    private static void requireUpdate(int count) {
        if (count != 1) {
            throw new IllegalArgumentException("Session unavailable");
        }
    }

    public void revoke(String refresh) {
        jdbc.update("DELETE FROM login_session WHERE refresh_hash=?", hash(refresh));
    }

    public void revokeAccess(String subject, String sid) {
        jdbc.update("DELETE FROM login_session WHERE subject=? AND access_id=?",
                UUID.fromString(subject), UUID.fromString(sid));
    }

    public void prune() {
        jdbc.update("DELETE FROM login_session WHERE subject IN " +
                "(SELECT subject FROM login_session WHERE expires_at<=now() ORDER BY expires_at LIMIT 1000) " +
                "AND expires_at<=now()");
    }

    private static byte[] hash(String value) {
        if (value == null || value.length() != 43) {
            throw new IllegalArgumentException("Invalid session");
        }
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException("Digest unavailable");
        }
    }

    private static String encode(Map<String, Object> profile) {
        try {
            return JSON.writeValueAsString(profile);
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid session profile");
        }
    }

    private static Map<String, Object> decode(String data) {
        try {
            return JSON.readValue(data, new TypeReference<>() {});
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid session profile");
        }
    }
}
