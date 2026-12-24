package self.research.ontology.common.db;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class HideCitationRecordsMigrationTest {

    private final EmbeddedPostgres server = PostgresTestSupport.postgres();
    private DataSource dataSource;
    private JdbcTemplate jdbc;

    @BeforeEach
    void freshDatabaseAtTheVersionBefore() {
        String name = "hide_" + UUID.randomUUID().toString().replace("-", "");
        new JdbcTemplate(server.getPostgresDatabase()).execute("CREATE DATABASE " + name);
        dataSource = server.getDatabase("postgres", name);
        Flyway.configure().dataSource(dataSource).target("72").load().migrate();
        jdbc = new JdbcTemplate(dataSource);
    }

    private void project(String id, String metadata) {
        jdbc.update("insert into ontology_file (id, metadata) values (?, ?::jsonb)", id, metadata);
    }

    private String metadata(String id) {
        return jdbc.queryForObject("select metadata::text from ontology_file where id = ?", String.class, id);
    }

    private void migrate() {
        Flyway.configure().dataSource(dataSource).load().migrate();
    }

    @Test
    void storedCountsOfProjectsWithIndividualsAreDroppedAndTheRestOfTheMetadataIsKept() {
        project("with-individuals", "{\"classCount\":5,\"individualCount\":3,\"counts\":{\"classes\":5},\"cacheComplete\":true,\"ontologyIRI\":\"http://x\"}");

        migrate();

        assertThat(metadata("with-individuals")).contains("ontologyIRI").doesNotContain("classCount")
                .doesNotContain("individualCount").doesNotContain("cacheComplete").doesNotContain("counts");
    }

    @Test
    void projectsWithoutIndividualsKeepTheirCounts() {
        project("none", "{\"classCount\":5,\"individualCount\":0,\"cacheComplete\":true}");
        project("odd", "{\"classCount\":5,\"individualCount\":\"many\"}");
        project("empty", "{}");

        migrate();

        assertThat(metadata("none")).contains("classCount").contains("cacheComplete");
        assertThat(metadata("odd")).contains("classCount");
        assertThat(metadata("empty")).isEqualTo("{}");
    }

    @Test
    void theTopLevelClassCacheIsEmptied() {
        jdbc.update("insert into top_level_class_cache (project_id, nodes) values ('p', '[]'::jsonb)");

        migrate();

        assertThat(jdbc.queryForObject("select count(*) from top_level_class_cache", Integer.class)).isZero();
    }
}
