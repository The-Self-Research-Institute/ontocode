package self.research.ontology.auth.service;

import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.util.Collection;

@Component
public class WorkspaceRefresh {
    private final WorkspaceBillingService billing;

    public WorkspaceRefresh(WorkspaceBillingService billing) {
        this.billing = billing;
    }

    public ResponseEntity<?> select(String workspaceId, String email,
                                    Collection<? extends GrantedAuthority> authorities) {
        SecurityContext previous = SecurityContextHolder.getContext();
        SecurityContext scoped = SecurityContextHolder.createEmptyContext();
        scoped.setAuthentication(new UsernamePasswordAuthenticationToken(email, null, authorities));
        try {
            SecurityContextHolder.setContext(scoped);
            return billing.selectWorkspace(workspaceId);
        } finally {
            SecurityContextHolder.setContext(previous);
        }
    }
}
