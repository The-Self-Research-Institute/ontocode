# Changelog

All notable changes to OntoCode Studio are listed here, newest first. The same notes appear in the app under What's new.

## [1.2.13] - 2026-12-17

**Check files in the VS Code sidebar**

- VS Code — Check an OWL, RDF or Turtle file straight from the sidebar, without an account. Open the file and click Check this file. The check runs on your computer and the file is not sent to our servers.
- VS Code — Each problem is explained in plain words and takes you to the item that has it. Fix… offers changes you can choose from. The result is checked before it is written to your file, and Ctrl+Z takes it back.
- VS Code — Find by name, Find all uses, details and a small graph work on the open file. You can also check every file in a folder, see only what is new since an earlier version, compare two files to see what one of them lost, and save the list for Excel (CSV).
- VS Code — The check reads 17 file types: .owl, .rdf, .rdfs, .ttl, .turtle, .shacl, .owx, .ofn, .omn, .obo, .nt, .nq, .n3, .trig, .trix, .jsonld and .rj. It also runs on older VS Code versions, from 1.106.
- VS Code — SHACL rules also see the files your ontology imports, when they are in the same folder. A value that is described in an imported file is no longer reported as wrong.
- VS Code — A contradiction is named in plain words, for example "Creature 1 can't be both Animal and Plant", and the lines that clash are coloured. When a fix makes a hidden mistake visible, the preview says it was already there. The Problem panel on the right explains the mistake in full, with the lines that cause it and one Preview fix button. Classes that can never have members are listed together with the contradiction. A rule written for a group of classes is now found at its own line.
- VS Code — New here? The ? button above the Issues list opens the guide inside VS Code.
- VS Code — Report a problem, at the end of the Issues list, opens our report page. No account is needed and nothing from your file is sent.
- VS Code — The full editor, projects and AI assistance are still there after you sign in.

**OWL 2 profiles**

- OWL 2 profiles — A new Profiles check tells you whether your ontology fits OWL 2 DL, EL, QL and RL. Open it from the toolbar button. The Profiles page groups the problems by kind, gives a short reason for each, and shows the expression that causes it.
- OWL 2 profiles — Names that OntoCode itself writes (creator and date annotations, spreadsheet annotations and inserted citations) no longer make every profile fail, and the page tells you how to fix an undeclared name.
- OWL 2 profiles — A finished report says when your project or draft has changed since the check ran, and the page explains that the ELK reasoner skips what does not fit EL instead of saying it cannot reason.

**Imports, citations and undo**

- Citations — Inserting a citation in the Turtle or Manchester Code view adds the prefix lines it needs, so exported files open in Protégé without errors.
- Imports — A text import that fails now tells you the line and the prefix that was never declared, and the project dashboard shows the reason instead of just "Import failed".
- Imports — A failed re-import no longer empties your project. The new file is checked first and replaces the old one only if it reads correctly.
- Undo — A raw SPARQL update on a large project no longer reads the whole graph so that Undo can work. An update that cannot be undone safely is refused before anything is written.
- Entities — A general class axiom with a single restriction on the left is shown in full, and several of them no longer collapse into one.

**Graph View**

- Graph View — Large ontologies open with a small first screen, and the rest loads as you click or scroll. The new List view shows every class in one long list, each below its parent, with a Find a class box.
- Graph View — Network opens at a readable size and stays steady while more classes load.
- Graph View — VOWL is easier to read on large ontologies: big drawings open on their biggest groups, clicking a class places its neighbours around it, and a key explains the lines.
- Graph View — Expand All asks first when it would draw thousands of boxes.
- Graph View — Export the graph as PNG or SVG with a light or dark background.
- Graph View — Copy a link that opens the same graph view (mode, selection, focus and zoom) for other project members.
- Graph View — WebVOWL JSON and TTL exports now match the original WebVOWL files, including header annotations, prefixes, union groups and data ranges.
- Dashboard — Hovering the header shows the full workspace name and version.

**Names and large files**

- Entities — Renaming a class or property changes only the name you see and keeps its language. Names in other languages are no longer deleted.
- Entities — A class has the same name everywhere: in the tree, lists, details, search and Graph View.
- Large files — Deleting a class from a very large ontology no longer takes many minutes, and it can be undone. Class details, name search and usage are much faster too.

**Shape rules (SHACL)**

- Shape rules — Rule files can now have up to 5,000 statements instead of 512, enough for public rule files such as DCAT-AP. Servers with little memory allow 2,000.
- Shape rules — A rule that only checks a text pattern is no longer reported as empty.
- Shape rules — Save the Health report as a spreadsheet (.csv) with one row per problem, or as a SHACL file (.ttl).

**Security and platform**

- Security and platform — Fixes known security problems in two server libraries: LZ4 compression moves to its maintained version (CVE-2025-66566, CVE-2025-12183), and sign-in tokens use java-jwt instead of JJWT (CVE-2026-142242). Build tools also got security updates.

## [1.2.12] - 2026-12-10

**Health**

- Health — The new Health report checks your ontology and lists problems in plain words, with the item that has the issue so you can go straight to it. You choose which checks to run, every check shows a clear result (passed, found issues, or could not run), and Check again refreshes the list after you fix something.
- Health — Classes and properties without a label can be fixed from the report with Add label, and the report opens a Shape rules summary (SHACL) with a tabbed rules dialog and findings grouped by item. Shape rules appear when the feature is turned on for your server.
- Health — The Health panel fits narrow side panels, and Check all files in the library lists Shape rules as a choice.

**SWRL and entities**

- SWRL — sin, cos and tan give full-precision answers for whole numbers and decimals, swrlb:sqrt works as an alias of swrlm:sqrt, and a rule that supplies an answer, such as swrlb:sin(0.479425538604203, 0.5), now matches at the precision you typed.
- Entities — Editing a label keeps its language tag, and OntoCode tells you when an edit changed nothing.

## [1.2.11] - 2026-12-02

**Expressions**

- Expressions — Class expressions and DL queries accept labels in single quotes ('has specified numeric value' exactly 1), prefixed names such as owl:Thing and xsd:integer, and full IRIs.
- Expressions — Mistakes are explained in plain words, with a one-click "Use this" fix when OntoCode can tell what you meant: a label without quotes, a misspelled name, wrong capitalisation, or a class after a data property.

**Reasoner and SWRL rules**

- Reasoner — Inferred Axioms has a Rule summary showing which SWRL rule produced each fact, and which rules found no match or added nothing new.
- Reasoner — Inferred Axioms also shows inferred property facts.
- SWRL — Rules that depend on property chains run as expected, and draft rules run: Run Selected no longer says "No valid rules found for the given IDs" and Execute All includes them.
- SWRL — Turned-off rules can't be ticked for Run Selected, and selecting only turned-off rules tells you to turn one on.
- SWRL — The run summary counts only facts produced by SWRL rules, grouped results show the property name between individuals, and discarded draft rules leave the list straight away.

**Imports**

- Imports — An import whose address can't be reached is skipped at once with a notice, instead of making the reasoner or SWRL run time out. Well-known ontology sites are downloaded once and reused.
- Imports — Clicking Import Ontology the first time adds the import and shows a status message.
- Imports — Importing an ontology no longer replaces your ontology's header (IRI, version and annotations).

**Classes, properties and individuals**

- Entities — New classes and properties use your ontology's IRI instead of the BFO import's namespace, and Entity Creation Preferences (custom IRI patterns and namespaces) are applied in the Create dialogs.
- Entities — Creating an individual with a full IRI no longer sets its label to the IRI or shows it as a data property assertion.
- Entities — Class expressions that showed "Valid" in Private (Draft) mode now save, and a name missing from your draft is explained.
- Entities — Counts without a class, such as ageInYears exactly 1, display without an extra owl:Thing, and datatype restrictions in Equivalent To show their expression instead of blank-node IDs.
- Entities — Restrictions on a class are no longer repeated under "SubClass Of (Anonymous Ancestor)", and rows without children in entity trees line up with their siblings.

**Graph View and panels**

- Graph View — The Tree view fits better on screen. Child classes stack under their parent and large branches wrap into rows, so big ontologies no longer appear as long straight lines.
- Graph View — Switching between Network, VOWL and Tree keeps your place. Each view remembers its zoom and position, and a focused node stays focused.
- Panels — The side panels in SWRL Rules, DL Query, SPARQL and the individuals hierarchy can be resized.

**AI edits**

- AI edits — Change counts are consistent, only the prefixes an AI edit actually adds are listed, proposal text matches the diff line numbers, and the diff follows your Code View format.

**General**

- General — Graph labels and arrows are readable in dark mode, Library cards show the correct file size, notifications no longer overlap, and search text stays in its own entity tab.

**Security and platform**

- Security and platform — Desktop app on Electron 45 (macOS 13 or later on Mac), servers on Spring Boot 4.2, PostgreSQL 19, OWLAPI 5.5.1 and RDF4J 5.3.2, and fixed versions of websocket-driver, terser, cross-spawn, minimatch and glob.

## [1.2.10] - 2026-11-16

**Windows desktop app**

- Microsoft Store — Fixed the PostgreSQL start issue in the Microsoft Store version.

## [1.2.9] - 2026-11-12

**Database**

- Database — OntoCode now uses PostgreSQL as its database instead of MongoDB. The desktop app includes it, so there is nothing to install, and the first start takes a little longer.

**Licences**

- Licences — LGPL libraries such as HermiT and JFact ship as separate files with their licence texts, and a check covers every shipped library.

## [1.2.8] - 2026-10-29

**SPARQL and SWRL**

- SPARQL — Include inferred now works on a new project. The first use computes the inferred facts, and later queries use them straight away. CONSTRUCT returns graphs, and results are paged with a filter and sort.
- SPARQL — The results panel fills the tab, and its drag handle resizes in the natural direction.
- SWRL — Execute lists what the rules conclude first. The Test button shows only what that rule adds, saved rules keep their id after the first save, and checking a rule while typing is faster.
- SQWRL — Results are paged with a filter and sort, and very large results are cut with a notice.
- SWRL functions — Date, time and duration functions, integer division, rounding and a few text and SQWRL functions now give correct results, following the SWRL standard. Other tools that use the same library can still return the old results for these, so a rule that depended on an old result can behave differently. The Function help tab lists what works and what does not.

**Plugins and desktop**

- Plugins — The plugin tabs load again in the web app.
- Desktop — The app keeps within half of the computer's memory, cleans up leftover processes, rotates its logs and checks free disk space. The Description panel shows the full ancestor chain, and the add class dialog says Local Mode.

**License**

- License — OntoCode is released under the MIT License.

## [1.2.7] - 2026-10-26

**macOS desktop app**

- Downloads — The macOS desktop app is now available for Apple silicon and Intel Macs.

## [1.2.6] - 2026-10-16

**Undo and Redo**

- ONTOCODE-194: Undo and Redo — Edit > Undo and Edit > Redo now work, with Ctrl+Z and Ctrl+Y or Ctrl+Shift+Z (Cmd+Z and Cmd+Shift+Z on a Mac). They reverse creating and deleting entities, adding and removing axioms, drag-and-drop in the class hierarchy, annotation and axiom-annotation edits, characteristic changes, prefix changes, renames, and ontology IRI changes.
- ONTOCODE-194: Undo and Redo — An operation that changes several things at once, such as Change IRI or an AI edit, is undone as a single unit. Undo restores the exact previous triples.
- ONTOCODE-194: Undo and Redo — In shared projects, Undo only reverses your own changes. If someone else has since changed or built on the same item, Undo tells you why it can't proceed instead of silently reverting their work.
- ONTOCODE-194: Undo and Redo — Every undo and redo is recorded in the Change Assistant and is safe if the connection drops or the server restarts partway through. Repeating the same request never applies it twice.
- ONTOCODE-194: Undo and Redo — Also covers datatype definitions, fuzzy and SWRL rules, citations, and, on desktop, ontologies edited offline.
- ONTOCODE-194: Change Assistant — The number of changes on a card, on the Undo all button, and in the undo preview now always agree, and times are shown in your local time zone so an undo appears after the edit it undid.

## [1.2.5] - 2026-10-07

**Code View AI Assistant**

- Code View AI Assistant — Ask questions about your ontology, or have the AI propose edits directly in Code View (Turtle, RDF/XML, OWL/XML, Manchester, and Functional syntax). Review each proposed change before applying it, and undo or roll back applied changes individually or as a group.
- Code View AI Assistant — The assistant can read specific ranges, identifiers, or statements from your document, run SPARQL queries, check consistency and explain inconsistencies, add and run SWRL rules, and add fuzzy class memberships, all as part of the conversation.
- Code View AI Assistant — Works with your own OpenAI, Gemini, or Claude API key, or your organization's managed provider. A live status indicator shows what the assistant is doing, and a configurable session budget controls how much it reads before answering.
- Code View AI Assistant — Supports Draft Mode: AI-assisted edits apply privately to your own draft copy instead of the shared project, and class/individual counts update immediately once a change is applied.
- ONTOCODE-89: Every change the assistant applies is recorded in the Change Assistant's history alongside manual edits, so you can see exactly what changed and when.
- ONTOCODE-93: Ontology Prefixes — Draft Mode now applies to prefixes too: adding, editing, or deleting a prefix while in Draft Mode stays private to your draft, and shows up in the Change Assistant's history like any other edit.

## [1.2.4] - 2026-09-25

- ONTOCODE-93: Ontology Prefixes — Fixed prefixes from a file's namespace declarations not showing in the Ontology Prefixes panel and fixed the prefix count increasing on export.
- ONTOCODE-89: Changes made in Code View are now reflected in the Change Assistant. Implemented the grouped rollback option to allow related changes to be rolled back together.

## [1.2.3] - 2026-09-24

- ONTOCODE-92: Active Ontology — Fixed Metrics panel showing wrong counts for Annotation Properties and Datatypes compared to the Entities tab.

## [1.2.2] - 2026-09-08

- TSRI-348: Reasoner — "Explain Inconsistency" now finds the real cause of each inconsistency, instead of only recognizing a fixed set of common cases. Added Regular and Laconic explanation styles and an option to view all causes or just the first few.

## [1.2.1] - 2026-09-04

- TSRI-356: Share with Members — Fixed sharing a project with multiple members at once failing with a false "user not found" error.

## [1.2.0] - 2026-08-20

- TSRI-293: VOWL — Fixed Collapse followed by Fit to Screen hanging, requiring an extra click before the full graph appears.
- TSRI-151: Class Hierarchy — Fixed sibling creation often selecting the wrong class instead of the intended one.

## [1.1.0-beta.19] - 2026-08-14

**Individuals List, Resizable Panel, Editable IRI & Report Panel**

- TSRI-260: Individuals — Fixed the individuals list getting stuck at 50 after adding more or merging with more than 50 individuals; the full list now shows correctly.
- TSRI-253: Entities Panel — The left panel can now be resized by dragging its edge, for more room to view expanded classes.
- TSRI-243: Class Editor — You can now edit a class's IRI. Clicking edit lets you change the ID portion at the end of the IRI, similar to Protégé.
- TSRI-254: Report Panel — Switching to "Feature Request" now updates the panel's title, button, and confirmation message to match, instead of showing generic bug-report wording.

## [1.1.0-beta.18] - 2026-08-08

**Graph View — Interaction & Layout Options**

- TSRI-130: Graph View — Clicking a node now selects/expands it in place instead of navigating to the editor. Use the hover card's "Go to entity" action or the right-click menu to open a node in the editor.
- TSRI-134: Graph View — Added Hierarchy (Tree), Radial, Layered, and Clustered layout options alongside the existing Network (force-directed) view, plus a Focus/Neighborhood mode centered on a selected node. Switch views from the Visualization dropdown in the toolbar.
- TSRI-131: Graph View — Large ontologies show a curated ~35-node slice of the hierarchy by default for performance. Click 🌳 Expand All in the toolbar to load the full class hierarchy.

## [1.1.0-beta.17] - 2026-07-31

**Startup Reliability & Reasoner Fixes**

- TSRI-227: Desktop — Fixed the reasoner's ontology failing to load on startup, which could prevent the app from starting at all.

## [1.1.0-beta.16] - 2026-07-27

**Rename, Save & Export Reliability**

- TSRI-223: SPARQL Query — Fixed a bug causing SPARQL queries to fail.
- TSRI-222: Renaming an entity and dragging to select text in the name field no longer closes the editor and cancels the rename if the drag ends outside the text field.
- TSRI-222: Saving or exporting an ontology as an OWL file no longer opens two consecutive save dialogs for a single action.
- TSRI-222: Added or edited ontology values (axioms, types, annotations) now display immediately after saving, instead of only appearing after selecting a different entity or panel and returning.

## [1.1.0-beta.15] - 2026-07-23

**Reasoner Reliability & Clearer Error Messages**

- TSRI-196: Reasoner — When classification fails, the app now shows a specific, useful error message and a suggested next step (e.g. an ontology-specific problem, a missing component, or an invalid setting) instead of a generic "Not Found" message with no explanation.

## [1.1.0-beta.14] - 2026-07-13

**Save Reliability · Graph View Overhaul**

- TSRI-189: Code View / Graph View / DLQuery — Fixed a caching bug where classes and edits made in Code View (or directly in Graph View) could silently fail to persist, or appear in one view (e.g. Graph View) but not others (Entities hierarchy tree, DLQuery). A stale hierarchy cache wasn't being invalidated after saves, and failed saves were silently falling back to a local cache instead of surfacing an error — saving now fails loudly with a clear dialog if it doesn't actually persist.

## [1.1.0-beta.13] - 2026-06-29

**Label/ID Toggle · JSON-LD Code View**

- TSRI-141: Class Hierarchy — Added View → Rendering options to control how entities are displayed across the entire hierarchy. Render by label shows the rdfs:label value (e.g. "Continuant", "Agent"). Render by name shows the retained ontology ID from the IRI (e.g. BFO_0000001, CCO_0000012) — useful when cross-referencing entities by their coded identifier. Render by annotation property shows the value of any annotation property in the ontology (e.g. skos:prefLabel, dcterms:title), chosen from a submenu. Custom rendering lets you define a template combining label, ID, and annotation values in any format (e.g. {label} ({id})). All modes apply across Classes, Properties, and Individuals tabs simultaneously.
- TSRI-173: Code View — JSON-LD is now a first-class tab in OWL/RDF Code View, matching the formats available on export. The VSCode extension also now registers .jsonld as a recognised language.

## [1.1.0-beta.12] - 2026-06-25

- TSRI-166: Graph View — Fixed stale cache showing the wrong ontology after switching projects. Also added local graph view — click Local in the toolbar to see the neighbourhood of the selected node in place of the main canvas.
- Submit Issue — Fixed network error when submitting issue reports or feature requests from the desktop app.

## [1.1.0-beta.11] - 2026-06-20

- TSRI-161: Reasoner — Fixed the reasoner appearing stalled on startup. The UI now shows elapsed time and active progress while running. For large ontologies, ELK is recommended over HermiT — it uses the OWL EL profile and computes only the class hierarchy, making it significantly faster on 100 MB+ files where HermiT can take 15–40 minutes.
