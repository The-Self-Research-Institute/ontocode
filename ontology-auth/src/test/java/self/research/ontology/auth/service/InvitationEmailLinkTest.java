package self.research.ontology.auth.service;

import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.auth.model.Invitation;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class InvitationEmailLinkTest {

    @Test
    void theVsCodeButtonOpensOurExtension() throws Exception {
        MimeMessage message = new MimeMessage((Session) null);
        JavaMailSender sender = mock(JavaMailSender.class);
        when(sender.createMimeMessage()).thenReturn(message);
        EmailService service = new EmailService();
        ReflectionTestUtils.setField(service, "mailSender", sender);
        ReflectionTestUtils.setField(service, "baseUrl", "https://app.example.com");
        ReflectionTestUtils.setField(service, "fromEmail", "no-reply@example.com");
        Invitation invitation = new Invitation();
        invitation.setInvitationToken("token-12345");
        invitation.setInviteeEmail("new@example.com");
        invitation.setInvitedBy("owner");
        invitation.setInvitedByEmail("owner@example.com");
        invitation.setWorkspaceName("Team");
        invitation.setRole("MEMBER");

        service.sendInvitationEmail(invitation);

        message.saveChanges();
        String html = text(message.getContent());
        assertTrue(html.contains("href=\"vscode://SelfResearchInstitute.ontocode-studio/invite?token=token-12345\""));
        assertFalse(html.contains("self.ontocode-extension"));
    }

    private static String text(Object content) throws Exception {
        if (content instanceof jakarta.mail.Multipart parts) {
            StringBuilder all = new StringBuilder();
            for (int i = 0; i < parts.getCount(); i++) {
                all.append(text(parts.getBodyPart(i).getContent()));
            }
            return all.toString();
        }
        return String.valueOf(content);
    }

    @Test
    void theNameInTheLinkIsTheNameOfTheExtensionWeShip() throws Exception {
        String manifest = Files.readString(Path.of("..", "ontology-vscode-extension", "package.json"));
        String name = manifest.replaceAll("(?s)^.*?\"name\"\\s*:\\s*\"([^\"]+)\".*$", "$1");
        String publisher = manifest.replaceAll("(?s)^.*?\"publisher\"\\s*:\\s*\"([^\"]+)\".*$", "$1");
        assertEquals("vscode://" + publisher + "." + name + "/invite?token=t", VsCodeInvitationLink.of("t"));
    }
}
