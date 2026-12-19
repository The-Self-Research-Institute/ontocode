package self.research.ontology.auth.config;

import self.research.ontology.common.SessionJwt.Claims;
import self.research.ontology.common.SessionJwt;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

@Slf4j
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {
    @org.springframework.beans.factory.annotation.Autowired
    private self.research.ontology.common.db.LoginSessions sessions;


    @Value("${jwt.secret}")
    private String jwtSecret;

    @Value("${ontocode.desktop.mode:false}")
    private boolean desktopMode;

    @Value("${ontocode.desktop.user.email:local@ontocode.desktop}")
    private String desktopUserEmail;

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String uri = request.getRequestURI();
        return uri.startsWith("/actuator/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {

        if (desktopMode) {
            if (SecurityContextHolder.getContext().getAuthentication() == null) {
                var auth = new UsernamePasswordAuthenticationToken(
                    desktopUserEmail, null,
                    List.of(new SimpleGrantedAuthority("ROLE_USER")));
                SecurityContextHolder.getContext().setAuthentication(auth);
            }
            filterChain.doFilter(request, response);
            return;
        }

        String authHeader = request.getHeader("Authorization");

        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7);

            try {
                Claims claims = SessionJwt.verify(token, SessionJwt.key(jwtSecret));
                if (sessions != null) {
                    claims.resolve(sessions::access);
                }

                Object emailObj = claims.get("email");
                String emailClaim = emailObj instanceof String ? (String) emailObj : null;
                String username = (emailClaim != null && !emailClaim.isBlank()) ? emailClaim : claims.getSubject();

                if (username != null && SecurityContextHolder.getContext().getAuthentication() == null) {
                    List<SimpleGrantedAuthority> authorities = new ArrayList<>();
                    Object rolesClaim = claims.get("roles");
                    if (rolesClaim instanceof List<?> roleList) {
                        roleList.stream()
                                .filter(r -> r instanceof String)
                                .map(r -> new SimpleGrantedAuthority((String) r))
                                .forEach(authorities::add);
                    }
                    UserDetails userDetails = User.builder()
                        .username(username)
                        .password("")
                        .authorities(authorities)
                        .build();

                    UsernamePasswordAuthenticationToken authentication =
                        new UsernamePasswordAuthenticationToken(userDetails, null, userDetails.getAuthorities());

                    SecurityContextHolder.getContext().setAuthentication(authentication);
                }
            } catch (Exception e) {
                log.debug("Bearer authentication rejected");
            }
        }

        filterChain.doFilter(request, response);
    }
}
