package self.research.ontology.owlEditor.service;

import java.util.UUID;

public final class InstanceStamp {

    public static final String ID = UUID.randomUUID().toString();

    private InstanceStamp() {
    }

    public static String draftVersion(long graphVersion, long writeStamp) {
        return ID + ":" + graphVersion + "." + writeStamp;
    }
}
