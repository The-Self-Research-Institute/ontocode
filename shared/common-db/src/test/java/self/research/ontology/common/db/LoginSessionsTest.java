package self.research.ontology.common.db;

import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import static org.junit.jupiter.api.Assertions.*;

class LoginSessionsTest {
    @Test
    void rotationHasOneWinnerAndLogoutInvalidatesBothCredentials() throws Exception {
        try (var pg = io.zonky.test.db.postgres.embedded.EmbeddedPostgres.builder().setLocaleConfig("locale", "C").start()) {
            var source = pg.getPostgresDatabase();
            new ResourceDatabasePopulator(new ClassPathResource("db/migration/V72__login_sessions.sql")).execute(source);
            var jdbc = new JdbcTemplate(source);
            var db = new LoginSessions(jdbc);
            UUID subject = UUID.randomUUID(), first = UUID.randomUUID(), second = UUID.randomUUID();
            var profile = Map.<String, Object>of("userId", "u");
            String old = "a".repeat(43), next = "b".repeat(43);
            db.create(subject, first, old, profile);
            assertThrows(IllegalArgumentException.class, () -> db.access(UUID.randomUUID().toString(), first.toString()));
            var barrier = new CyclicBarrier(2);
            Callable<Integer> rotate = () -> {
                barrier.await(5, TimeUnit.SECONDS);
                try {
                    db.rotate(subject, first, second, old, next, profile);
                    return 1;
                } catch (IllegalArgumentException expected) {
                    return 0;
                }
            };
            try (var executor = Executors.newFixedThreadPool(2)) {
                var results = executor.invokeAll(List.of(rotate, rotate));
                assertEquals(1, results.getFirst().get() + results.getLast().get());
            }
            assertThrows(IllegalArgumentException.class, () -> db.refresh(old));
            assertThrows(IllegalArgumentException.class, () -> db.access(subject.toString(), first.toString()));
            UUID third = UUID.randomUUID();
            db.switchProfile(subject, second, third, Map.of("workspaceId", "w"));
            assertEquals("w", db.refresh(next).get("workspaceId"));
            assertThrows(IllegalArgumentException.class, () -> db.access(subject.toString(), second.toString()));
            db.revoke(next);
            assertThrows(IllegalArgumentException.class, () -> db.refresh(next));
            assertThrows(IllegalArgumentException.class, () -> db.access(subject.toString(), third.toString()));
            db.create(subject, first, old, profile);
            jdbc.update("UPDATE login_session SET expires_at=now()");
            assertThrows(IllegalArgumentException.class, () -> db.refresh(old));
            assertThrows(IllegalArgumentException.class, () -> db.access(subject.toString(), first.toString()));
            db.prune();
            assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM login_session", Integer.class));
        }
    }
}
