# Licence decisions

Notes on how we read the licences of our main dependencies (review of 2026-11-09). Based on THIRD_PARTY_NOTICES.md and each project's own page. Not legal advice.

1. **OWL API** has two licences, LGPL-3.0 or Apache-2.0. We use it under Apache-2.0.

2. **SWRLAPI 2.1.3** is BSD-2-Clause. One file, `org/swrlapi/factory/NaturalOrderComparator.java`, keeps its own notices: a BBNT Solutions one (Cougaar, BSD-style) and a short zlib-style one from Paour and Pool. Both allow commercial use as long as the notices stay and changed copies are marked.
   THIRD_PARTY_NOTICES.md lists GPL-2.0-only for SWRLAPI, but that is a scanner mistake. On 2026-11-13 we searched all 277 Java files in `swrlapi-2.1.3-sources.jar` (Maven Central, group `edu.stanford.swrl`) for "GNU" and "GPL" and found no licence text, only the word "signum".
   To repeat it, download the jar from https://repo1.maven.org/maven2/edu/stanford/swrl/swrlapi/2.1.3/, search it the same way, and read the header of `NaturalOrderComparator.java`.

3. **Apache Jena and Fuseki 6.1.0** are Apache-2.0 (`jena-arq` in ontology-editor and the bundled `fuseki-server.jar`).

4. **Drools 7.74.1.Final** is Apache-2.0. It comes in through `swrlapi-drools-engine`.

5. **The "FaCT++" option is really JFact 5.0.3** (LGPL-2.1), a Java port of FaCT++. The UI now says "JFact (FaCT++ port)". The request ids (`fact++`, `FACTPLUSPLUS`) and the Java display name `FaCT++` stay as they are, because clients, saved data and tests use them.

6. **HermiT 1.4.5.519** is LGPL-3.0, with some BSD-3-Clause parts.

7. **owlexplanation 5.0.0** is LGPL-3.0.

8. **ELK 0.6.0** is Apache-2.0.

9. **Openllet and Pellet** are gone. Requests that name them run HermiT and log a warning.

10. **`@secretlint/secretlint-rule-preset-recommend` 10.2.2** declares MIT, but FOSSA flags GPL-1.0-only. The published npm package contains bundled `node-forge` code whose header offers BSD or GPL version 2; `node-forge` declares BSD-3-Clause or GPL-2.0, and we select BSD-3-Clause. This is a possible source of the FOSSA finding, not proof of what FOSSA detected. The published package can be inspected at https://registry.npmjs.org/@secretlint/secretlint-rule-preset-recommend/-/secretlint-rule-preset-recommend-10.2.2.tgz.
    It is pulled in by `@vscode/vsce`, a development dependency used to package the VSIX. The 1.2.9 VSIX file list was checked, but other builds should be checked separately. Review the FOSSA finding against the bundled code and applicable notices; the flag has not been resolved by changing this document.

11. **Replacing the LGPL libraries.** HermiT, JFact, owlexplanation, trove4j (LGPL-2.1), OWL API telemetry (LGPL-3.0) and java-getopt (LGPL-2.0, pulled in by HermiT) are shipped unmodified as separate jars, and all six are allowed by name in `licence-policy/policy.json`. `licenses/lgpl/README.md` lists where the jars are in each package, where to get the source, and the steps to swap them in the Spring Boot jars, the desktop app and the Docker images. The licence texts are in the same folder.

12. **Logback 1.6.x** is offered under EPL-1.0 or LGPL-2.1. FOSSA lists every option, and also EPL-2.0. Proposed: we take EPL. Not changed or modified by us. Added 2026-12-17, to be confirmed.

13. **`dompurify` 3.5.1** is offered under MPL-2.0 or Apache-2.0. Proposed: we take Apache-2.0. Added 2026-12-17, to be confirmed.

14. **Apache HttpClient 5.x** is Apache-2.0. FOSSA flags MPL-2.0 on 5.7, most likely because the jar bundles the Mozilla public suffix list (`org/publicsuffix/list/effective_tld_names.dat`, MPL-2.0 data); the 5.6.5 jar has the same file. We ship the jar unmodified. Not verified for 5.7 itself. Added 2026-12-17.

15. **JAXB and javax.annotation, 2026-12-17.** `javax.xml.bind:jaxb-api` (CDDL-1.1 or GPL-2.0 with classpath exception) is replaced by `jakarta.xml.bind:jakarta.xml.bind-api` 2.3.3 (BSD-3-Clause, Eclipse Distribution License). It keeps the `javax.xml.bind` package names, which the RDF4J Turtle parser and the old OWL API 4 RDF4J in the SWRL service still need. `javax.annotation:javax.annotation-api` is removed from ontology-auth because no code uses it.

16. **The `testing` rows in FOSSA** are our own `licenses/lgpl/*.txt` files: the full GPL and LGPL licence texts we ship for compliance (item 11). FOSSA reads them as if they were code under those licences. They are not code.

17. **`app-builder-lib`** (LGPL-2.1) is the electron-builder packaging tool. It is a build-time dev dependency and is not in the desktop app.

## Open items

- Apache Jena ARQ 6.4.0 is flagged EPL-2.0, while item 3 says Apache-2.0. The jar itself has only the Apache licence and notice, and the FOSSA export does not say where it saw EPL-2.0. Not traced yet.

- `org.scijava:jep:2.4.2` (GPL-3.0) in `swrl.jar`, which comes with SWRLAPI: remove it, replace it, or get legal advice.
