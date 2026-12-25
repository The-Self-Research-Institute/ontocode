import * as path from 'path';
import * as vscode from 'vscode';
import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { OntologyText } from '../documents';
import { Issue, IssueDraft, Severity, finishIssue } from '../issues/issue';
import { plural } from '../numbers';
import { findEntity, findStatement, headerOf } from '../places';
import type { RuleFinding, RuleReport } from '../report';
import { placeOfMistake, placeOfRule } from './rulePlaces';
import type { RuleSource } from './ruleSources';
import { checkWord, plainMessage, shortMessage, shortMistake, statusNote, withoutBrackets } from './ruleWords';

const MOST_UNMATCHED = 10;

export interface RuleRow {
    name: string;
    uri: vscode.Uri;
    note: string;
    unusable: boolean;
    mistakes: number;
    notes: string[];
}

export function ruleResults(document: OntologyText, sources: RuleSource[], reports: RuleReport[]): { issues: Issue[]; rows: RuleRow[] } {
    const issues: Issue[] = [];
    const rows = sources.map((source, i) => {
        const report = reports.find(r => r.n === i);
        if (!report) { return emptyRow(source); }
        const drafts = [...(source.place === 'own' ? mistakes(source, report) : []),
            ...(report.found ?? []).map(finding => findingIssue(document, source, finding))];
        issues.push(...drafts.map(d => ({ ...finishIssue({ ...d, range: d.range ?? headerOf(document) }), fromRules: true })));
        return rowFor(source, report);
    });
    return { issues, rows };
}

function mistakes(source: RuleSource, report: RuleReport): IssueDraft[] {
    const drafts: IssueDraft[] = (report.warnings ?? []).map(text => ({
        severity: Severity.Problem, code: 'RULE_MISTAKE', key: text, text, short: shortMistake(text), range: placeOfMistake(source, text)
    }));
    if (report.refused) {
        const range = placeOfMistake(source, report.refused);
        drafts.push({
            severity: Severity.Problem, code: 'RULES_REFUSED', key: report.refused, text: 'These rules cannot be checked here',
            reasons: [{ text: report.refused, range }], range
        });
    }
    return drafts;
}

function findingIssue(document: OntologyText, source: RuleSource, finding: RuleFinding): IssueDraft {
    const property = withoutBrackets(finding.path);
    const who = finding.label ?? (finding.iri ? localName(finding.iri) : 'Unnamed item');
    const message = plainMessage(finding.message);
    const rule = placeOfRule(source, finding);
    return {
        severity: finding.severity === 'INFO' ? Severity.Hint : Severity.Problem,
        code: 'SHACL',
        key: [source.file, property, finding.constraint, finding.value, finding.message].join('|'),
        iri: finding.iri ?? undefined,
        text: who + (property ? ', ' + localName(property) : '') + ': ' + checkWord(finding),
        reasons: [{ text: message, short: shortMessage(message) }, {
            text: 'Rule in ' + (source.place === 'inside' ? 'this file' : path.basename(source.file)),
            short: rule ? 'the rule' : undefined,
            range: rule,
            uri: rule && source.place === 'nearby' ? vscode.Uri.file(source.file) : undefined
        }],
        range: placeOf(document, finding.iri, property)
    };
}

function placeOf(document: OntologyText, iri: string | null, property: string): vscode.Range | undefined {
    if (!iri) { return undefined; }
    return (property ? findStatement(document, [iri, property]) : null) ?? findEntity(document, iri) ?? undefined;
}

function emptyRow(source: RuleSource): RuleRow {
    return { name: nameOf(source), uri: vscode.Uri.file(source.file), note: 'could not be checked', unusable: false, mistakes: 0, notes: [] };
}

function rowFor(source: RuleSource, report: RuleReport): RuleRow {
    const own = source.place === 'own';
    const warnings = report.warnings ?? [];
    const unmatched = report.unmatched ?? [];
    const unusable = Boolean(report.refused) || Boolean(report.status && report.status !== 'COMPLETE');
    return {
        ...emptyRow(source),
        unusable,
        mistakes: own ? warnings.length : 0,
        note: noteFor(report, own, unusable),
        notes: [
            ...(report.refused ? [report.refused] : []),
            ...(own ? [] : warnings.map(w => 'In the rules: ' + w)),
            ...unmatched.map(name => '“' + name + '” matches nothing in this file'),
            ...(unmatched.length === MOST_UNMATCHED ? ['Only the first ' + MOST_UNMATCHED + ' of these are shown'] : [])
        ]
    };
}

function noteFor(report: RuleReport, own: boolean, unusable: boolean): string {
    if (report.refused) { return 'not used'; }
    if (unusable) { return statusNote(report); }
    const warnings = report.warnings?.length ?? 0;
    const found = report.found?.length ?? 0;
    if (own && warnings) { return plural(warnings, 'mistake') + ' in the rules'; }
    if (found) { return plural(found, 'problem'); }
    return own && report.unmatched?.length ? 'no mistakes found' : 'no problems';
}

function nameOf(source: RuleSource): string {
    return source.place === 'inside' ? 'Rules saved in this file' : path.basename(source.file);
}
