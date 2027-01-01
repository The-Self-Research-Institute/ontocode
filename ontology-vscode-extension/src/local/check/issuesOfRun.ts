import { OntologyText, TextSnapshot } from '../documents';
import { buildIssues } from '../issues/buildIssues';
import { Issue, Severity } from '../issues/issue';
import type { CheckReport, Reasoning, ThoroughReport } from '../report';
import { CheckedFile } from './checkedFile';
import { fileIssues } from './fileIssues';

export function setIssues(file: CheckedFile, document: OntologyText): void {
    const { issues, leftOut } = issuesOf(document, file.report, file.nearby, true, !file.unchecked && !file.large && !file.failure);
    file.issues = [...fileIssues(document, file.report, file.failure, file.memory), ...issues];
    file.leftOut = leftOut;
}

export function addThoroughIssues(file: CheckedFile, document: OntologyText, report: ThoroughReport): void {
    const found = newContradictions(file.issues, document, file.report, report, file.nearby, true);
    file.issues = [...found.map(issue => ({ ...issue, fromThorough: true })), ...file.issues];
}

export function markNew(file: CheckedFile, older: CheckReport | null, since: string): void {
    file.comparing = false;
    file.since = older ? since : '';
    const text = file.older?.text;
    const document = text === null || text === undefined ? null : new TextSnapshot(file.file, text);
    const before = older ? new Set(issuesOf(document, older, file.nearby, false, document !== null).issues.map(i => i.id)) : null;
    for (const issue of file.issues.filter(i => !i.fromRules)) { issue.isNew = before !== null && !before.has(issue.id); }
}

export function issuesOfTrial(file: CheckedFile, text: string, quick: CheckReport, thorough: ThoroughReport | null): Issue[] {
    const document = new TextSnapshot(file.file, text);
    const { issues } = issuesOf(document, quick, file.nearby, false, true);
    return thorough?.consistent !== undefined
        ? [...issues, ...newContradictions(issues, document, quick, thorough, file.nearby, false)]
        : issues;
}

function newContradictions(known: Issue[], document: OntologyText, report: CheckReport, reasoning: Reasoning,
    nearby: OntologyText[], withPlaces: boolean): Issue[] {
    const ids = new Map(known.map(i => [i.id, i]));
    const { consistent, impossible, why, follows } = reasoning;
    const onlyReasoning = { ...report, findings: [], missing: [], consistent, impossible, why, follows };
    const serious = issuesOf(document, onlyReasoning, nearby, withPlaces, false).issues
        .filter(i => i.severity === Severity.Serious);
    for (const found of serious) {
        const before = ids.get(found.id);
        if (before && found.reasons.length && found.iri === before.iri) {
            const { reasons, clash, range, cause, heading, explained } = found;
            Object.assign(before, { reasons, clash, range, cause, heading, explained });
        }
    }
    return serious.filter(i => !ids.has(i.id));
}

function issuesOf(text: OntologyText | null, report: CheckReport, nearby: OntologyText[], withPlaces: boolean,
    checkNames: boolean): { issues: Issue[]; leftOut: number } {
    return buildIssues({
        text, nearby, withPlaces,
        entities: report.entities ?? [],
        findings: report.findings ?? [],
        deprecated: report.deprecated ?? [],
        missing: report.missing ?? [],
        allImportsFound: Boolean(report.solved),
        checkNames: checkNames && !report.error,
        consistent: report.consistent,
        impossible: report.impossible,
        why: report.why,
        follows: report.follows
    });
}
