export type ProfileState = 'conforms' | 'violates' | 'indeterminate';

export interface ProfileViolation {
  kind: string;
  message: string;
  axiom: string | null;
  entityIri: string | null;
  axiomType: string | null;
  label: string | null;
  detail: string | null;
  source: string | null;
}

export interface ProfileResult {
  profile: string;
  name: string;
  state: ProfileState;
  reason: string | null;
  violationCount: number;
  shown: number;
  truncated: boolean;
  violations: ProfileViolation[];
}

export interface ProfileReport {
  complete: boolean;
  inputComplete: boolean;
  revisionCurrent: boolean | null;
  checkedAt: string | null;
  incompleteReasons: string[];
  axiomCount: number;
  refused: boolean;
  excludedRules: number;
  profiles: ProfileResult[];
  scope: 'saved' | 'draft';
  ontologyRevision: number | null;
}

export type Submitted = { kind: 'inline'; report: ProfileReport } | { kind: 'job'; jobId: string };

const STATES: ProfileState[] = ['conforms', 'violates', 'indeterminate'];

const num = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;

const text = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null);

function parseViolation(raw: any): ProfileViolation {
  return {
    kind: text(raw?.kind) ?? 'Violation',
    message: text(raw?.message) ?? '',
    axiom: text(raw?.axiom),
    entityIri: text(raw?.entityIri),
    axiomType: text(raw?.axiomType),
    label: text(raw?.label),
    detail: text(raw?.detail),
    source: text(raw?.source),
  };
}

function parseResult(raw: any): ProfileResult {
  const state = STATES.includes(raw?.state) ? (raw.state as ProfileState) : 'indeterminate';
  const violations = Array.isArray(raw?.violations) ? raw.violations.map(parseViolation) : [];
  return {
    profile: text(raw?.profile) ?? '?',
    name: text(raw?.name) ?? text(raw?.profile) ?? 'OWL 2 profile',
    state,
    reason: text(raw?.reason),
    violationCount: num(raw?.violationCount, violations.length),
    shown: violations.length,
    truncated: raw?.truncated === true,
    violations,
  };
}

export function parseReport(raw: any): ProfileReport {
  if (!raw || !Array.isArray(raw.profiles)) {
    throw new Error('The profile check returned an unexpected answer.');
  }
  return {
    complete: raw.complete === true,
    inputComplete: typeof raw.inputComplete === 'boolean' ? raw.inputComplete : raw.complete === true,
    revisionCurrent: typeof raw.revisionCurrent === 'boolean' ? raw.revisionCurrent : null,
    checkedAt: text(raw.checkedAt),
    incompleteReasons: Array.isArray(raw.incompleteReasons) ? raw.incompleteReasons.map(String) : [],
    axiomCount: num(raw.axiomCount),
    refused: raw.refused === true,
    excludedRules: num(raw.excludedRules),
    profiles: raw.profiles.map(parseResult),
    scope: raw.scope === 'draft' ? 'draft' : 'saved',
    ontologyRevision: typeof raw.ontologyRevision === 'number' ? raw.ontologyRevision : null,
  };
}

export function parseSubmitted(body: any): Submitted {
  if (body?.async === false && body.result) {
    return { kind: 'inline', report: parseReport(body.result) };
  }
  const jobId = body?.jobId ?? body?.taskId;
  if (typeof jobId === 'string' && jobId.length > 0) {
    return { kind: 'job', jobId };
  }
  throw new Error('The profile check could not be started.');
}

export function resultTitle(result: ProfileResult, report?: ProfileReport): string {
  if (result.state === 'conforms') return 'Fits';
  if (result.state === 'violates') {
    const n = result.violationCount;
    return `Does not fit (${n} ${n === 1 ? 'problem' : 'problems'})`;
  }
  if (report?.refused) return 'Not loaded';
  return report?.inputComplete ? 'Not checked' : 'Not final';
}

export function scopeLine(report: ProfileReport): string {
  if (report.refused) return report.scope === 'draft' ? 'Your draft was not loaded.' : 'The saved version was not loaded.';
  if (report.scope === 'draft') {
    const draft = 'Checked your draft (unsaved changes).';
    return report.revisionCurrent === false ? `${draft} The draft has been edited since, so check again.` : draft;
  }
  const base = report.ontologyRevision === null
    ? 'Checked the saved version.'
    : `Checked the saved version (revision ${report.ontologyRevision}).`;
  return report.revisionCurrent === false ? `${base} A newer version has been saved since, so check again.` : base;
}

export function sizeLine(report: ProfileReport): string | null {
  return report.refused ? null : `${report.axiomCount} axioms.`;
}

export function coverageNote(report: ProfileReport): string | null {
  const n = report.excludedRules;
  if (report.refused || n <= 0) return null;
  const rules = n === 1 ? '1 disabled or query rule was' : `${n} disabled or query rules were`;
  return `${rules} left out, as in the reasoner, so the answers cover the ontology without them.`;
}

export function finishedLine(report: ProfileReport): string | null {
  if (report.refused || !report.checkedAt) return null;
  const when = new Date(report.checkedAt);
  return Number.isNaN(when.getTime()) ? null : `Finished at ${when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
}

export function truncationLine(result: ProfileResult): string | null {
  return result.truncated ? `Showing the first ${result.shown} of ${result.violationCount}.` : null;
}

export function shortName(iri: string | null): string {
  if (!iri) return 'Whole ontology';
  const cut = Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/'));
  const tail = cut >= 0 ? iri.slice(cut + 1) : iri;
  return tail.length > 0 ? tail : iri;
}

export function incompleteNote(report: ProfileReport): string | null {
  if (report.complete) return null;
  if (report.refused) return 'Nothing was checked.';
  if (!report.inputComplete && report.profiles.some((p) => p.state === 'violates')) {
    return 'The ontology was not read completely, so there may be more problems than the ones listed. The profiles marked Does not fit are final.';
  }
  if (!report.inputComplete) {
    return 'This result is not final because the ontology was not read completely. Nothing is reported as fitting until it is.';
  }
  return 'Some profiles were not checked. The ones marked Fits or Does not fit finished and are final.';
}

export interface ProfileRunDeps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  poll: <T>(
    jobId: string,
    check: () => Promise<T | undefined>,
    options: { timeoutMs: number; timeoutMessage: string; signal?: AbortSignal },
  ) => Promise<T>;
  signal?: AbortSignal;
  onJob?: (jobUrl: string) => void;
}

const TIMEOUT_MS = 15 * 60 * 1000;

async function errorText(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => null);
  const message = body?.error || body?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
}

export async function runProfileCheck(
  deps: ProfileRunDeps,
  apiBase: string,
  projectId: string,
  draftUserId?: string,
): Promise<ProfileReport> {
  const base = apiBase.replace(/\/$/, '');
  const response = await deps.fetch(`${base}/plugin-service/api/reasoner/${encodeURIComponent(projectId)}/owl-profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draftUserId ? { userId: draftUserId } : {}),
    signal: deps.signal,
  });
  if (!response.ok) {
    throw new Error(await errorText(response, `The profile check failed (${response.status}).`));
  }
  const submitted = parseSubmitted(await response.json());
  if (submitted.kind === 'inline') {
    return submitted.report;
  }
  const jobUrl = `${base}/api/dl-query/jobs/${encodeURIComponent(submitted.jobId)}`;
  deps.onJob?.(jobUrl);
  const job = await deps.poll<any>(submitted.jobId, async () => {
    const res = await deps.fetch(jobUrl, { signal: deps.signal });
    if (!res.ok) {
      throw new Error(await errorText(res, `Checking the job failed (${res.status}).`));
    }
    const body = await res.json();
    const status = String(body?.status ?? '').toUpperCase();
    if (status === 'COMPLETED') return body;
    if (status === 'FAILED') throw new Error(body?.error || 'The profile check failed.');
    return undefined;
  }, { timeoutMs: TIMEOUT_MS, timeoutMessage: 'The profile check timed out.', signal: deps.signal });
  return parseReport(job);
}

export async function cancelProfileJob(fetchFn: ProfileRunDeps['fetch'], jobUrl: string): Promise<boolean> {
  try {
    const response = await fetchFn(jobUrl, { method: 'DELETE' });
    if (!response.ok) return false;
    const body = (await response.json().catch(() => null)) as { cancelled?: unknown; status?: unknown } | null;
    return body?.cancelled === true || body?.status === 'COMPLETED' || body?.status === 'FAILED';
  } catch {
    return false;
  }
}

export function reasonerHint(report: ProfileReport): string | null {
  const el = report.profiles.find((p) => p.profile === 'EL');
  if (!el) return null;
  if (el.state === 'conforms') return 'ELK can reason over this whole ontology because it fits EL.';
  if (el.state === 'violates') return 'ELK would skip the parts that do not fit EL, so its answers may be incomplete.';
  return null;
}

const UNDECLARED = /^Use of undeclared (.+)$/i;

export function fixHint(message: string): string | null {
  const found = UNDECLARED.exec(message.trim());
  return found ? `To fix: add each listed ${found[1].toLowerCase()} to the ontology so it is declared, then check again.` : null;
}

export interface ViolationGroup {
  key: string;
  axiomType: string | null;
  message: string;
  items: ProfileViolation[];
}

export function groupViolations(violations: ProfileViolation[]): ViolationGroup[] {
  const groups = new Map<string, ViolationGroup>();
  for (const v of violations) {
    const key = `${v.kind}|${v.axiomType ?? ""}|${v.message}`;
    const found = groups.get(key);
    if (found) found.items.push(v);
    else groups.set(key, { key, axiomType: v.axiomType, message: v.message, items: [v] });
  }
  return [...groups.values()].sort((a, b) => b.items.length - a.items.length);
}
