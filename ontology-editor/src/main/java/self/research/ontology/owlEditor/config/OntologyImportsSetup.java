package self.research.ontology.owlEditor.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import self.research.ontology.common.owl.OntologyImports;

import java.nio.file.Path;

@Configuration
public class OntologyImportsSetup {

    public OntologyImportsSetup(@Value("${ontocode.imports.allowed-hosts:}") String allowedHosts,
                                @Value("${ontocode.imports.any-host:false}") boolean anyHost,
                                @Value("${ontocode.imports.allow-internal:false}") boolean allowInternal,
                                @Value("${ontocode.imports.allow-local-files:false}") boolean allowLocalFiles,
                                @Value("${ontocode.imports.max-concurrent-downloads:4}") int maxConcurrentDownloads,
                                @Value("${ontocode.imports.cache-dir:}") String cacheDir) {
        OntologyImports.configure(OntologyImports.Policy.of(allowedHosts, anyHost, allowInternal, allowLocalFiles,
                maxConcurrentDownloads, cacheDir == null || cacheDir.isBlank() ? null : Path.of(cacheDir)));
    }
}
