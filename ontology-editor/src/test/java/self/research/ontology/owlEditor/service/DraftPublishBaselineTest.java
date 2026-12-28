package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import self.research.ontology.owlEditor.repository.DraftSessionRepository;
import self.research.ontology.owlEditor.repository.OntologyChangeRepository;

import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;

class DraftPublishBaselineTest {

    @Test
    void aDraftThatEndedIsNotReadFromMemoryAnyMore() {
        DraftSessionRepository sessions = mock(DraftSessionRepository.class);
        SparqlDatasetService data = mock(SparqlDatasetService.class);

        new DraftPublishService(sessions, mock(MainGraphRevisionService.class), data, mock(OntologyChangeRepository.class),
                mock(DraftPublishMergeService.class)).clearBaseline("p", "alice");

        InOrder order = inOrder(sessions, data);
        order.verify(sessions).deleteByProjectIdAndUserId("p", "alice");
        order.verify(data).evictDraftReadyCache("p", "alice");
    }
}
