# CodeQL triage

Scan: CodeQL default Java and JavaScript suites, `build-mode: none`, CodeQL CLI 2.27.7, 20 Dec 2026.
Of 28 open alerts on the snapshot, 20 were fixed in code (see "Fixed"). The 8 below stay open on purpose, each with a reason and a follow-up.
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

## Open, with decision

| Alert | Rule | Location | Decision | Reason | Evidence | Follow-up |
|---|---|---|---|---|---|---|
| 5 | js/clear-text-storage-of-sensitive-data | `webview-src/utils/appStorage.ts` | Won't fix for now (GitHub reason: false positive) | The stored value is the session subject, a random id read from the token's `sub` claim. It is not a credential. The access token itself stays in memory. The id is needed so a reloaded tab can send `X-Session-Subject` on refresh. | `appStorage.ts`, `clientSession.ts` (`subject`) | Return the session subject in the login and refresh response so the client no longer decodes the token. |
| 64 | java/ssrf | `ProjectShareService.getEmailFromUsername` | False positive | Host and path come from configuration (`authServiceUrl`) and a constant path. The username is only a URL-encoded query value. Blank, over-long and control-character names are not sent. | `ProjectShareAuthLookupTest` | None. |
| 69 | java/ssrf | `SafeUrlFetch.fetchOnce` | Used by design, guarded | This is the import-by-URL feature, so the URL is user input on purpose. Only http and https are accepted. Resolved addresses are checked in the HTTP client's DNS resolver, so loopback, private, link-local, multicast and mapped IPv6 forms are refused at connect time, including after redirects. At most 5 redirects, a size limit and a slow-body cutoff apply. | `SafeUrlFetchTest` (45 tests: internal and non-http addresses, redirect to an internal address, host allow-list, size limit, slow sender, IPv6 forms) | None. CodeQL cannot model a check made inside the DNS resolver. |
| 70 | java/spring-disabled-csrf-protection | `ontology-auth` `SecurityConfig`, Desktop branch | Accepted risk, follow-up planned | Desktop has no accounts: every request is the synthetic local user, so there is no session or credential for a forged request to ride on. The backend listens on `127.0.0.1` only. Residual risk: the local API has no Origin check, so a web page open in the user's browser can still send requests to it. JSON endpoints need a preflight that is not granted, but form and multipart endpoints are not covered by that. | `SecurityConfig`, `electron-app/services/ServiceManager.js` (`--server.address=127.0.0.1`) | Add an Origin check in Desktop mode and test it. |
| 71 | java/spring-disabled-csrf-protection | `ontology-auth` `SecurityConfig`, server branch | False positive | The API is stateless and authenticated by a bearer token in the `Authorization` header, which browsers do not attach on their own. The only cookie is the refresh cookie `__Host-ontocode-refresh` (HttpOnly, Secure, SameSite=Strict, no Domain), used on four routes. `AuthSessions.requireBrowser` also requires `X-Session-Client: web`, `Sec-Fetch-Site` of same-origin or same-site, and an allowed `Origin`. | `AuthSessionsTest` (`crossSiteAndImpersonatedNativeRequestsAreRejected`, `browserRequestsFromOtherSitesOrWithoutTheWebMarkerAreRejected`, `anotherSiblingCannotUseTheSessionCookie`, `staleTabCannotRefreshOrSignOutAnotherSession`) | None. |
| 72 | java/spring-disabled-csrf-protection | `ontology-gateway` `SecurityConfig` | False positive | The gateway has no form login or basic auth and does not read or set cookies. It checks the bearer token. Cookie routes are covered under 71. | `GatewayAuthFilter`, `GatewayCorsConfig` | None. |
| 73 | java/spring-disabled-csrf-protection | `ontology-plugin-service` `SecurityConfig` | False positive | Stateless, bearer token only, no cookies. | `SecurityConfig` | None. |
| 102 | java/regex-injection | `SearchMatcher` | Used by design, bounded | Regex search is a feature. The pattern is limited to 200 characters. Each match call has 200 ms and a whole request shares 2 s, enforced by `DeadlineCharSequence`; running over returns a 400 (`SearchTimeoutException`). | `RegexSearchSafetyTest` (43), `SearchMatcherBudgetTest` (10) | None. CodeQL only treats `Pattern.quote` as safe. |

## Not yet done

- The 8 alerts above are not dismissed in GitHub code scanning. The official repository has no CodeQL results while Actions are blocked; these decisions have to be re-entered there once scanning runs.
