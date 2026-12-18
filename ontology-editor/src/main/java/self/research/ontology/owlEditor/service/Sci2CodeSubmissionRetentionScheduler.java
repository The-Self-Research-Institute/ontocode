package self.research.ontology.owlEditor.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import self.research.ontology.owlEditor.repository.Sci2CodeSubmissionRepository;

import java.time.Instant;
import java.time.temporal.ChronoUnit;


@Slf4j
@Service
public class Sci2CodeSubmissionRetentionScheduler {

    private final Sci2CodeSubmissionRepository submissionRepository;

    @Value("${data.retention.sci2code-submissions.enabled:true}")
    private boolean purgeEnabled;

    @Value("${data.retention.sci2code-submissions.days:730}")
    private int retentionDays;

    public Sci2CodeSubmissionRetentionScheduler(Sci2CodeSubmissionRepository submissionRepository) {
        this.submissionRepository = submissionRepository;
    }

    @Scheduled(cron = "${data.retention.sci2code-submissions.cron:0 20 3 * * ?}")
    public void purgeExpiredSubmissions() {
        if (!purgeEnabled) {
            return;
        }

        Instant cutoff = Instant.now().minus(retentionDays, ChronoUnit.DAYS);
        long deleted = submissionRepository.deleteAllByCreatedAtBefore(cutoff);

        log.info("Sci2Code submission retention purge complete: {} record(s) removed (older than {} days)",
                deleted, retentionDays);
    }
}