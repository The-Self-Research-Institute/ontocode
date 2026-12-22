package self.research.ontology.reasoner.service;

import org.semanticweb.HermiT.Configuration;
import org.semanticweb.owlapi.reasoner.OWLReasonerConfiguration;
import self.research.ontology.common.HermitReasonerFactory;

final class LenientHermitReasonerFactory extends HermitReasonerFactory {

    @Override
    protected Configuration getProtegeConfiguration(OWLReasonerConfiguration config) {
        Configuration hermitConfig = config instanceof Configuration given
                ? given.clone()
                : super.getProtegeConfiguration(config);
        hermitConfig.ignoreUnsupportedDatatypes = true;
        return hermitConfig;
    }
}
