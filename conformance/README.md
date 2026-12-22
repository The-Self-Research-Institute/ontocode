# W3C Test Results

OntoCode runs the official W3C test suites through its own parsers, reasoner and checkers. These are our own results, not a W3C certification.

Results of 22 December 2026:

| Suite | What is tested | Tests | Pass | Known differences | Not applicable |
| --- | --- | --- | --- | --- | --- |
| RDF 1.1, checked reading | Turtle, TriG, N-Triples, N-Quads and RDF/XML files in the import dialog and health checks | 993 | 958 | 35 | 0 |
| RDF 1.1, bulk loading | The same files with the more tolerant settings of the bulk loader | 993 | 934 | 59 | 0 |
| SPARQL 1.0 and 1.1 syntax | Accepting valid queries and updates, refusing invalid ones | 371 | 341 | 30 | 0 |
| SHACL Core, health check | Findings shown in the Health report | 98 | 90 | 8 | 0 |
| SHACL Core, full report | The complete validation report from Apache Jena | 98 | 96 | 2 | 0 |
| OWL 2 reasoning | Consistency and entailment with HermiT, and ELK for the EL profile | 605 | 426 | 4 | 175 |
| OWL 2 profiles | DL, EL, QL and RL profile checks | 1420 | 1264 | 156 | 0 |

Of the SPARQL passes, 47 are requests that OntoCode understands but refuses on purpose, such as reading a graph outside the project.

The 175 reasoning checks that do not apply are 157 checks on OWL 2 Full ontologies, which a DL reasoner does not accept, and 18 checks on features ELK does not fully support.

## Known differences

Every known difference is listed with its reason beside the test files:

- [RDF](../ontology-editor/src/test/resources/w3c/rdf11/)
- [SPARQL](../ontology-editor/src/test/resources/w3c/sparql/)
- [SHACL](../ontology-editor/src/test/resources/w3c/shacl-core/)
- [OWL 2](../ontology-reasoner-worker/src/test/resources/w3c/owl2/)

The build fails when a test outside these lists fails. It also fails when a listed test starts to pass, so the lists stay correct. Listed time limits are the only exception.

## Not tested

- SPARQL query results. Queries run in Apache Jena Fuseki, a separate server.
- SHACL-SPARQL, RDF semantics and SPARQL 1.2.
- OWL 2 test cases that W3C has not approved.

## Run the tests

```sh
mvn -pl ontology-editor,ontology-reasoner-worker -am test -Dtest='W3c*Test' -Dsurefire.failIfNoSpecifiedTests=false
```

The test files are stored in this repository, so no network is needed for them. The counts are written to `target/w3c` in each module. Each suite folder has a `SOURCE.txt` with the origin, licence and refresh steps.
