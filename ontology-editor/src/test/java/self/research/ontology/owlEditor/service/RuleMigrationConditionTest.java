package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class RuleMigrationConditionTest {

    private final ApplicationContextRunner context = new ApplicationContextRunner()
            .withUserConfiguration(RuleMigrationService.class)
            .withBean(SwrlRuleClient.class, () -> mock(SwrlRuleClient.class))
            .withBean(RuleService.class, () -> mock(RuleService.class))
            .withBean(ProjectWriteLockRegistry.class, ProjectWriteLockRegistry::new);

    @Test
    void migrationIsEnabledByDefault() {
        context.run(application -> assertThat(application).hasSingleBean(RuleMigrationService.class));
    }

    @Test
    void sandboxCanDisableAutomaticMigration() {
        context.withPropertyValues("ontocode.demo.rule-migration-enabled=false")
                .run(application -> assertThat(application).doesNotHaveBean(RuleMigrationService.class));
    }
}
