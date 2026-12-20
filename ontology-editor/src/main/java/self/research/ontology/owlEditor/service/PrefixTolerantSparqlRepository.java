package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.http.client.SPARQLProtocolSession;
import org.eclipse.rdf4j.repository.sparql.SPARQLRepository;
import org.eclipse.rdf4j.rio.ParserConfig;
import org.eclipse.rdf4j.rio.helpers.BasicParserSettings;

class PrefixTolerantSparqlRepository extends SPARQLRepository {

    PrefixTolerantSparqlRepository(String queryEndpointUrl, String updateEndpointUrl) {
        super(queryEndpointUrl, updateEndpointUrl);
    }

    PrefixTolerantSparqlRepository(String queryEndpointUrl) {
        super(queryEndpointUrl);
    }

    static ParserConfig tolerantConfig() {
        ParserConfig config = new ParserConfig();
        config.set(BasicParserSettings.VERIFY_URI_SYNTAX, false);
        config.addNonFatalError(BasicParserSettings.VERIFY_URI_SYNTAX);
        return config;
    }

    @Override
    protected SPARQLProtocolSession createSPARQLProtocolSession() {
        SPARQLProtocolSession session = super.createSPARQLProtocolSession();
        session.setParserConfig(tolerantConfig());
        return session;
    }

    @Override
    protected SPARQLProtocolSession createHTTPClient() {
        SPARQLProtocolSession session = super.createHTTPClient();
        session.setParserConfig(tolerantConfig());
        return session;
    }
}
