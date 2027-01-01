# Licence decisions

Most packages have one clear licence. This page lists the few where we had to choose or where a scanner is misleading. The full list is in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md). The rules our build checks are in `licence-policy/policy.json` in the source code.

## Packages that offer a choice

| Package | Offered under | We use it under |
| --- | --- | --- |
| OWL API | Apache-2.0 or LGPL-3.0 | Apache-2.0 |
| Logback | EPL-2.0 or LGPL-2.1 | EPL-2.0 |
| DOMPurify | Apache-2.0 or MPL-2.0 | Apache-2.0 |
| vis-network, vis-data, vis-util, keycharm | Apache-2.0 or MIT | Apache-2.0 |
| Jakarta Annotations, JSON and Mail, Angus Mail | EPL-2.0 or GPL-2.0 with Classpath Exception (Mail also BSD-3-Clause) | EPL-2.0 |
| Eclipse Collections | EPL-1.0 or BSD-3-Clause | EPL-1.0 |

## LGPL libraries

HermiT, JFact, OWL Explanation, trove4j, OWL API telemetry and java-getopt are LGPL. We ship them unchanged, each in its own jar file, so anyone can replace them. The steps, licence texts and source links are in [lgpl](lgpl/README.md). Any other LGPL library fails our build check.

The reasoner called "FaCT++" in older versions is JFact, a Java version of it.

## SWRLAPI

SWRLAPI is BSD-2-Clause. We ship it with two parts removed: the bundled JEP maths library, which is GPL, and the SWRLAPI maths functions that need it.

Some scanners also report GPL-2.0 for SWRLAPI. We searched the source code of the version we ship, 3.0.0, and of its Drools engine, and found no GPL text. One file, `NaturalOrderComparator.java`, has its own BSD-style and zlib-style notices, and both allow this use.

## Not shipped

- **Openllet and Pellet** (AGPL): the build rejects them.
- **JEP** (GPL): removed from SWRLAPI, and the build rejects it.
- **Build tools** such as `app-builder-lib` (LGPL) and `@secretlint` (reported as GPL by FOSSA) are used only to build OntoCode.
- **`licenses/lgpl/*.txt`** are licence texts. FOSSA reports them as if they were code.
