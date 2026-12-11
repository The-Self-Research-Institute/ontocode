export interface ReleaseNote {

  version: string;

  webVersion?: string;

  date: string;

  title?: string;

  highlights: string[];

  videoUrl?: string;

  videoPoster?: string;
}

export const RELEASE_NOTES: ReleaseNote[] = [

  {
    version: "1.2.12",
    webVersion: "1.2.12",
    date: "December 10, 2026",
    title: "Health report and SWRL math fixes",
    highlights: [
      "Health — The new Health report checks your ontology and lists problems in plain words, with the item that has the issue so you can go straight to it. You choose which checks to run, every check shows a clear result (passed, found issues, or could not run), and Check again refreshes the list after you fix something.",
      "Health — Classes and properties without a label can be fixed from the report with Add label, and the report opens a Shape rules summary (SHACL) with a tabbed rules dialog and findings grouped by item. Shape rules are on by default, on the web, in VS Code and on desktop.",
      "Health — The Health panel fits narrow side panels, and Check all files in the library lists Shape rules as a choice.",
      "SWRL — sin, cos and tan now give real answers for whole numbers (on desktop they came out as 0). A Full precision checkbox shows them to 100 digits when a rule uses them.",
      "SWRL — swrlb:sqrt works as an alias of swrlm:sqrt, and a rule that supplies an answer now matches at the precision you typed.",
      "Shape rules — Saving shape rules while your draft is still preparing now asks you to wait instead of showing an error.",
      "Desktop — Saving right after an edit no longer drops that edit.",
      "Health — On desktop, Health can now read very large saved files in one pass instead of refusing them, and says plainly when a file is too big for this computer.",
      "Pull from public — Pulling and publishing no longer show false conflicts on shape rules and other nested values you did not change.",
      "Entities — Editing a label keeps its language tag, and OntoCode tells you when an edit changed nothing.",
    ],
    videoUrl: "",
  },

  {
    version: "1.2.11",
    webVersion: "1.2.11",
    date: "December 2, 2026",
    title: "Labels in expressions, Rule summary and bug fixes",
    highlights: [
      "Expressions — Class expressions and DL queries accept labels in single quotes ('has specified numeric value' exactly 1), prefixed names such as owl:Thing and xsd:integer, and full IRIs.",
      "Expressions — Mistakes are explained in plain words, with a one-click \"Use this\" fix when OntoCode can tell what you meant: a label without quotes, a misspelled name, wrong capitalisation, or a class after a data property.",
      "Reasoner — Inferred Axioms has a Rule summary showing which SWRL rule produced each fact, and which rules found no match or added nothing new.",
      "Panels — The side panels in SWRL Rules, DL Query, SPARQL and the individuals hierarchy can be resized.",
      "Graph View — The Tree view fits better on screen. Child classes stack under their parent and large branches wrap into rows, so big ontologies no longer appear as long straight lines.",
      "Graph View — Switching between Network, VOWL and Tree keeps your place. Each view remembers its zoom and position, and a focused node stays focused.",
      "Imports — An import whose address can't be reached is skipped at once with a notice, instead of making the reasoner or SWRL run time out. Well-known ontology sites are downloaded once and reused.",
      "Imports — Clicking Import Ontology the first time adds the import and shows a status message.",
      "Imports — Importing an ontology no longer replaces your ontology's header (IRI, version and annotations).",
      "Entities — New classes and properties use your ontology's IRI instead of the BFO import's namespace, and Entity Creation Preferences (custom IRI patterns and namespaces) are applied in the Create dialogs.",
      "Entities — Creating an individual with a full IRI no longer sets its label to the IRI or shows it as a data property assertion.",
      "Entities — Class expressions that showed \"Valid\" in Private (Draft) mode now save, and a name missing from your draft is explained.",
      "Entities — Counts without a class, such as ageInYears exactly 1, display without an extra owl:Thing, and datatype restrictions in Equivalent To show their expression instead of blank-node IDs.",
      "Entities — Restrictions on a class are no longer repeated under \"SubClass Of (Anonymous Ancestor)\", and rows without children in entity trees line up with their siblings.",
      "SWRL — Rules that depend on property chains run as expected, and draft rules run: Run Selected no longer says \"No valid rules found for the given IDs\" and Execute All includes them.",
      "SWRL — Turned-off rules can't be ticked for Run Selected, and selecting only turned-off rules tells you to turn one on.",
      "SWRL — The run summary counts only facts produced by SWRL rules, grouped results show the property name between individuals, and discarded draft rules leave the list straight away.",
      "Reasoner — Inferred Axioms also shows inferred property facts.",
      "AI edits — Change counts are consistent, only the prefixes an AI edit actually adds are listed, proposal text matches the diff line numbers, and the diff follows your Code View format.",
      "General — Graph labels and arrows are readable in dark mode, Library cards show the correct file size, notifications no longer overlap, and search text stays in its own entity tab.",
      "Security and platform — Desktop app on Electron 45 (macOS 13 or later on Mac), servers on Spring Boot 4.2, PostgreSQL 19, OWLAPI 5.5.1 and RDF4J 5.3.2, and fixed versions of websocket-driver, terser, cross-spawn, minimatch and glob.",
    ],
    videoUrl: "",
  },

  {
    version: "1.2.10-beta.1",
    webVersion: "1.2.10",
    date: "November 16, 2026",
    title: "Microsoft Store fix",
    highlights: [
      "Microsoft Store — Fixed the PostgreSQL start issue in the Microsoft Store version.",
    ],
    videoUrl: "",
  },

  {
    version: "1.2.9-beta.1",
    webVersion: "1.2.9",
    date: "November 12, 2026",
    title: "PostgreSQL replaces MongoDB, Global search and Graph View fixes",
    highlights: [
      "Database — OntoCode now uses PostgreSQL as its database instead of MongoDB. The desktop app includes it, so there is nothing to install, and the first start takes a little longer.",
      "Licences — LGPL libraries such as HermiT and JFact ship as separate files with their licence texts, and a check covers every shipped library.",
      "ONTOCODE-217: Global ontology search — Press Ctrl+F or use the new top-bar field to search classes, properties, datatypes and individuals at once. Results are grouped by type, with filters for case, whole words, regex, IRIs, annotations, deprecated and built-ins. The per-tab search box is now a simple name search.",
      "ONTOCODE-202: Classes — Searching in the Classes tab now finds classes in branches you haven't expanded yet.",
      "ONTOCODE-204: Graph View — VOWL now shows the graph as soon as you switch to it, without needing Refresh.",
      "ONTOCODE-204: Graph View — Switching from Tree back to Network no longer leaves overlapping blobs, and the zoom no longer shows 0.0x.",
      "ONTOCODE-204: Graph View — The settings panel now fits on screen. The Relations row wraps with All and None first, and the toolbar stays on one row.",
      "ONTOCODE-204: Graph View — VOWL now shows datatypes as yellow rectangles and data properties in their own style, instead of as classes and object properties.",
      "ONTOCODE-204: Graph View — Selecting a node in VOWL no longer greys out the whole graph unless \"Isolate on click\" is on, and Refresh clears the selection.",
    ],
    videoUrl: "",
  },

  {
    version: "1.2.8-beta.1",
    webVersion: "1.2.8",
    date: "October 29, 2026",
    title: "SPARQL and SWRL improvements, plugin loading and the MIT License",
    highlights: [
      "SPARQL — Include inferred now works on a new project. The first use computes the inferred facts, and later queries use them straight away. CONSTRUCT returns graphs, and results are paged with a filter and sort.",
      "SPARQL — The results panel fills the tab, and its drag handle resizes in the natural direction.",
      "SWRL — Execute lists what the rules conclude first. The Test button shows only what that rule adds, saved rules keep their id after the first save, and checking a rule while typing is faster.",
      "SQWRL — Results are paged with a filter and sort, and very large results are cut with a notice.",
      "SWRL functions — Date, time and duration functions, integer division, rounding and a few text and SQWRL functions now give correct results, following the SWRL standard. Other tools that use the same library can still return the old results for these, so a rule that depended on an old result can behave differently. The Function help tab lists what works and what does not.",
      "Plugins — The plugin tabs load again in the web app.",
      "Desktop — The app keeps within half of the computer's memory, cleans up leftover processes, rotates its logs and checks free disk space. The Description panel shows the full ancestor chain, and the add class dialog says Local Mode.",
      "License — OntoCode is released under the MIT License.",
    ],
    videoUrl: "",
  },

  {
    version: "1.2.7-beta.1",
    webVersion: "1.2.7",
    date: "October 26, 2026",
    title: "macOS desktop app",
    highlights: [
      "Downloads — The macOS desktop app is now available for Apple silicon and Intel Macs.",
    ],
    videoUrl: "",
  },

  {
    version: "1.2.6-beta.1",
    webVersion: "1.2.6",
    date: "October 16, 2026",
    title: "Undo and Redo, Spreadsheet Import and Reasoner explanation workbench for Inferred axioms.",
    highlights: [
      "ONTOCODE-194: Undo and Redo — Edit > Undo and Edit > Redo now work, with Ctrl+Z and Ctrl+Y or Ctrl+Shift+Z (Cmd+Z and Cmd+Shift+Z on a Mac). They reverse creating and deleting entities, adding and removing axioms, drag-and-drop in the class hierarchy, annotation and axiom-annotation edits, characteristic changes, prefix changes, renames, and ontology IRI changes.",
      "ONTOCODE-194: Undo and Redo — An operation that changes several things at once, such as Change IRI or an AI edit, is undone as a single unit. Undo restores the exact previous triples.",
      "ONTOCODE-194: Undo and Redo — In shared projects, Undo only reverses your own changes. If someone else has since changed or built on the same item, Undo tells you why it can't proceed instead of silently reverting their work.",
      "ONTOCODE-194: Undo and Redo — Every undo and redo is recorded in the Change Assistant and is safe if the connection drops or the server restarts partway through. Repeating the same request never applies it twice.",
      "ONTOCODE-194: Undo and Redo — Also covers datatype definitions, fuzzy and SWRL rules, citations, and, on desktop, ontologies edited offline.",
      "ONTOCODE-194: Change Assistant — The number of changes on a card, on the Undo all button, and in the undo preview now always agree, and times are shown in your local time zone so an undo appears after the edit it undid.",
      "ONTOCODE-91: Reasoner — Added a \"?\" next to every inferred axiom and unsatisfiable class in the Reasoner tab. Clicking it shows the minimal set of axioms responsible, with Regular and Laconic explanation styles and a configurable number of justifications.",
      "ONTOCODE-91: Reasoner — Each axiom in an explanation is clickable and jumps straight to the entity it belongs to.",
      "ONTOCODE-91: Reasoner — Explanations now cover class subsumption, class assertions, and property assertions, not just whole-ontology inconsistency.",
      "ONTOCODE-91: Reasoner — Inferred Axioms now shows how many axioms actually exist and lets you load more, instead of silently stopping at 100.",
      "ONTOCODE-91: Fixed the Reasoner panel's object property count including data properties by mistake, so it now matches the Entities and Metrics tabs.",
      "ONTOCODE-94: Spreadsheet Import — Turn spreadsheet rows into classes, individuals, property values and annotations. Upload an .xlsx, .xls or .csv file and write Cellfie-style transformation rules that map columns to OWL.",
      "ONTOCODE-94: Spreadsheet Import — Rules are checked as you type. Generate axioms shows a preview of everything that would be added, by row or by type, with counts, problems, and which axioms are already in the ontology, before anything is saved.",
      "ONTOCODE-94: Spreadsheet Import — Add to ontology records the whole import as a single Change Assistant entry, so one undo removes it. Unsaved import work is kept if you refresh the page.",
    ],
    videoUrl: "",
  },

  {
    version: "1.2.5-beta.1",
    webVersion: "1.2.5",
    date: "October 7, 2026",
    title: "Code View AI Assistant",
    highlights: [
      "Code View AI Assistant — Ask questions about your ontology, or have the AI propose edits directly in Code View (Turtle, RDF/XML, OWL/XML, Manchester, and Functional syntax). Review each proposed change before applying it, and undo or roll back applied changes individually or as a group.",
      "Code View AI Assistant — The assistant can read specific ranges, identifiers, or statements from your document, run SPARQL queries, check consistency and explain inconsistencies, add and run SWRL rules, and add fuzzy class memberships, all as part of the conversation.",
      "Code View AI Assistant — Works with your own OpenAI, Gemini, or Claude API key, or your organization's managed provider. A live status indicator shows what the assistant is doing, and a configurable session budget controls how much it reads before answering.",
      "Code View AI Assistant — Supports Draft Mode: AI-assisted edits apply privately to your own draft copy instead of the shared project, and class/individual counts update immediately once a change is applied.",
      "ONTOCODE-89: Every change the assistant applies is recorded in the Change Assistant's history alongside manual edits, so you can see exactly what changed and when.",
      "ONTOCODE-93: Ontology Prefixes — Draft Mode now applies to prefixes too: adding, editing, or deleting a prefix while in Draft Mode stays private to your draft, and shows up in the Change Assistant's history like any other edit.",
    ],
    videoUrl: "",
  },

  {
    version: "1.2.4-beta.1",
    webVersion: "1.2.4",
    date: "September 25, 2026",
    highlights: [
      "ONTOCODE-93: Ontology Prefixes — Fixed prefixes from a file's namespace declarations not showing in the Ontology Prefixes panel and fixed the prefix count increasing on export.",
      "ONTOCODE-89: Changes made in Code View are now reflected in the Change Assistant. Implemented the grouped rollback option to allow related changes to be rolled back together.",
    ],
    videoUrl: "",
  },

  {
    version: "1.2.3-beta.1",
    webVersion: "1.2.3",
    date: "September 24, 2026",
    highlights: [
      "ONTOCODE-92: Active Ontology — Fixed Metrics panel showing wrong counts for Annotation Properties and Datatypes compared to the Entities tab.",
    ],
    videoUrl: "",
  },

  {
    version: "1.2.2-beta.1",
    webVersion: "1.2.2",
    date: "September 8, 2026",
    highlights: [
      "TSRI-348: Reasoner — \"Explain Inconsistency\" now finds the real cause of each inconsistency, instead of only recognizing a fixed set of common cases. Added Regular and Laconic explanation styles and an option to view all causes or just the first few.",
    ],
    videoUrl: "",
  },

  {
    version: "1.2.1-beta.1",
    webVersion: "1.2.1",
    date: "September 4, 2026",
    highlights: [
      "TSRI-356: Share with Members — Fixed sharing a project with multiple members at once failing with a false \"user not found\" error.",
    ],
    videoUrl: "",
  },
  {
    version: "1.2.0-beta.1",
    webVersion: "1.2.0",
    date: "August 20, 2026",
    highlights: [
      "TSRI-293: VOWL — Fixed Collapse followed by Fit to Screen hanging, requiring an extra click before the full graph appears.",
      "TSRI-151: Class Hierarchy — Fixed sibling creation often selecting the wrong class instead of the intended one.",
    ],
    videoUrl: "",
  },
  {
    version: "1.1.0-beta.19",
    date: "August 14, 2026",
    title: "Individuals List, Resizable Panel, Editable IRI & Report Panel",
    highlights: [
      "TSRI-260: Individuals — Fixed the individuals list getting stuck at 50 after adding more or merging with more than 50 individuals; the full list now shows correctly.",
      "TSRI-253: Entities Panel — The left panel can now be resized by dragging its edge, for more room to view expanded classes.",
      "TSRI-243: Class Editor — You can now edit a class's IRI. Clicking edit lets you change the ID portion at the end of the IRI, similar to Protégé.",
      "TSRI-254: Report Panel — Switching to \"Feature Request\" now updates the panel's title, button, and confirmation message to match, instead of showing generic bug-report wording.",
    ],
    videoUrl: "",
  },
  {
    version: "1.1.0-beta.18",
    date: "August 8, 2026",
    title: "Graph View — Interaction & Layout Options",
    highlights: [
      "TSRI-130: Graph View — Clicking a node now selects/expands it in place instead of navigating to the editor. Use the hover card's \"Go to entity\" action or the right-click menu to open a node in the editor.",
      "TSRI-134: Graph View — Added Hierarchy (Tree), Radial, Layered, and Clustered layout options alongside the existing Network (force-directed) view, plus a Focus/Neighborhood mode centered on a selected node. Switch views from the Visualization dropdown in the toolbar.",
      "TSRI-131: Graph View — Large ontologies show a curated ~35-node slice of the hierarchy by default for performance. Click 🌳 Expand All in the toolbar to load the full class hierarchy.",
    ],
    videoUrl: "",
  },
  {
    version: "1.1.0-beta.17",
    date: "July 31, 2026",
    title: "Startup Reliability & Reasoner Fixes",
    highlights: [
      "TSRI-227: Desktop — Fixed the reasoner's ontology failing to load on startup, which could prevent the app from starting at all.",
    ],
    videoUrl: ""
  },
  {
    version: "1.1.0-beta.16",
    date: "July 27, 2026",
    title: "Rename, Save & Export Reliability",
    highlights: [
      "TSRI-223: SPARQL Query — Fixed a bug causing SPARQL queries to fail.",
      "TSRI-222: Renaming an entity and dragging to select text in the name field no longer closes the editor and cancels the rename if the drag ends outside the text field.",
      "TSRI-222: Saving or exporting an ontology as an OWL file no longer opens two consecutive save dialogs for a single action.",
      "TSRI-222: Added or edited ontology values (axioms, types, annotations) now display immediately after saving, instead of only appearing after selecting a different entity or panel and returning.",
    ],
    videoUrl: "",
  },
  {
    version: "1.1.0-beta.15",
    date: "July 23, 2026",
    title: "Reasoner Reliability & Clearer Error Messages",
    highlights: [
      "TSRI-196: Reasoner — When classification fails, the app now shows a specific, useful error message and a suggested next step (e.g. an ontology-specific problem, a missing component, or an invalid setting) instead of a generic \"Not Found\" message with no explanation.",
    ],
    videoUrl: "",
  },
  {
    version: "1.1.0-beta.14",
    date: "July 13, 2026",
    title: "Save Reliability · Graph View Overhaul",
    highlights: [
      "TSRI-189: Code View / Graph View / DLQuery — Fixed a caching bug where classes and edits made in Code View (or directly in Graph View) could silently fail to persist, or appear in one view (e.g. Graph View) but not others (Entities hierarchy tree, DLQuery). A stale hierarchy cache wasn't being invalidated after saves, and failed saves were silently falling back to a local cache instead of surfacing an error — saving now fails loudly with a clear dialog if it doesn't actually persist.",
    ],
    videoUrl: ""
  },
  {
    version: "1.1.0-beta.13",
    date: "June 29, 2026",
    title: "Label/ID Toggle · JSON-LD Code View",
    highlights: [
      "TSRI-141: Class Hierarchy — Added View → Rendering options to control how entities are displayed across the entire hierarchy. Render by label shows the rdfs:label value (e.g. \"Continuant\", \"Agent\"). Render by name shows the retained ontology ID from the IRI (e.g. BFO_0000001, CCO_0000012) — useful when cross-referencing entities by their coded identifier. Render by annotation property shows the value of any annotation property in the ontology (e.g. skos:prefLabel, dcterms:title), chosen from a submenu. Custom rendering lets you define a template combining label, ID, and annotation values in any format (e.g. {label} ({id})). All modes apply across Classes, Properties, and Individuals tabs simultaneously.",
      "TSRI-173: Code View — JSON-LD is now a first-class tab in OWL/RDF Code View, matching the formats available on export. The VSCode extension also now registers .jsonld as a recognised language.",
    ],
    videoUrl: "",
  },
  {
    version: "1.1.0-beta.12",
    date: "June 25, 2026",
    highlights: [
      "TSRI-166: Graph View — Fixed stale cache showing the wrong ontology after switching projects. Also added local graph view — click Local in the toolbar to see the neighbourhood of the selected node in place of the main canvas.",
      "Submit Issue — Fixed network error when submitting issue reports or feature requests from the desktop app.",
    ],
    videoUrl: "",
  },
  {
    version: "1.1.0-beta.11",
    date: "June 20, 2026",
    highlights: [
      "TSRI-161: Reasoner — Fixed the reasoner appearing stalled on startup. The UI now shows elapsed time and active progress while running. For large ontologies, ELK is recommended over HermiT — it uses the OWL EL profile and computes only the class hierarchy, making it significantly faster on 100 MB+ files where HermiT can take 15–40 minutes.",
    ],
    videoUrl: "",
  },
];
