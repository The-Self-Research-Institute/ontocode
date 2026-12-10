package self.research.ontology.auth.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.auth.repository.PlaygroundRepository;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class PlaygroundRetentionSchedulerTest {

    @Test
    void purgesInterestAndVisitsOlderThanTheirOwnRetentionPeriods() {
        PlaygroundRepository repository = mock(PlaygroundRepository.class);
        Instant now = Instant.parse("2026-12-10T03:30:00Z");
        PlaygroundRetentionScheduler scheduler =
                new PlaygroundRetentionScheduler(repository, 180, 400, Clock.fixed(now, ZoneOffset.UTC));

        scheduler.purgeExpired();

        verify(repository).deleteInterestBefore(Instant.parse("2026-06-13T03:30:00Z"));
        verify(repository).deleteVisitsBefore(LocalDate.parse("2025-11-05"));
    }
}
