package self.research.ontology.owlEditor.config;

import self.research.ontology.common.SessionJwt;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import self.research.ontology.owlEditor.service.RequestActor;
import self.research.ontology.owlEditor.util.JwtIdentityExtractor;

import java.util.Arrays;
import java.util.Set;

@Component
public class EditorIdentityConfig {
    @org.springframework.beans.factory.annotation.Autowired
    private self.research.ontology.common.db.LoginSessions sessions;


    private static final Logger log = LoggerFactory.getLogger(EditorIdentityConfig.class);
    private static final Set<String> DEPLOYED_PROFILES = Set.of("docker", "production", "prod");

    private final Environment environment;

    @Value("${jwt.secret:}")
    private String jwtSecret;

    @Value("${ontocode.editor.require-jwt:false}")
    private boolean requireJwt;

    @Value("${ontocode.desktop.mode:false}")
    private boolean desktopMode;

    @Value("${ontocode.desktop.launch-key:}")
    private String desktopLaunchKey;

    public EditorIdentityConfig(Environment environment) {
        this.environment = environment;
    }

    @PostConstruct
    void configure() {
        RequestActor.useDesktopIdentity(desktopMode);
        if (desktopMode) {
            if (desktopLaunchKey == null || desktopLaunchKey.isBlank()) {
                log.warn("[Security] No desktop launch key was provided, so Code View AI only accepts signed-in "
                        + "requests in this run.");
            }
            JwtIdentityExtractor.trustDesktopLaunchKey(desktopLaunchKey);
            return;
        }
        boolean deployed = Arrays.stream(environment.getActiveProfiles()).anyMatch(DEPLOYED_PROFILES::contains);
        if (jwtSecret == null || jwtSecret.isBlank()) {
            if (deployed || requireJwt) {
                throw new IllegalStateException("jwt.secret must be set: without it no request identity or project "
                        + "access can be verified. Set JWT_SECRET for the editor service.");
            }
            log.warn("[Security] jwt.secret is not set; request identities are not verified. Use this only for "
                    + "local development.");
            return;
        }
        if (deployed && sessions == null) {
            throw new IllegalStateException("The login session store is missing: without it the editor would accept "
                    + "any validly signed token. Check the PostgreSQL connection.");
        }
        JwtIdentityExtractor.requireSignature(SessionJwt.key(jwtSecret));
        JwtIdentityExtractor.useSessions(sessions);
        if (!requireJwt) {
            log.warn("[Security] ontocode.editor.require-jwt=false: requests without a token are allowed. Tokens "
                    + "that are sent are still verified and checked for project access.");
        }
    }
}
