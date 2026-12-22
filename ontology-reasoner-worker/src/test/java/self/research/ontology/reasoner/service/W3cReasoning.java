package self.research.ontology.reasoner.service;

import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.reasoner.OWLReasoner;
import org.semanticweb.owlapi.reasoner.ReasonerInterruptedException;
import org.semanticweb.owlapi.reasoner.TimeOutException;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;

final class W3cReasoning {

    interface Question<T> {
        T ask(OWLReasoner reasoner) throws Exception;
    }

    private static final long STOP_WAIT_SECONDS = 20;

    private W3cReasoning() {
    }

    static <T> T within(long limitMs, OWLOntology ontology, ReasonerType type, Question<T> question) throws Exception {
        AtomicReference<OWLReasoner> running = new AtomicReference<>();
        CompletableFuture<T> answer = new CompletableFuture<>();
        Thread worker = new Thread(null, () -> {
            try {
                OWLReasoner reasoner = EphemeralReasonerFactory.create(ontology, type, limitMs);
                running.set(reasoner);
                try {
                    OntologySessionService.throwIfInterrupted();
                    answer.complete(question.ask(reasoner));
                } finally {
                    reasoner.dispose();
                }
            } catch (Throwable e) {
                answer.completeExceptionally(e);
            }
        }, "w3c-owl2-reasoning");
        worker.setDaemon(true);
        worker.start();
        try {
            return answer.get(limitMs, TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            worker.interrupt();
            OWLReasoner reasoner = running.get();
            if (reasoner != null) {
                reasoner.interrupt();
            }
            worker.join(TimeUnit.SECONDS.toMillis(STOP_WAIT_SECONDS));
            if (worker.isAlive()) {
                throw new IllegalStateException("the reasoner did not stop after the time limit of " + limitMs + " ms");
            }
            throw new W3cResults.TimedOut("no answer within " + limitMs + " ms");
        } catch (ExecutionException e) {
            if (e.getCause() instanceof TimeOutException || e.getCause() instanceof ReasonerInterruptedException) {
                throw new W3cResults.TimedOut("no answer within " + limitMs + " ms");
            }
            throw e.getCause() instanceof Exception cause ? cause : e;
        }
    }
}
