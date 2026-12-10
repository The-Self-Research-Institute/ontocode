package self.research.ontology.auth.repository;

import java.time.Instant;
import java.time.LocalDate;

public interface PlaygroundRepository {

    enum InterestStatus { SAVED, ALREADY_SUBMITTED, LIST_FULL }

    record InterestResult(InterestStatus status, boolean emailMissing) {
    }

    void recordVisit(LocalDate day, String visitorHash, Instant now);

    InterestResult recordInterest(String idHash, String email, String note, String consentVersion,
                                  int maxRows, Instant now);

    int deleteInterestBefore(Instant cutoff);

    int deleteVisitsBefore(LocalDate cutoff);
}
