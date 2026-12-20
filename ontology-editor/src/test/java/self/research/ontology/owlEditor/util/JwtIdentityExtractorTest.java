package self.research.ontology.owlEditor.util;

import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.JWT;
import self.research.ontology.owlEditor.TestKeys;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;

class JwtIdentityExtractorTest {

    private final SecretKey key = TestKeys.fresh();

    @BeforeEach
    @AfterEach
    void resetSignatureKey() {
        JwtIdentityExtractor.requireSignature(null);
        JwtIdentityExtractor.trustDesktopLaunchKey(null);
    }

    private static MockHttpServletRequest withLaunchKey(String key) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(JwtIdentityExtractor.DESKTOP_LAUNCH_KEY_HEADER, key);
        return request;
    }

    private static MockHttpServletRequest withToken(String token) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + token);
        return request;
    }

    private static String unsigned(String json) {
        Base64.Encoder encoder = Base64.getUrlEncoder().withoutPadding();
        return encoder.encodeToString("{\"alg\":\"none\"}".getBytes(StandardCharsets.UTF_8)) + "."
                + encoder.encodeToString(json.getBytes(StandardCharsets.UTF_8)) + ".";
    }

    @Test
    void signedTokenGivesItsEmailWhenSignaturesAreRequired() {
        JwtIdentityExtractor.requireSignature(key);
        String token = JWT.create().withSubject("u@x.com").withClaim("email", "u@x.com").sign(Algorithm.HMAC256(key.getEncoded()));

        assertEquals(Optional.of("u@x.com"), JwtIdentityExtractor.extractEmail(withToken(token)));
    }

    @Test
    void forgedOrUnsignedTokensAreRejectedWhenSignaturesAreRequired() {
        JwtIdentityExtractor.requireSignature(key);
        String forged = JWT.create().withClaim("email", "victim@x.com").sign(Algorithm.HMAC256(TestKeys.fresh().getEncoded()));

        assertEquals(Optional.empty(), JwtIdentityExtractor.extractEmail(withToken(forged)));
        assertEquals(Optional.empty(), JwtIdentityExtractor.extractEmail(withToken(unsigned("{\"email\":\"victim@x.com\"}"))));
    }

    @Test
    void withoutASecretTheEmailIsReadWithoutVerification() {
        assertEquals(Optional.of("dev@x.com"),
                JwtIdentityExtractor.extractEmail(withToken(unsigned("{\"email\":\"dev@x.com\"}"))));
    }

    @Test
    void missingHeaderGivesNoIdentity() {
        assertEquals(Optional.empty(), JwtIdentityExtractor.extractEmail(new MockHttpServletRequest()));
    }

    @Test
    void theDesktopLaunchKeyIdentifiesTheLocalDesktopUserWithoutSigningIn() {
        JwtIdentityExtractor.trustDesktopLaunchKey("launch-key-123");

        assertEquals(Optional.of(JwtIdentityExtractor.DESKTOP_USER),
                JwtIdentityExtractor.extractEmail(withLaunchKey("launch-key-123")));
    }

    @Test
    void aWrongOrMissingLaunchKeyGivesNoIdentity() {
        JwtIdentityExtractor.trustDesktopLaunchKey("launch-key-123");

        assertEquals(Optional.empty(), JwtIdentityExtractor.extractEmail(withLaunchKey("guessed-key")));
        assertEquals(Optional.empty(), JwtIdentityExtractor.extractEmail(new MockHttpServletRequest()));
    }

    @Test
    void theLaunchKeyHeaderIsIgnoredWhenNoKeyIsTrusted() {
        assertEquals(Optional.empty(), JwtIdentityExtractor.extractEmail(withLaunchKey("anything")));
    }

    @Test
    void aSignedInTokenStillTakesPriorityOverTheLaunchKey() {
        JwtIdentityExtractor.trustDesktopLaunchKey("launch-key-123");
        MockHttpServletRequest request = withToken(unsigned("{\"email\":\"dev@x.com\"}"));
        request.addHeader(JwtIdentityExtractor.DESKTOP_LAUNCH_KEY_HEADER, "launch-key-123");

        assertEquals(Optional.of("dev@x.com"), JwtIdentityExtractor.extractEmail(request));
    }
}
