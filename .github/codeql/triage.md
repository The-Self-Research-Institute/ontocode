# CodeQL triage

Scan: CodeQL default Java and JavaScript suites, `build-mode: none`, CodeQL CLI 2.27.7, 20 Dec 2026.
All 28 open alerts on the snapshot now have a code change (see "Fixed").
Model file `.github/codeql/extensions/ontocode-java-models` tells CodeQL that `SegmentIds.require` validates ids before they reach an internal URL.

## Fixed

| Alerts | Rule | Change |
|---|---|---|
| 26, 40, 50-57, 62, 63 | java/path-injection | `DraftPublishMergeService.writeBaselineSnapshot` now builds the file path with `ProjectPaths.within`, so it cannot leave the project folder. Test: `BaselineSnapshotPathTest`. |
| 103 | java/polynomial-redos | Contact email check is plain linear code (`ContactEmail`). Test: `ContactEmailTest`. |
| 104 | java/polynomial-redos | Manchester "data filler" hint is plain linear code (`DataFillerTail`). Test: `DataFillerTailTest`. |
| 65, 66, 67, 68 | java/ssrf | Project and rule ids are checked by `SegmentIds.require` (rejects `.`, `..`, `/`, `\`, `%`, control characters, over 128 characters) before they are put into internal URLs. Tests: `SegmentIdsTest`, `SwrlRuleClientIdGuardTest`, `EditorSizeProbeTest`, `LocalProfileLoaderTest`. |
| 13 | js/insecure-randomness | End-to-end script uses `crypto.randomUUID()`. |
| 16 | js/incomplete-url-substring-sanitization | Test compares the predicate exactly. |
| 5 | js/clear-text-storage-of-sensitive-data | The auth server returns the session id as `profile.sessionSubject` at sign-in and refresh. The webview stores that value and no longer reads it out of the token. Tests: `AuthSessionsTest`, `clientSession.test.ts`. |
| 64 | java/ssrf | `ProjectShareService.getEmailFromUsername` sends the username in a POST body; the address is the configured auth URL plus a fixed path. Auth keeps the old GET route for services not yet updated. Tests: `ProjectShareAuthLookupTest`, `InternalUserControllerTest`. |
| 69 | java/ssrf | Import by URL blocks private addresses on every hop, on Desktop too. An administrator can approve private servers by name (`ontocode.imports.allowed-hosts`, on Desktop the environment variable `ONTOCODE_PRIVATE_IMPORT_HOSTS`); a redirect to an unapproved private server is still refused. Tests: `SafeUrlFetchTest`, `OntologyImportsTest`, `ImportFetcherTest`. |
| 70, 71, 72 | java/spring-disabled-csrf-protection | Browser sign-in, refresh, sign-out and email verification need a CSRF cookie and matching header. VS Code sends no cookies and is unchanged. Desktop requires its per-launch key. Tests: `BrowserCsrfTest`, `BrowserSessionHttpTest`, `GatewayCorsConfigTest`, `DesktopBrowserGuardFilterTest`. |
| 73 | java/spring-disabled-csrf-protection | The plugin service asks for a CSRF token when a request carries cookies and no bearer token. Test: `PluginCsrfTest`. |
| 102 | java/regex-injection | Search uses RE2/J, whose running time grows linearly with the text. Lookahead, backreferences, possessive quantifiers and nested character classes return an error. Tests: `SearchMatcherBudgetTest`, `RegexSearchSafetyTest`. |

## Release notes

- Deploy the web app, gateway and auth service together: an older web page does not send the CSRF header, so its sign-in and refresh are refused until it is reloaded.
- Desktop users who import from a private server must set `ONTOCODE_PRIVATE_IMPORT_HOSTS` (comma-separated host names).
