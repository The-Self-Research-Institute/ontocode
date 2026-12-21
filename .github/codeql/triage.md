# CodeQL triage

Scan: CodeQL default Java and JavaScript suites, `build-mode: none`, CodeQL CLI 2.27.7, 20 Dec 2026.
Of 28 open alerts on the snapshot, 22 were fixed in code (see "Fixed"). The 6 below stay open on purpose, each with a reason.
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

## Open, with decision

| Alert | Rule | Location | Decision | Reason | Evidence | Follow-up |
|---|---|---|---|---|---|---|
| 69 | java/ssrf | `SafeUrlFetch.fetchOnce` | Used by design, guarded | This is the import-by-URL feature, so the URL is user input on purpose. Only http and https are accepted. Resolved addresses are checked in the HTTP client's DNS resolver, so loopback, private, link-local, multicast and mapped IPv6 forms are refused at connect time, including after redirects. At most 5 redirects, a size limit and a slow-body cutoff apply. | `SafeUrlFetchTest` (45 tests: internal and non-http addresses, redirect to an internal address, host allow-list, size limit, slow sender, IPv6 forms) | None. CodeQL cannot model a check made inside the DNS resolver. |
| 70 | java/spring-disabled-csrf-protection | `ontology-auth` `SecurityConfig`, Desktop branch | False positive | Desktop has no accounts or session cookies. The backend listens on `127.0.0.1` only. `DesktopBrowserGuardFilter` runs before Spring Security in the Desktop JVM and refuses any request with browser headers (`Origin`, `Sec-Fetch-*`, a browser user agent) unless it carries the per-launch key that only the OntoCode window gets. | `DesktopBrowserGuardFilterTest`, `DesktopBrowserGuardTest`, `electron-app/services/DesktopGuard.js` | None. |
| 71 | java/spring-disabled-csrf-protection | `ontology-auth` `SecurityConfig`, server branch | False positive | The API is stateless and authenticated by a bearer token in the `Authorization` header, which browsers do not attach on their own. The only cookie is the refresh cookie `__Host-ontocode-refresh` (HttpOnly, Secure, SameSite=Strict, no Domain), used on four routes. `AuthSessions.requireBrowser` also requires `X-Session-Client: web`, `Sec-Fetch-Site` of same-origin or same-site, and an allowed `Origin`. | `AuthSessionsTest` (`crossSiteAndImpersonatedNativeRequestsAreRejected`, `browserRequestsFromOtherSitesOrWithoutTheWebMarkerAreRejected`, `anotherSiblingCannotUseTheSessionCookie`, `staleTabCannotRefreshOrSignOutAnotherSession`) | None. |
| 72 | java/spring-disabled-csrf-protection | `ontology-gateway` `SecurityConfig` | False positive | The gateway has no form login or basic auth and does not read or set cookies. It checks the bearer token. Cookie routes are covered under 71. | `GatewayAuthFilter`, `GatewayCorsConfig` | None. |
| 73 | java/spring-disabled-csrf-protection | `ontology-plugin-service` `SecurityConfig` | False positive | Stateless, bearer token only, no cookies. | `SecurityConfig` | None. |
| 102 | java/regex-injection | `SearchMatcher` | Used by design, bounded | Regex search is a feature. The pattern is limited to 200 characters. Each match call has 200 ms and a whole request shares 2 s, enforced by `DeadlineCharSequence`; running over returns a 400 (`SearchTimeoutException`). | `RegexSearchSafetyTest` (43), `SearchMatcherBudgetTest` (10) | None. CodeQL only treats `Pattern.quote` as safe. |

## Not yet done

- The 6 alerts above are not dismissed in GitHub code scanning. The official repository has no CodeQL results while Actions are blocked; these decisions have to be re-entered there once scanning runs.
