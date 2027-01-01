package self.research.ontology.auth.service;

public final class VsCodeInvitationLink {

    private static final String EXTENSION = "vscode://SelfResearchInstitute.ontocode-studio";

    private VsCodeInvitationLink() {
    }

    public static String of(String token) {
        return EXTENSION + "/invite?token=" + token;
    }
}
