package self.research.ontology.auth.controller;

import self.research.ontology.auth.model.Workspace.WorkspaceRole;

import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;

final class InvitableRole {

    static final String INVALID = "Invalid role. Must be ADMIN, MEMBER, or VIEWER";
    static final String UNUSABLE = "This invitation can't be used any more. Please ask for a new one.";

    private InvitableRole() {
    }

    static Optional<WorkspaceRole> of(String requested) {
        if (requested == null) {
            return Optional.empty();
        }
        String name = requested.trim().toUpperCase(Locale.ROOT);
        return Arrays.stream(WorkspaceRole.values())
                .filter(role -> role != WorkspaceRole.OWNER && role.name().equals(name))
                .findFirst();
    }
}
