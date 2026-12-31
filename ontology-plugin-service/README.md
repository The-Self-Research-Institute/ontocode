# Ontology Plugin Service

The plugin service provides OntoCode's plugin marketplace API and reasoner endpoints. It stores plugin metadata in PostgreSQL and plugin bundles in the configured file store.

## Requirements

- Java 27 and Maven 3.9+
- PostgreSQL
- The editor service for operations that need ontology data

The service listens on port 8087 by default. See the [project README](../README.md#local-development-setup) for local database and service setup.

Configuration is in [application.properties](src/main/resources/application.properties). Important environment variables include `ONTOCODE_DB_URL`, `ONTOCODE_DB_USER`, `ONTOCODE_DB_PASSWORD`, `ONTOCODE_BLOBS_DIR`, `JWT_SECRET`, and `ONTOLOGY_EDITOR_URL`. The JWT secret must match the one used by the authentication service.

## API

The plugin API includes:

```text
GET  /api/plugins
GET  /api/plugins/search?query=...
GET  /api/plugins/{pluginId}
GET  /api/plugins/{pluginId}/versions
GET  /api/plugins/{pluginId}/download
POST /api/plugins
```

Publishing needs an administrator account and a multipart request containing `metadata` and `vsixFile`. Other accounts get a 403. The service also exposes reasoner operations under `/api/reasoner` and a health endpoint at `/actuator/health`.

## Build and test

From the repository root:

```bash
mvn -pl ontology-plugin-service -am test
```

See the [contribution guide](../CONTRIBUTING.md) for the pull request process.
