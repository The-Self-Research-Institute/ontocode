package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class PrivateJobOwnerTest {
    private final JobAccess.Caller owner = new JobAccess.Caller("a", "a@example.test", false);
    private final JobAccess.Caller other = new JobAccess.Caller("b", "b@example.test", false);
    private final Map<String, Object> job = Map.of("jobType", "PROFILE_CHECK", "scope", "draft",
            "privateOwner", "a", "requester", "A@example.test");

    @Test
    void draftRequiresOwnerAndCancelAlsoRequiresRequester() {
        assertTrue(PrivateJobOwner.mayRead(owner, job));
        assertTrue(PrivateJobOwner.mayCancel(owner, job));
        assertFalse(PrivateJobOwner.mayRead(other, job));
        assertFalse(PrivateJobOwner.mayCancel(other, job));
        var changed = new java.util.HashMap<>(job);
        changed.put("requester", "b");
        assertFalse(PrivateJobOwner.mayCancel(owner, changed));
        assertFalse(PrivateJobOwner.mayCancel(other, changed));
    }

    @Test
    void absentScopeOrOwnerFailsClosed() {
        assertFalse(PrivateJobOwner.mayRead(owner, Map.of("profiles", true)));
        assertFalse(PrivateJobOwner.mayRead(owner, Map.of("profiles", true, "scope", "draft")));
        assertFalse(PrivateJobOwner.mayCancel(owner, Map.of("profiles", true, "scope", "saved")));
    }

    @Test
    void savedJobStillRequiresRequesterToCancel() {
        Map<String, Object> saved = Map.of("jobType", "PROFILE_CHECK", "scope", "saved", "requester", "a");
        assertTrue(PrivateJobOwner.mayRead(other, saved));
        assertTrue(PrivateJobOwner.mayCancel(owner, saved));
        assertFalse(PrivateJobOwner.mayCancel(other, saved));
    }

    @Test
    void redactionLeavesTheStoredOwnerIntact() {
        assertEquals(Map.of("scope", "draft", "jobType", "PROFILE_CHECK"), PrivateJobOwner.withoutOwner(job));
        assertTrue(PrivateJobOwner.mayCancel(owner, job));
    }
}
