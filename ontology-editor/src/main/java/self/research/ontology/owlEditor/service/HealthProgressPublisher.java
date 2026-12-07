package self.research.ontology.owlEditor.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.lang.Nullable;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class HealthProgressPublisher {

    public static final String TOPIC = "/topic/health/";
    private static final Logger log = LoggerFactory.getLogger(HealthProgressPublisher.class);
    private final SimpMessagingTemplate messaging;

    public HealthProgressPublisher(@Autowired(required = false) @Nullable SimpMessagingTemplate messaging) {
        this.messaging = messaging;
    }

    void publish(HealthReportService.Run run, String check, String status) {
        if (messaging == null || run.key.scope() == HealthReportService.Scope.DRAFT) return;
        try {
            messaging.convertAndSend(TOPIC + run.key.projectId(), (Object) Map.of(
                    "reportId", run.id, "check", check, "status", status));
        } catch (RuntimeException e) {
            log.debug("Health progress not sent project={} type={}", run.key.projectId(), e.getClass().getSimpleName());
        }
    }
}
