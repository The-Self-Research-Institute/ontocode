package self.research.ontology.owlEditor.service;

import java.util.LinkedHashMap;
import java.util.Map;

public final class PrivateJobOwner {

    public static final String FIELD = "privateOwner";

    private PrivateJobOwner() {
    }

    public static boolean isProfileJob(Map<String, Object> body) {
        return body != null && ("PROFILE_CHECK".equals(body.get("jobType")) || body.containsKey("profiles"));
    }

    public static boolean mayRead(JobAccess.Caller caller, Map<String, Object> body) {
        if (caller.localDesktop() || !isProfileJob(body)) {
            return true;
        }
        Object scope = body.get("scope");
        return "saved".equals(scope) || ("draft".equals(scope) && ownedBy(caller, body.get(FIELD)));
    }

    public static boolean mayCancel(JobAccess.Caller caller, Map<String, Object> body) {
        if (caller.localDesktop() || !isProfileJob(body)) {
            return true;
        }
        Object requester = body.get("requester");
        return mayRead(caller, body) && requester != null && ownedBy(caller, requester);
    }

    private static boolean ownedBy(JobAccess.Caller caller, Object owner) {
        if (owner == null || owner.toString().isBlank()) {
            return false;
        }
        String text = owner.toString();
        return text.equals(caller.userId()) || (caller.email() != null && text.equalsIgnoreCase(caller.email()));
    }

    public static Map<String, Object> withoutOwner(Map<String, Object> body) {
        if (body == null || !(body.containsKey(FIELD) || body.containsKey("requester"))) {
            return body;
        }
        Map<String, Object> copy = new LinkedHashMap<>(body);
        copy.remove(FIELD);
        copy.remove("requester");
        return copy;
    }
}
