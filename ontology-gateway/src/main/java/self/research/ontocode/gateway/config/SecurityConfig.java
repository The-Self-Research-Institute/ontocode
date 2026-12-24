package self.research.ontocode.gateway.config;

import org.springframework.context.annotation.Bean;
import self.research.ontology.common.BrowserSessionPolicy;
import org.springframework.security.web.server.csrf.CookieServerCsrfTokenRepository;
import org.springframework.security.web.server.util.matcher.ServerWebExchangeMatcher.MatchResult;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.reactive.EnableWebFluxSecurity;
import org.springframework.security.config.web.server.ServerHttpSecurity;
import org.springframework.security.web.server.SecurityWebFilterChain;
import org.springframework.security.web.server.authentication.HttpStatusServerEntryPoint;

@Configuration
@EnableWebFluxSecurity
public class SecurityConfig {

    @Bean
    public SecurityWebFilterChain springSecurityFilterChain(ServerHttpSecurity http) {
        CookieServerCsrfTokenRepository tokens = new CookieServerCsrfTokenRepository();
        tokens.setCookieName(BrowserSessionPolicy.CSRF_COOKIE);
        tokens.setHeaderName(BrowserSessionPolicy.CSRF_HEADER);
        tokens.setCookieCustomizer(cookie -> cookie.path("/").httpOnly(true).sameSite("Strict"));
        http

                .cors(cors -> cors.disable())

                .csrf(csrf -> csrf.csrfTokenRepository(tokens).requireCsrfProtectionMatcher(exchange -> {
                    var request = exchange.getRequest();
                    return BrowserSessionPolicy.browserWrite(request.getMethod().name(), request.getPath().value(),
                            request.getHeaders()::getFirst) ? MatchResult.match() : MatchResult.notMatch();
                }))

                .exceptionHandling(exceptionHandling ->
                        exceptionHandling.authenticationEntryPoint(
                                new HttpStatusServerEntryPoint(HttpStatus.UNAUTHORIZED)
                        )
                )

                .authorizeExchange(exchanges -> exchanges
                        .anyExchange().permitAll()
                )

                .httpBasic(httpBasic -> httpBasic.disable())

                .formLogin(formLogin -> formLogin.disable())

                .logout(logout -> logout.disable());

        return http.build();
    }
}