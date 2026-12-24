package self.research.ontology.swrl.config;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import self.research.ontology.common.FullPrecisionRequest;

import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FullPrecisionFilterTest {

    private final FullPrecisionFilter filter = new FullPrecisionFilter();

    @AfterEach
    void reset() {
        FullPrecisionRequest.clear();
    }

    private boolean seenInside(MockHttpServletRequest request) throws Exception {
        AtomicBoolean seen = new AtomicBoolean();
        filter.doFilter(request, new MockHttpServletResponse(), new MockFilterChain() {
            @Override
            public void doFilter(jakarta.servlet.ServletRequest req, jakarta.servlet.ServletResponse res) {
                seen.set(FullPrecisionRequest.requested());
            }
        });
        return seen.get();
    }

    @Test
    void theQueryParameterTurnsItOnForThatRequestOnly() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setParameter("fullPrecision", "true");

        assertTrue(seenInside(request));
        assertFalse(FullPrecisionRequest.requested());
    }

    @Test
    void theInternalHeaderTurnsItOn() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(FullPrecisionRequest.HEADER, "true");

        assertTrue(seenInside(request));
    }

    @Test
    void aRequestWithoutItStaysOff() throws Exception {
        assertFalse(seenInside(new MockHttpServletRequest()));
    }

    @Test
    void aFalseValueStaysOffAndNothingLeaksToTheNextRequest() throws Exception {
        MockHttpServletRequest on = new MockHttpServletRequest();
        on.setParameter("fullPrecision", "true");
        seenInside(on);
        MockHttpServletRequest off = new MockHttpServletRequest();
        off.setParameter("fullPrecision", "false");

        assertFalse(seenInside(off));
    }
}
