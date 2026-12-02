package self.research.ontology.owlEditor.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class OwnEmailUserIdFilter extends OncePerRequestFilter {

    static final String PARAMETER = "userId";

    private final boolean desktopMode;

    public OwnEmailUserIdFilter(@Value("${ontocode.desktop.mode:false}") boolean desktopMode) {
        this.desktopMode = desktopMode;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String claimed = request.getParameter(PARAMETER);
        String ownId = desktopMode || claimed == null || !claimed.contains("@") ? null : ownUserIdFor(request, claimed);
        chain.doFilter(ownId == null ? request : new UserIdParameter(request, ownId), response);
    }

    private static String ownUserIdFor(HttpServletRequest request, String claimed) {
        CallerIdentity caller = CallerIdentity.of(request);
        boolean ownEmail = caller.email() != null && caller.email().trim().equalsIgnoreCase(claimed.trim());
        return ownEmail && caller.userId() != null && !caller.userId().isBlank() ? caller.userId() : null;
    }

    private static final class UserIdParameter extends HttpServletRequestWrapper {

        private final String userId;

        UserIdParameter(HttpServletRequest request, String userId) {
            super(request);
            this.userId = userId;
        }

        @Override
        public String getParameter(String name) {
            return PARAMETER.equals(name) ? userId : super.getParameter(name);
        }

        @Override
        public String[] getParameterValues(String name) {
            return PARAMETER.equals(name) ? new String[] {userId} : super.getParameterValues(name);
        }

        @Override
        public Map<String, String[]> getParameterMap() {
            Map<String, String[]> parameters = new LinkedHashMap<>(super.getParameterMap());
            parameters.put(PARAMETER, new String[] {userId});
            return Collections.unmodifiableMap(parameters);
        }
    }
}
