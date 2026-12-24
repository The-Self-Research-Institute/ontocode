package self.research.ontology.swrl.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import self.research.ontology.common.FullPrecisionRequest;

import java.io.IOException;

@Component
public class FullPrecisionFilter extends OncePerRequestFilter {

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        boolean on = FullPrecisionRequest.isOn(request.getParameter(FullPrecisionRequest.PARAMETER))
                || FullPrecisionRequest.isOn(request.getHeader(FullPrecisionRequest.HEADER));
        FullPrecisionRequest.set(on);
        try {
            chain.doFilter(request, response);
        } finally {
            FullPrecisionRequest.clear();
        }
    }
}
