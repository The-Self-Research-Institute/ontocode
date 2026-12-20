package self.research.ontology.owlEditor.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import self.research.ontology.common.net.DesktopBrowserGuard;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Slf4j
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
@ConditionalOnProperty(name = "ontocode.desktop.mode", havingValue = "true")
public class DesktopBrowserGuardFilter extends OncePerRequestFilter {

    private final DesktopBrowserGuard guard;

    public DesktopBrowserGuardFilter(@Value("${ontocode.desktop.launch-key:}") String launchKey) {
        this.guard = new DesktopBrowserGuard(launchKey);
        if (!guard.enabled()) {
            log.warn("[Security] No desktop launch key was provided, so web pages open in a browser are not kept "
                    + "away from the local API in this run.");
        }
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (guard.allows(request.getMethod(), request.getRequestURI(), request::getHeader)) {
            chain.doFilter(request, response);
            return;
        }
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType("application/json");
        response.getOutputStream().write("{\"error\":\"Only the OntoCode window may use this local service.\"}"
                .getBytes(StandardCharsets.UTF_8));
    }
}
