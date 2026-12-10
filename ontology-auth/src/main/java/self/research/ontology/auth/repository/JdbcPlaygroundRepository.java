package self.research.ontology.auth.repository;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;
import self.research.ontology.common.db.sql.Instants;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

@Repository
@ConditionalOnProperty(name = "ontocode.db.impl", havingValue = "jdbc", matchIfMissing = true)
public class JdbcPlaygroundRepository implements PlaygroundRepository {

    private static final String INSERT_VISIT =
            "insert into playground_visit_day (day, visitor_hash, first_seen) values (?, ?, ?) on conflict do nothing";

    private static final String INSERT_INTEREST =
            "insert into playground_interest (id_hash, email, note, consent_version, created_at) "
                    + "select ?::text, ?::text, ?::text, ?::text, ?::timestamptz "
                    + "where (select count(*) from playground_interest) < ?::bigint "
                    + "on conflict do nothing";

    private static final String ATTACH_EMAIL =
            "update playground_interest set email = ?, note = coalesce(note, ?) "
                    + "where id_hash = ? and email is null "
                    + "and not exists (select 1 from playground_interest where email = ?)";

    private static final long INTEREST_INSERT_LOCK = 68_001L;

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;

    public JdbcPlaygroundRepository(JdbcTemplate jdbc, TransactionTemplate tx) {
        this.jdbc = jdbc;
        this.tx = tx;
    }

    @Override
    public void recordVisit(LocalDate day, String visitorHash, Instant now) {
        AuthSql.update(jdbc, INSERT_VISIT, day, visitorHash, Instants.toDb(now));
    }

    @Override
    public InterestResult recordInterest(String idHash, String email, String note, String consentVersion,
                                         int maxRows, Instant now) {
        InterestResult existing = existing(idHash, email, note);
        if (existing != null) {
            return existing;
        }
        if (insert(idHash, email, note, consentVersion, maxRows, now)) {
            return new InterestResult(InterestStatus.SAVED, email == null);
        }
        existing = existing(idHash, email, note);
        if (existing != null) {
            return existing;
        }
        if (email != null && insert(idHash, null, null, consentVersion, maxRows, now)) {
            return new InterestResult(InterestStatus.SAVED, false);
        }
        existing = existing(idHash, email, note);
        if (existing != null) {
            return existing;
        }
        return new InterestResult(InterestStatus.LIST_FULL, false);
    }

    @Override
    public int deleteInterestBefore(Instant cutoff) {
        return AuthSql.update(jdbc, "delete from playground_interest where created_at < ?", Instants.toDb(cutoff));
    }

    @Override
    public int deleteVisitsBefore(LocalDate cutoff) {
        return AuthSql.update(jdbc, "delete from playground_visit_day where day < ?", cutoff);
    }

    private boolean insert(String idHash, String email, String note, String consentVersion, int maxRows, Instant now) {
        return Boolean.TRUE.equals(tx.execute(status -> {
            jdbc.query("select pg_advisory_xact_lock(?)", rs -> { }, INTEREST_INSERT_LOCK);
            return AuthSql.update(jdbc, INSERT_INTEREST, idHash, email, note, consentVersion, Instants.toDb(now),
                    (long) maxRows) == 1;
        }));
    }

    private InterestResult existing(String idHash, String email, String note) {
        List<String> rows = jdbc.query("select coalesce(email, '') from playground_interest where id_hash = ?",
                (rs, i) -> rs.getString(1), idHash);
        if (rows.isEmpty()) {
            return null;
        }
        boolean missing = rows.get(0).isEmpty();
        if (missing && email != null) {
            missing = !attachEmail(idHash, email, note);
        }
        return new InterestResult(InterestStatus.ALREADY_SUBMITTED, missing);
    }

    private boolean attachEmail(String idHash, String email, String note) {
        try {
            return AuthSql.update(jdbc, ATTACH_EMAIL, email, note, idHash, email) == 1;
        } catch (DuplicateKeyException e) {
            return false;
        }
    }
}
