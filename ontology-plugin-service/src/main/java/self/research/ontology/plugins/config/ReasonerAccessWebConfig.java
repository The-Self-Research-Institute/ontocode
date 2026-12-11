package self.research.ontology.plugins.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class ReasonerAccessWebConfig implements WebMvcConfigurer {

    private final ProjectAccessGuard projectAccessGuard;

    public ReasonerAccessWebConfig(ProjectAccessGuard projectAccessGuard) {
        this.projectAccessGuard = projectAccessGuard;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(projectAccessGuard).addPathPatterns("/api/reasoner/**");
    }
}
