<img src="docs/ontocode-logo.png" alt="OntoCode Studio" width="200" />

# OntoCode Studio — Ontology Editing Platform

A **microservices-based ontology editing platform** with **web, desktop, and VS Code** editors for ontology authoring, visualization, reasoning, and collaboration.

[![Report a bug](https://img.shields.io/badge/Report%20a%20bug-d73a4a)](https://ontocode.selfresearch.org/report-bug) [![Request a feature](https://img.shields.io/badge/Request%20a%20feature-0e8a16)](https://ontocode.selfresearch.org/request-feature) [![Sponsor](https://img.shields.io/badge/Sponsor-%E2%9D%A4-red)](https://github.com/sponsors/The-Self-Research-Institute) [![Donate](https://img.shields.io/badge/Donate-selfresearch.org-blueviolet)](https://selfresearch.org/donate) [![VS Code Marketplace](https://img.shields.io/badge/VS%20Code-Marketplace-blue?logo=visualstudiocode)](https://marketplace.visualstudio.com/items?itemName=SelfResearchInstitute.ontocode-studio)

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
  - [Multi-Format Code Editor](#multi-format-code-editor)
  - [Reasoner Engine](#reasoner-engine)
  - [Plugin System](#plugin-system)
  - [Collaboration](#collaboration)
  - [Project Management](#project-management)
  - [Import and Export](#import-and-export)
  - [Citation Management](#citation-management)
  - [Queue Management](#queue-management)
  - [OpenProject Integration](#openproject-integration)
  - [Built-in User Guide](#built-in-user-guide)
- [Architecture](#architecture)
- [Quick Start](#quick-start)
- [Local Development Setup](#local-development-setup)
  - [Backend Services](#1-backend-services)
  - [Web Editor (VS Code Extension)](#2-web-editor-vs-code-extension)
- [Project Structure](#project-structure)
- [Build Commands](#build-commands)
- [Dependencies](#dependencies)
- [Contributing](#contributing)
- [Citation](#citation)
- [License](#license)

---

## Overview

OntoCode provides a modular environment for **building, editing, managing, and collaborating** on OWL ontologies. It consists of multiple Java services, a rule management service for SWRL, a plugin system with graph visualization, and a React-based editor available on the web, on desktop, and inside VS Code.

---

## Features

### Multi-Format Code Editor

Edit ontologies in **6 serialization formats** with real-time synchronization:

| Format                | Description                               |
| --------------------- | ----------------------------------------- |
| **Turtle**            | Compact, human-readable RDF syntax        |
| **RDF/XML**           | Standard XML-based RDF serialization      |
| **N-Triples**         | Line-based, plain-text RDF format         |
| **OWL/XML**           | XML syntax for OWL ontologies             |
| **Manchester Syntax** | User-friendly OWL class expression syntax |
| **Functional Syntax** | Compact OWL functional-style syntax       |

- **Cross-format sync**: Edit in one format, save, and all other formats reflect the changes automatically
- **Syntax highlighting**: Format-specific color coding for prefixes, URIs, literals, and keywords
- **View/Edit toggle**: Switch between read-only and editable modes
- **Clickable DOI hyperlinks**: Embedded citations with clickable links across all formats

### Reasoner Engine

Run OWL reasoning directly from the editor with support for:

- **HermiT** (default) — Full OWL 2 DL reasoning
- **ELK** — Optimized for OWL 2 EL ontologies
- **Structural Reasoner** — Lightweight structural checks
- **JFact** — Available through the reasoner worker

**Capabilities:**

- Classification with inferred hierarchy
- Consistency checking
- Unsatisfiable class detection
- Equivalent class grouping
- Auto-sync mode (re-runs reasoning 2 seconds after edits)
- Statistics dashboard: classes, properties, data properties, individuals

### Plugin System

Extensible architecture with plugins for:

1. **Graph View Plugin** — D3.js force-directed visualization with VOWL notation
   - Viewport virtualization and level-of-detail rendering for larger graphs
   - Hierarchical, radial, and circular layouts
   - Smart search with path visualization
   - Export to SVG, PNG, OWL, RDF, JSON-LD, GraphML, Cypher
   - Minimap and fish-eye lens zoom

2. **SWRL Editor Plugin** — Visual rule editor with syntax validation and execution
   - Dynamic template generation from ontology schema
   - Classification rules, string matching, property chains, math operations
   - SQWRL query support (SELECT, aggregate functions)

3. **Fuzzy Ontology Plugin** — Fuzzy membership functions and degree-based inference
4. **SPARQL Query Plugin** — Query ontologies using SPARQL
5. **Spreadsheet Import Plugin** — Import tabular data into ontologies

Plugins can be installed and managed through the plugin system.

### Collaboration

- **Workspace model**: Role-based access control (Owner, Admin, Member, Viewer)
- **Member invitations**: Email-based invitations with 7-day expiry
- **Project sharing**: Share with all workspace members or specific individuals
- **Real-time sync**: STOMP WebSocket-based live updates
- **Change approval workflow**: Approve, reject, or comment on edits
- **Conflict resolution**: Built-in detection and manual resolution UI

### Project Management

- **Project Dashboard**: Create, list, and manage projects with descriptions
- **Project Library**: Grid/list views of project files with search and filtering
- **File management**: Upload, download, and delete project files
- **Access control**: Per-project roles (Owner, Admin, Member, Viewer)

### Import and Export

- **Import**: OWL Functional, Manchester, RDF/XML, Turtle, N-Triples, OWL/XML
  - Automatic format conversion for Fuseki compatibility
  - Streaming import for large files (100MB+)
  - Batch optimization: 10k triples per transaction
- **Export**: One-click download in any of the 6 supported formats
- **Queue system**: FIFO processing with position tracking and estimated wait times

### Citation Management

Two methods to manage citations:

1. **Citation library** — Pull citations from your connected reference library
2. **Manual Entry** — Add citations with title, author, year, and optional DOI/URL

OntoCode automatically formats and inserts citations into the ontology file and appends metadata to `CITATION.cff`, `CITATIONS.md`, and `references.bib`.

### Queue Management

- FIFO fair processing with position tracking
- Estimated wait time calculation
- Real-time WebSocket notifications for queue status
- Max 1 concurrent import to prevent Fuseki conflicts

### OpenProject Integration

- **Bug reporting**: Help > Report Issue creates OpenProject work packages automatically
- **API key authentication**: Secure connection via OpenProject API keys
- **Connection testing**: Built-in validation endpoint

### Built-in User Guide

Interactive guide accessible from the editor covering 9 sections: workspace creation, member invitations, accepting invitations, project creation, member assignment, file creation, collaboration, issue reporting, and code view usage. Each section includes positive cases, negative cases, and recommendations.

---

## Architecture

| Service               | Description                              | Port    |
| --------------------- | ---------------------------------------- | ------- |
| **Gateway**           | API Gateway for routing requests         | `80`    |
| **Auth**              | Authentication and user management       | `8086`  |
| **OWL Editor**        | Core ontology editing and operations     | `8083`  |
| **SWRL Service**      | SWRL rules engine                        | `8084`  |
| **Plugin Service**    | Plugin management and execution          | `8087`  |
| **Reasoner Worker**   | Isolated ontology reasoning              | `8088`  |
| **Fuseki**            | RDF triple store (Apache Jena Fuseki)    | `3030`  |
| **PostgreSQL**        | Metadata, history, users and workspaces  | `5432`  |
| **Web App**           | Browser-based editor UI                  | `3000`  |
| **VS Code Extension** | Desktop editor client                    | —       |

Fuseki stores ontology triples in project, draft, and history graphs. PostgreSQL stores application data such as users, projects, and change history; uploaded files use blob storage. The reasoner worker is a separate service and is not included in the default Compose file.

---

## Quick Start

For a local stack, install Docker with Compose and clone this repository:

1. Copy `.env.example` to `.env`.
2. Set `POSTGRES_PASSWORD`, `JWT_SECRET`, and `FUSEKI_ADMIN_PASSWORD` in `.env`. The JWT secret must be valid Base64 encoding at least 32 bytes. Keep these values private and do not commit `.env`.
3. From the repository root, run:

   ```sh
   docker compose up -d
   ```

4. Open [http://localhost:3000](http://localhost:3000). Stop the services with `docker compose stop`.

The Compose configuration uses published service images and builds Fuseki locally. See [PostgreSQL deployment notes](docs/postgres-deployment.md) before upgrading an existing database or deploying beyond local development.

The desktop app lives in [electron-app](electron-app/); see the [desktop PostgreSQL notes](docs/postgres-desktop-notes.md).

---

## Local Development Setup

### 1. Backend Services

#### Prerequisites

- **JDK 27**
- **Maven 3.9+**
- **PostgreSQL** and **Apache Jena Fuseki**

After preparing `.env` as described above, start the databases:

```sh
docker compose up -d postgres fuseki
```

The Compose configuration sets up the `ontocode` Fuseki dataset at http://localhost:3030. Services running outside Docker need the database and Fuseki settings from `.env.example` configured in their environment.

#### Build and Test

```sh
mvn -pl ontology-editor -am test
```

---

### 2. Web Editor (VS Code Extension)

With Node.js 26 LTS installed, install and build the extension and webview:

```sh
cd ontology-vscode-extension
npm ci
npm run compile
cd webview-src
npm ci
npm run typecheck
npm test
npm run build
```

The extension source is in [ontology-vscode-extension/src](ontology-vscode-extension/src/); the React UI is in [webview-src](ontology-vscode-extension/webview-src/).

---

## Project Structure

```
ontocode/
├── ontology-gateway/              # API Gateway
├── ontology-auth/                 # Authentication service
├── ontology-editor/               # OWL editing service
├── ontology-swrl/                 # SWRL rules engine
├── ontology-plugin-service/       # Plugin management service
├── ontology-reasoner-worker/      # Isolated reasoning
├── shared/                        # Shared libraries
│   ├── common-models/
│   ├── common-utils/
│   └── common-db/
├── ontology-vscode-extension/     # VS Code extension
│   └── webview-src/               # React-based web editor UI
├── electron-app/                  # Desktop client
├── docker-compose.yml             # Docker orchestration
├── Dockerfile.*                   # Service-specific Dockerfiles
└── *.bat / *.sh / *.ps1           # Installation and build scripts
```

---

## Build Commands

```bash
# Build all backend services
mvn clean install

# Build the editor and its shared modules
mvn -pl ontology-editor -am package

# Build webview UI (from the repository root)
cd ontology-vscode-extension/webview-src
npm run build

# Bundle VS Code extension (from the repository root)
cd ../..
cd ontology-vscode-extension
npm run bundle:extension
```

---

## W3C Tests

OntoCode runs the official W3C test suites for RDF, SPARQL syntax, SHACL and OWL 2. See the [results and known differences](conformance/README.md).

---

## Checking a Build

The same commit should always give the same files. You need Git, Python 3.12 or newer, JDK 27, Maven and Node.js 26:

```sh
python scripts/check_reproducible.py
```

It builds the current commit twice in two temporary folders and compares the service jars, the desktop backend jar, the plugins, the web app and the VS Code extension. Use `--parts java` to check one part, or `--sums sums.txt` to save the SHA-256 checksums and compare them with a build from another machine. Use the same JDK, Maven and Node.js versions on both machines.

The times stored in the jars come from `project.build.outputTimestamp` in `pom.xml`, `ontology-plugin-service/pom.xml` and `ontology-desktop/pom.xml`. Update all three together for each release.

`Dockerfile.webapp` needs `ontology-vscode-extension/webview-src/.env.production`. Copy `.env.vscode-prod` in the same folder to that name and set your own server addresses.

Signed desktop installers and Docker images are not covered: signatures are unique to each build, and system packages inside the images can change.

---

## Dependencies

- **Java 27**
- **Maven 3.9+**
- **Node.js 26 LTS** for frontend development
- **PostgreSQL**
- **Apache Jena Fuseki**
- **Docker** (for containerized deployment)
- **VS Code** (for extension development)

---

## Contributing

Contributions are welcome. Fork the repository, create a feature branch, and submit a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md) for the process and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community standards.

Report bugs and request features in [GitHub Issues](https://github.com/The-Self-Research-Institute/ontocode/issues), or from the app with Help → Report Issue.

Found a security issue? See [SECURITY.md](SECURITY.md) instead of opening a public issue.

---

## Citation

If you use this software in your research, please cite it:

```bibtex
@software{ontocode_2025,
  author = {{OntoCode Team}},
  title = {OntoCode Ontology Platform},
  version = {1.0.0},
  date = {2025-12-23},
  url = {https://github.com/The-Self-Research-Institute/ontocode}
}
```

See also [CITATION.cff](CITATION.cff).

---

## License

[MIT License](LICENSE)
