package self.research.ontology.auth.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import self.research.ontology.auth.repository.PlaygroundRepository;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

@Service
public class PlaygroundRetentionScheduler {

    private static final Logger log = LoggerFactory.getLogger(PlaygroundRetentionScheduler.class);

    private final PlaygroundRepository repository;
    private final int interestRetentionDays;
    private final int visitRetentionDays;
    private final Clock clock;

    @Autowired
    public PlaygroundRetentionScheduler(PlaygroundRepository repository,
                                        @Value("${ontocode.playground.retention-days:180}") int interestRetentionDays,
                                        @Value("${ontocode.playground.visit-retention-days:400}") int visitRetentionDays) {
        this(repository, interestRetentionDays, visitRetentionDays, Clock.systemUTC());
    }

    PlaygroundRetentionScheduler(PlaygroundRepository repository, int interestRetentionDays,
                                 int visitRetentionDays, Clock clock) {
        this.repository = repository;
        this.interestRetentionDays = interestRetentionDays;
        this.visitRetentionDays = visitRetentionDays;
        this.clock = clock;
    }

    @Scheduled(cron = "${ontocode.playground.retention-cron:0 30 3 * * ?}")
    public void purgeExpired() {
        Instant now = clock.instant();
        int interest = repository.deleteInterestBefore(now.minus(Duration.ofDays(interestRetentionDays)));
        LocalDate today = now.atZone(ZoneOffset.UTC).toLocalDate();
        int visits = repository.deleteVisitsBefore(today.minusDays(visitRetentionDays));
        log.info("Playground retention purge complete: {} interest rows, {} visit rows removed", interest, visits);
    }
}
