package self.research.ontology.common;

import org.semanticweb.HermiT.Configuration;
import org.semanticweb.owlapi.reasoner.OWLReasonerConfiguration;

public class LenientHermitReasonerFactory extends HermitReasonerFactory {

    @Override
    protected Configuration getProtegeConfiguration(OWLReasonerConfiguration config) {
        Configuration hermitConfig = config instanceof Configuration given
                ? given.clone()
                : super.getProtegeConfiguration(config);
        hermitConfig.ignoreUnsupportedDatatypes = true;
        return hermitConfig;
    }
}
