package self.research.ontology.owlEditor.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;
import self.research.ontology.owlEditor.service.HealthReportService.Status;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Predicate;

@Service
public class HealthBatchQueue {

    private static final Logger log = LoggerFactory.getLogger(HealthBatchQueue.class);
    static final int MAX_FILES = 50;
    static final int MAX_RUNNING = 2;
    static final int MAX_BATCHES = 100;
    static final Duration RETENTION = Duration.ofMinutes(30);
    static final Duration BUSY_GIVE_UP = Duration.ofMinutes(10);
    static final Duration CHECK_WAIT_MARGIN = Duration.ofMinutes(3);

    public enum BatchState { WAITING, RUNNING, STOPPING, STOPPED, FINISHED }

    public enum ItemState { WAITING, CHECKING, DONE, SKIPPED, FAILED }

    public record Item(String projectId, ItemState state, String reason) {}

    public record Progress(String batchId, BatchState state, int batchesAhead, List<Item> items) {}

    public static final class BatchError extends RuntimeException {
        private final int httpStatus;
        private final String code;

        BatchError(int httpStatus, String code, String message) {
            super(message);
            this.httpStatus = httpStatus;
            this.code = code;
        }

        public int httpStatus() { return httpStatus; }
        public String code() { return code; }
    }

    private final HealthReportService reports;
    private final HealthSavedSummaries summaries;
    private final Clock clock;
    private final Map<String, Batch> batches = new LinkedHashMap<>();

    @Autowired
    public HealthBatchQueue(HealthReportService reports, HealthSavedSummaries summaries) {
        this(reports, summaries, Clock.systemUTC());
    }

    HealthBatchQueue(HealthReportService reports, HealthSavedSummaries summaries, Clock clock) {
        this.reports = reports;
        this.summaries = summaries;
        this.clock = clock;
    }

    public List<String> availableChecks() {
        return reports.availableChecks();
    }

    public synchronized Progress start(String userId, List<String> projectIds, Predicate<String> canRead,
                                       List<String> checks) {
        var ids = new ArrayList<>(new LinkedHashSet<>(projectIds));
        if (ids.isEmpty()) throw new BatchError(400, "NO_PROJECTS", "Choose at least one file.");
        if (ids.size() > MAX_FILES) throw new BatchError(400, "TOO_MANY_PROJECTS", "Use up to 50 files.");
        expire();
        if (mine(userId).filter(Batch::active).isPresent()) {
            throw new BatchError(409, "HEALTH_BATCH_RUNNING", "A check of all files is already running.");
        }
        batches.values().removeIf(batch -> batch.userId.equals(userId));
        if (batches.size() >= MAX_BATCHES) {
            throw new BatchError(429, "HEALTH_BATCH_BUSY", "Too many checks are waiting. Try again later.");
        }
        var batch = new Batch(userId, checks == null || checks.isEmpty() ? null : List.copyOf(checks));
        for (String id : ids) {
            var item = new Entry(id);
            if (!canRead.test(id)) item.set(ItemState.SKIPPED, "NO_ACCESS");
            batch.items.add(item);
        }
        batches.put(batch.id, batch);
        return progress(batch);
    }

    public synchronized Optional<Progress> current(String userId) {
        expire();
        return mine(userId).map(this::progress);
    }

    public synchronized Optional<Progress> stop(String userId) {
        var found = mine(userId);
        found.filter(Batch::active).ifPresent(batch -> {
            if (batch.state == BatchState.WAITING) {
                stopRest(batch);
            } else {
                batch.state = BatchState.STOPPING;
            }
        });
        return found.map(this::progress);
    }

    @Scheduled(fixedDelay = 1_000)
    public synchronized void tick() {
        expire();
        Instant now = clock.instant();
        long running = batches.values().stream().filter(Batch::started).count();
        for (var batch : batches.values()) {
            if (batch.state == BatchState.WAITING && running < MAX_RUNNING) {
                batch.state = BatchState.RUNNING;
                running++;
            }
        }
        for (var batch : List.copyOf(batches.values())) {
            if (batch.started()) advance(batch, now);
        }
    }

    private void advance(Batch batch, Instant now) {
        var checking = batch.items.stream().filter(item -> item.state == ItemState.CHECKING).findFirst();
        if (checking.isPresent()) {
            follow(checking.get(), now);
            if (checking.get().state == ItemState.CHECKING) return;
        }
        if (batch.state == BatchState.STOPPING) {
            stopRest(batch);
            return;
        }
        if (batch.busyUntil != null && now.isBefore(batch.busyUntil)) return;
        for (var item : batch.items) {
            if (item.state == ItemState.WAITING && !begin(batch, item, now)) return;
        }
        finish(batch, BatchState.FINISHED);
    }

    private boolean begin(Batch batch, Entry item, Instant now) {
        try {
            if (summaries.upToDate(item.projectId)) {
                item.set(ItemState.SKIPPED, "UP_TO_DATE");
                return true;
            }
            var page = reports.start(item.projectId, batch.userId, true, batch.checks);
            batch.busySince = null;
            if (finished(page.status())) {
                settle(item, page.status());
                return true;
            }
            item.set(ItemState.CHECKING, null);
            item.since = now;
            return false;
        } catch (ReportError e) {
            if (e.httpStatus() == 429) return busy(batch, item, now, e.retryAfterSeconds());
            if (e.httpStatus() == 409) item.set(ItemState.SKIPPED, "NOT_READY");
            else item.set(ItemState.FAILED, "CHECK_FAILED");
            return true;
        } catch (BusyException e) {
            return busy(batch, item, now, (int) Math.max(1, e.retryAfterSeconds()));
        } catch (RuntimeException e) {
            log.warn("Health batch item failed project={} type={}", item.projectId, e.getClass().getSimpleName());
            item.set(ItemState.FAILED, "CHECK_FAILED");
            return true;
        }
    }

    private void follow(Entry item, Instant now) {
        try {
            var page = reports.latest(item.projectId);
            if (finished(page.status())) {
                settle(item, page.status());
            } else if (!now.isBefore(item.since.plus(checkGiveUp()))) {
                item.set(ItemState.FAILED, "TIMED_OUT");
            }
        } catch (ReportError e) {
            item.set(ItemState.FAILED, e.httpStatus() == 404 ? "CHANGED" : "CHECK_FAILED");
        } catch (RuntimeException e) {
            log.warn("Health batch follow failed project={} type={}", item.projectId, e.getClass().getSimpleName());
            item.set(ItemState.FAILED, "CHECK_FAILED");
        }
    }

    static Duration checkGiveUp() {
        return Duration.ofSeconds(Limit.HEALTH_RUN_SECONDS.value()).plus(CHECK_WAIT_MARGIN);
    }

    private boolean busy(Batch batch, Entry item, Instant now, Integer retryAfterSeconds) {
        if (batch.busySince == null) batch.busySince = now;
        if (!now.isBefore(batch.busySince.plus(BUSY_GIVE_UP))) {
            item.set(ItemState.FAILED, "BUSY");
            batch.busySince = null;
            return true;
        }
        batch.busyUntil = now.plusSeconds(retryAfterSeconds == null ? 3 : Math.max(1, retryAfterSeconds));
        return false;
    }

    private static boolean finished(Status status) {
        return status != Status.PENDING && status != Status.RUNNING;
    }

    private static void settle(Entry item, Status status) {
        if (status == Status.FAILED) item.set(ItemState.FAILED, "CHECK_FAILED");
        else item.set(ItemState.DONE, status == Status.INCOMPLETE ? "INCOMPLETE" : null);
    }

    private void stopRest(Batch batch) {
        batch.items.stream().filter(item -> item.state == ItemState.WAITING)
                .forEach(item -> item.set(ItemState.SKIPPED, "STOPPED"));
        finish(batch, BatchState.STOPPED);
    }

    private void finish(Batch batch, BatchState state) {
        batch.state = state;
        batch.finishedAt = clock.instant();
        log.info("Health batch {} state={} files={} checked={} skipped={} failed={}", batch.id, state, batch.items.size(),
                count(batch, ItemState.DONE), count(batch, ItemState.SKIPPED), count(batch, ItemState.FAILED));
    }

    private static long count(Batch batch, ItemState state) {
        return batch.items.stream().filter(item -> item.state == state).count();
    }

    private Optional<Batch> mine(String userId) {
        return batches.values().stream().filter(batch -> batch.userId.equals(userId)).reduce((first, second) -> second);
    }

    private Progress progress(Batch batch) {
        int ahead = 0;
        if (batch.state == BatchState.WAITING) {
            for (var other : batches.values()) {
                if (other == batch) break;
                if (other.active()) ahead++;
            }
        }
        return new Progress(batch.id, batch.state, ahead,
                batch.items.stream().map(item -> new Item(item.projectId, item.state, item.reason)).toList());
    }

    private void expire() {
        Instant now = clock.instant();
        batches.values().removeIf(batch -> batch.finishedAt != null && !now.isBefore(batch.finishedAt.plus(RETENTION)));
    }

    private static final class Batch {
        final String id = UUID.randomUUID().toString();
        final String userId;
        final List<String> checks;
        final List<Entry> items = new ArrayList<>();
        BatchState state = BatchState.WAITING;
        Instant busyUntil;
        Instant busySince;
        Instant finishedAt;

        Batch(String userId, List<String> checks) {
            this.userId = userId;
            this.checks = checks;
        }

        boolean active() {
            return state == BatchState.WAITING || started();
        }

        boolean started() {
            return state == BatchState.RUNNING || state == BatchState.STOPPING;
        }
    }

    private static final class Entry {
        final String projectId;
        ItemState state = ItemState.WAITING;
        String reason;
        Instant since;

        Entry(String projectId) {
            this.projectId = projectId;
        }

        void set(ItemState state, String reason) {
            this.state = state;
            this.reason = reason;
        }
    }
}
