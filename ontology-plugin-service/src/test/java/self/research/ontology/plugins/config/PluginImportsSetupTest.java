package self.research.ontology.plugins.config;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import self.research.ontology.common.owl.OntologyImports;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PluginImportsSetupTest {

    private final ApplicationContextRunner service = new ApplicationContextRunner().withUserConfiguration(PluginImportsSetup.class);

    @AfterEach
    void restoreTheDefaults() {
        OntologyImports.configure(OntologyImports.Policy.defaults());
    }

    @Test
    void theAdministratorsListOfAllowedSitesAlsoAppliesToThisService() {
        service.withPropertyValues("ontocode.imports.allowed-hosts=onto.example.org")
                .run(context -> assertEquals(Set.of("onto.example.org"), OntologyImports.restrictedToHosts()));
    }

    @Test
    void withoutAListEveryPublicSiteIsAllowed() {
        service.run(context -> assertEquals(Set.of(), OntologyImports.restrictedToHosts()));
    }
}
