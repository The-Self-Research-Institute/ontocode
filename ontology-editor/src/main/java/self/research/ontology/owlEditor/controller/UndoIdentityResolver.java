package self.research.ontology.owlEditor.controller;

import jakarta.servlet.http.HttpServletRequest;
import self.research.ontology.owlEditor.config.JwtClaimUtils;
import self.research.ontology.owlEditor.service.UserUndoService.Identity;
import self.research.ontology.owlEditor.util.JwtIdentityExtractor;

import java.util.Map;

final class UndoIdentityResolver {

    private UndoIdentityResolver() {
    }

    private static String[] with(String[] values, String extra) {
        String[] all = java.util.Arrays.copyOf(values, values.length + 1);
        all[values.length] = extra;
        return all;
    }

    static Identity resolve(RollbackRequestSupport support, HttpServletRequest request, Map<String, Object> body) {
        String verified = JwtIdentityExtractor.extractEmail(request).orElse(null);
        if (verified != null) {
            String[] claims = JwtClaimUtils.extractIdentityClaims(request.getHeader("Authorization"));
            String primary = claims.length > 0 && claims[0] != null && !claims[0].isBlank() ? claims[0] : verified;
            String[] aliases = with(claims, verified);
            return Identity.of(primary, support.isDesktop() ? with(aliases, JwtIdentityExtractor.DESKTOP_USER) : aliases);
        }
        if (JwtIdentityExtractor.signatureRequired()) {
            return null;
        }
        return Identity.of(support.actor(request, body).userId());
    }
}
