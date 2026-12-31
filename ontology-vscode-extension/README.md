# 🧩 OntoCode Studio

**See the exact line where your ontology goes wrong, and fix it. Right inside VS Code, without an account.**

Open an OWL, RDF, Turtle or SHACL file and OntoCode Studio checks it on your own computer. It shows each problem in plain words and takes you to the line that causes it. This works for broken SHACL rules too. Many problems come with a fix you can undo. Your file is not uploaded.

Sign in when you want more: projects, SPARQL, AI assistance, change review and teamwork. The Free plan needs no credit card.
Part of the [OntoCode Studio platform](https://github.com/The-Self-Research-Institute/ontocode).

[![Report a bug](https://img.shields.io/badge/Report%20a%20bug-d73a4a)](https://ontocode.selfresearch.org/report-bug) [![Request a feature](https://img.shields.io/badge/Request%20a%20feature-0e8a16)](https://ontocode.selfresearch.org/request-feature) [![Changelog](https://img.shields.io/badge/Changelog-what's%20new-blue)](./CHANGELOG.md) [![Sponsor](https://img.shields.io/badge/Sponsor-%E2%9D%A4-red)](https://github.com/sponsors/The-Self-Research-Institute) [![Donate](https://img.shields.io/badge/Donate-selfresearch.org-blueviolet)](https://selfresearch.org/donate)

![OntoCode ontology graph visualization with AI insights](https://raw.githubusercontent.com/The-Self-Research-Institute/links/main/ontocode/gifs/graph-visualization.gif)

---

## ⚡ Get started in 60 seconds

1. Install the extension and open an ontology file.
2. Click the **OntoCode Studio** icon in the Activity Bar (the strip of icons on the left edge of VS Code). The check starts by itself. You can also click **Check this file**.
3. Click a problem to go to its line. Click **Fix…** to see what a repair would change, then decide. `Ctrl+Z` takes it back.

![Checking an ontology file in the VS Code sidebar, seeing why Morphine cannot have members, and fixing it](https://raw.githubusercontent.com/The-Self-Research-Institute/links/main/ontocode/gifs/check-and-fix.gif)

Nothing else to install: the checking part and its Java come with the extension.

### What it finds

- **Contradictions**, such as a medicine that is both prescription-only and over-the-counter, with the statements that clash
- **Broken SHACL rules**, grouped by cause, when a rule file lies in the same folder
- **Mistakes in SHACL rules**, such as a misspelled word that makes a rule check nothing
- **Missing or double labels**, unknown words and names that are described nowhere
- **What changed**: compare with an earlier Git version or with another file, and see what one of them lost

It does not run SWRL rules, and says so when a file has them.

### Ontologies in several files

When your file imports another one (`owl:imports`), keep a copy of that file in the same folder, or list it in a `catalog-v001.xml` as Protégé does. The check then reads both, and reports only the problems of the file you opened. If an imported file is not there, the check says so and leaves open what it cannot know. Nothing is fetched from the internet.

### Files it reads

| Kind | Endings | Check | Fix from the sidebar |
|------|---------|:-----:|:--------------------:|
| Turtle | `.ttl` `.turtle` `.shacl` | yes | yes |
| RDF/XML | `.owl` `.rdf` `.rdfs` | yes | yes |
| Other OWL files | `.owx` `.ofn` `.omn` `.obo` | yes | no, change the text yourself |
| Other RDF files | `.nt` `.nq` `.n3` `.trig` `.trix` `.jsonld` `.rj` | yes | no, change the text yourself |

SHACL rule files must be written in Turtle. A JSON-LD file that needs a context from the internet cannot be checked, because nothing is fetched.

### Create projects and work with others

Click **Full editor and sign-in (optional)** at the bottom of the sidebar, then **Open OntoCode Editor**. Prefer not to use VS Code? The [desktop app](https://ontocode.selfresearch.org/download) works offline with no sign-up, or open [ontocode.selfresearch.org](https://ontocode.selfresearch.org/login) in your browser.

---


## 🚀 Features

- **AI Code View assistant** — ask questions about your ontology, or let the AI propose edits in Code View (Turtle, RDF/XML, OWL/XML, Manchester, Functional). Review each change before it is applied. Works with your own OpenAI, Gemini or Claude key, or your organization's provider.
- **Undo and Redo** — `Ctrl+Z` to undo and `Ctrl+Y` or `Ctrl+Shift+Z` to redo (`Cmd+Z` and `Cmd+Shift+Z` on a Mac) reverse creating, deleting and renaming entities, axiom edits and more. In shared projects, Undo only reverses your own changes.
- **Ontology editing across formats** — the Code View editor reads *and writes* the same ontology as Turtle, RDF/XML, N-Triples, OWL/XML, Manchester, Functional, or JSON-LD. Switch formats and keep editing — it's not a one-way export.
- **SPARQL / DL Query Workbench** — run SPARQL queries against your active ontology and browse results as a table or JSON.
- **Change Assistant** — every edit is tracked as a reviewable change (drafts, saved, conflicts, timeline, rollback) with per-author attribution.
- **Built-in reasoner** — run HermiT (or other supported reasoners) for consistency checking, satisfiability, and inferred class hierarchies.
- **Graph visualization** — explore your ontology as a list, tree, network or VOWL drawing, also when it has thousands of classes, with AI-generated topic insights.
- **Real-time collaboration** — create workspaces, invite members with role-based access, and see collaborator presence live.
- **Citation insertion** — search your reference library and insert items as inline citations directly in `.owl`/`.ttl`/`.rdf`/`.n3` files from Code View — works the same in VS Code, the web app, and the desktop app.
- **Sci2Code editor integration** — the `Ctrl+Shift+C` / **Insert Citation** editor command is powered by [Sci2Code](https://github.com/The-Self-Research-Institute/Sci2Code-extension-for-vscode), inserting a citation at your cursor in any open file (VS Code only).
- **Plugin Marketplace** — install community and first-party plugins (SWRL Rule Editor, Fuzzy Ontology, additional graph visualizations, and more).
- **Desktop app** — an Electron-based desktop build for working outside VS Code.

---

## 🧭 New to VS Code?

- **Install:** open the Extensions view (`Ctrl+Shift+X`, or `Cmd+Shift+X` on a Mac), search for **OntoCode Studio** and click **Install**.
- **Find the icon:** it sits in the Activity Bar on the left. If the bar is hidden, choose **View → Appearance → Activity Bar**.
- **Command Palette:** press `Ctrl+Shift+P` (`Cmd+Shift+P` on a Mac) and type `OntoCode` to see every command.
- **Open an ontology file:** choose **File → Open File**, pick your `.owl`, `.ttl` or `.rdf` file, right-click inside it and choose **OntoCode Studio: Edit Ontology File**. The editor opens as a new tab next to your file.
- **Undo and redo:** `Ctrl+Z` to undo and `Ctrl+Y` or `Ctrl+Shift+Z` to redo (`Cmd+Z` and `Cmd+Shift+Z` on a Mac) work inside the OntoCode tab. If the change to undo was made in an earlier session, you are asked to confirm first.
- **Sign out:** run **OntoCode Studio: Logout** from the Command Palette.

---


## 💻 Download the desktop app

Prefer not to use VS Code? The desktop app is the same editor with its own built-in local backend. No VS Code and no setup needed. Downloads are several hundred MB. All options are on the [download page](https://ontocode.selfresearch.org/download).

| Your computer | Download | How to install |
|---------------|----------|----------------|
| Windows 10 or later (64-bit) | [Windows installer (.exe)](https://ontocodeapi.selfresearch.org/api/downloads/windows-x64) | Run the installer. |
| macOS, Apple silicon (M1 or later) | [macOS disk image (.dmg)](https://ontocodeapi.selfresearch.org/api/downloads/mac-arm64) | Open the .dmg and drag OntoCode Studio into Applications. |
| macOS, Intel | [macOS disk image (.dmg)](https://ontocodeapi.selfresearch.org/api/downloads/mac-x64) | Same as above. |
| Linux, any distribution | [AppImage](https://ontocodeapi.selfresearch.org/api/downloads/linux-x64) | `chmod +x OntoCode*.AppImage && ./OntoCode*.AppImage` |
| Debian or Ubuntu | [.deb package](https://ontocodeapi.selfresearch.org/api/downloads/linux-deb) | `sudo apt install ./ontocode-desktop_*_amd64.deb` |
| Linux on ARM64 | [AppImage](https://ontocodeapi.selfresearch.org/api/downloads/linux-arm64) or [.deb](https://ontocodeapi.selfresearch.org/api/downloads/linux-deb-arm64) | Same as above. |
| Flatpak | [Flatpak package](https://ontocodeapi.selfresearch.org/api/downloads/linux-flatpak) | Open the downloaded file with your software center, or install it with `flatpak`. |

Or open it in your browser: [ontocode.selfresearch.org/login](https://ontocode.selfresearch.org/login).
---

## 🖼 Screenshots

### 1. Workspace & team collaboration
Create a project, choose who can access it, and invite workspace members by email with role-based permissions.

![Create a project and invite workspace members](https://raw.githubusercontent.com/The-Self-Research-Institute/links/main/ontocode/gifs/collaboration.gif)

### 2. Ontology editing across formats (Code View)
Read and edit the same ontology as Turtle, RDF/XML, N-Triples, OWL/XML, Manchester, Functional, or JSON-LD syntax — switch formats and keep editing, it's not a one-way export.

![Code View editing an ontology across Turtle, RDF/XML, N-Triples, OWL/XML, Manchester, Functional, and JSON-LD](https://raw.githubusercontent.com/The-Self-Research-Institute/links/main/ontocode/gifs/code-view-multi-format.gif)

### 3. SPARQL Query Workbench
Write and run SPARQL queries against the active ontology, with results as a sortable table or raw JSON.

![SPARQL Query Editor with results](https://raw.githubusercontent.com/The-Self-Research-Institute/links/main/ontocode/gifs/query-workbench.gif)

### 4. Change Assistant
Every mutation is tracked as a reviewable, attributable change — with drafts, conflicts, a timeline, and one-click rollback.

![Change Assistant reviewing a saved change](https://raw.githubusercontent.com/The-Self-Research-Institute/links/main/ontocode/gifs/change-assistant.gif)

### 5. Built-in OWL reasoner
Run the HermiT reasoner to check consistency, satisfiability, and view the inferred class hierarchy.

![Running the HermiT reasoner](https://raw.githubusercontent.com/The-Self-Research-Institute/links/main/ontocode/gifs/reasoner.gif)

### 6. Citation insertion
Search your reference library and insert a citation directly into the ontology, in whichever format the Code View tab is currently showing. Works identically in VS Code, the web app, and the desktop app.

![Searching and inserting a citation from Code View](https://raw.githubusercontent.com/The-Self-Research-Institute/links/main/ontocode/gifs/sci2code-integration.gif)

### 7. Sci2Code editor integration
A separate, VS Code-only path: run **Insert Citation** (`Ctrl+Shift+C` / `Cmd+Shift+C`) from any open file and it's powered by [Sci2Code](https://github.com/The-Self-Research-Institute/Sci2Code-extension-for-vscode), OntoCode's companion extension. Pick a reference from your library via the command palette and it's inserted at your cursor, formatted to match the file — OntoCode also detects and offers to fix any RDF namespace declarations the citation needs.

![Inserting a citation via Sci2Code's Ctrl+Shift+C command, then fixing missing RDF namespaces](https://raw.githubusercontent.com/The-Self-Research-Institute/links/main/ontocode/gifs/sci2code-editor.gif)

### 8. Plugin Marketplace
Browse, install, and manage plugins — SWRL rule editing, fuzzy ontology support, alternate graph visualizations, and more.

![Plugin Marketplace with installable plugins](https://raw.githubusercontent.com/The-Self-Research-Institute/links/main/ontocode/gifs/plugin-marketplace.gif)

### 9. Graph visualization + AI insights
Explore the ontology as an interactive graph (tree, network, or VOWL notation), with AI-generated topic clusters and trend summaries.

![Ontology graph visualization](https://raw.githubusercontent.com/The-Self-Research-Institute/links/main/ontocode/screenshots/graph-visualization.png)

> Screenshots and GIFs are generated from a real product walkthrough recording — see `images/screenshots/` and `images/gifs/` for the full set.

---

## 🧩 Usage

**Starting from scratch (no ontology file open yet):**

1. Click the OntoCode icon in the Activity Bar.
2. Click **Open OntoCode Editor** at the top of the sidebar.
3. Sign in (or create an account) — the editor opens straight into your projects.

**Starting from an existing `.owl` file:**

1. In the new window, open an `.owl` ontology file.
2. Right-click the file (or open the **Command Palette** with `Ctrl+Shift+P` / `Cmd+Shift+P`) and run **Edit with OntoCode** (`ontocode.edit`) — or **OntoCode Studio: Edit Ontology File** (`ontocode.editLargeFile`) for large files.
3. The **Ontology Web Editor UI** (React webview) will open in a new tab.
4. You can now edit and visualize ontology content.

---

## 💡 Commands

Press `Ctrl+Shift+P` (`Cmd+Shift+P` on a Mac) and type `OntoCode`.

**Without an account**

| Command | ID | Description |
|----------|-----|-------------|
| Check this file | `ontocode.check` | Checks the open ontology file. |
| Check every file in this folder | `ontocode.check.folder` | Checks all ontology files in the open folder. |
| Compare with another file… | `ontocode.check.compareFile` | Lists what only one of the two files says. |
| Show what is new since… | `ontocode.check.compareWith` | Shows the problems that an earlier Git version did not have. |
| Find by name | `ontocode.find` | Finds a class, property or individual. |
| Save this list for Excel (CSV)… | `ontocode.issues.save` | Saves the list of problems. |
| Insert Citation (Sci2Code) | `ontocode.insertCitation` | Inserts a citation at the cursor (`Ctrl+Shift+C` / `Cmd+Shift+C`). |

**With the full editor**

| Command | ID | Description |
|----------|-----|-------------|
| Open OntoCode Editor | `ontocode.openWebview` | Opens the full editor, with its sign-in page. |
| Edit with OntoCode Studio | `ontocode.edit` | Opens an `.owl` file in the full editor. |
| Edit Ontology File | `ontocode.editLargeFile` | Opens a large ontology file in the full editor. |
| Show Collaboration Status | `ontocode.showCollaborationStatus` | Shows who is working with you. |
| Configure Zotero API Key | `ontocode.configureZotero` | Connects your citation library. |
| Test Zotero Connection | `ontocode.testZoteroConnection` | Tests that connection. |
| Logout | `ontocode.logout` | Signs you out. |

See `contributes.commands` in [package.json](./package.json) for the authoritative list.

---

## ⚙️ Settings

Open **Settings** and search `ontocode`:

| Setting | Default | Description |
|---------|---------|-------------|
| `ontocode.check.onOpen` | `true` | Check an ontology file when you open it. |
| `ontocode.check.onSave` | `true` | Check it again when you save it. |
| `ontocode.check.thoroughSeconds` | `30` | How long the thorough check may take. |
| `ontocode.zotero.apiKey` | *(empty)* | Your citation library API key. |
| `ontocode.zotero.userId` | *(empty)* | Your citation library user ID. |
| `ontocode.zotero.libraryType` | `user` | Type of citation library to read from: `user` or `group`. |
| `ontocode.zotero.groupId` | *(empty)* | Group ID, required when `libraryType` is `group`. |

See `contributes.configuration` in [package.json](./package.json) for the authoritative list.

---

## 🤝 Contributing

To build and run the extension yourself, see [Developing the VS Code extension](https://github.com/The-Self-Research-Institute/ontocode/blob/main/CONTRIBUTING.md#developing-the-vs-code-extension). Contributions are welcome — see the [GitHub repository](https://github.com/The-Self-Research-Institute/ontocode) for source, and use [Report a bug](https://ontocode.selfresearch.org/report-bug) or [Request a feature](https://ontocode.selfresearch.org/request-feature) to tell us what to fix or add.

---

## 📄 License

[MIT](./LICENSE)
