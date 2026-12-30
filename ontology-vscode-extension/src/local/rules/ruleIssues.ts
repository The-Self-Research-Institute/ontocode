import * as path from 'path';
import * as vscode from 'vscode';
import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { OntologyText } from '../documents';
import { Issue, IssueDraft, Severity, finishIssue } from '../issues/issue';
import { plural } from '../numbers';
import { findEntity, findStatement, headerOf } from '../places';
import type { RuleFinding, RuleReport } from '../report';
import { fitsEverywhere } from '../text/edits';
import { SHACL } from '../text/format';
import { placeOfMistake, placeOfRule, placesOfWord, usesOfWord } from './rulePlaces';
import { isCheck, repairOf } from './ruleRepairs';
import type { RuleSource } from './ruleSources';
import { placeOfValue, valueName, valuesToName } from './ruleValues';
import { checkWord, plainMessage, plainRefusal, shortMessage, shortMistake, statusNote, withoutBrackets } from './ruleWords';

const MOST_UNMATCHED = 10;

export interface RuleRow {
    name: string;
    sameFile: boolean;
    uri: vscode.Uri;
    note: string;
    unusable: boolean;
    faulty: boolean;
    notes: string[];
}

export function ruleResults(document: OntologyText, sources: RuleSource[], reports: RuleReport[]): { issues: Issue[]; rows: RuleRow[] } {
    const issues: Issue[] = [];
    const rows = sources.flatMap((source, i) => {
        const report = reports.find(r => r.n === i);
        if (!report) { return [emptyRow(source)]; }
        const named = valuesToName(report.found ?? []);
        const drafts = [...(source.place === 'own' ? mistakes(source, report) : []),
            ...(report.found ?? []).map(finding => findingIssue(document, source, finding, named.has(finding)))];
        issues.push(...drafts.map(d => ({ ...finishIssue({ ...d, range: d.range ?? headerOf(document) }), fromRules: true })));
        return holdsNoRules(report) ? [] : [rowFor(source, report)];
    });
    return { issues, rows };
}

function holdsNoRules(report: RuleReport): boolean {
    return report.rules === 0 && !report.refused && !report.warnings?.length;
}

function mistakes(source: RuleSource, report: RuleReport): IssueDraft[] {
    const drafts = (report.warnings ?? []).map(text => mistake(source, text));
    if (report.refused) {
        const range = placeOfMistake(source, report.refused);
        drafts.push({
            severity: Severity.Problem, code: 'RULES_REFUSED', key: report.refused, text: 'These rules cannot be checked here',
            reasons: [{ text: plainRefusal(report.refused), range }], range
        });
    }
    return drafts;
}

function mistake(source: RuleSource, text: string): IssueDraft {
    const base = { severity: Severity.Problem, code: 'RULE_MISTAKE', key: text, cause: { key: text, text } };
    const [, word] = /^sh:(\S+) is not a SHACL term/.exec(text) ?? [];
    if (!word) { return { ...base, text, short: shortMistake(text), range: placeOfMistake(source, text) }; }
    const places = placesOfWord(source, SHACL + word);
    const found = repairOf(word);
    const starts = usesOfWord(source, SHACL + word).map(use => use.start);
    const repair = found.suggestion && !fitsEverywhere(source.text, starts, found.suggestion) ? {} : found;
    const better = (repair.splitInto ?? [repair.suggestion ?? '']).map(iri => 'sh:' + localName(iri)).join(' and ');
    return {
        ...base, ...repair, iri: SHACL + word, range: places[0], reasonsAreExamples: true,
        short: isCheck(repair) ? plural(places.length, 'check never runs', 'checks never run') + ', because of “sh:' + word + '”' : 'sh:' + word + ': unknown SHACL word',
        text: 'SHACL has no word “sh:' + word + '”, so checkers skip it without a warning.' + (repair.suggestion || repair.splitInto ? ' Did you mean ' + better + '?' : ''),
        reasons: places.map(range => ({ text: 'used here', range }))
    };
}

function findingIssue(document: OntologyText, source: RuleSource, finding: RuleFinding, withValue: boolean): IssueDraft {
    const property = withoutBrackets(finding.path);
    const who = finding.label ?? (finding.iri ? localName(finding.iri) : 'Unnamed item');
    const message = plainMessage(finding.message);
    const rule = placeOfRule(source, finding);
    const value = finding.valueHasNoType && finding.value ? localName(withoutBrackets(finding.value)) : '';
    const what = (property ? localName(property) + ': ' : '') + checkWord(finding);
    return {
        cause: { key: [source.file, finding.shape, finding.path, finding.constraint].join('|'), text: what },
        severity: finding.severity === 'INFO' ? Severity.Hint : Severity.Problem,
        code: 'SHACL',
        key: [source.file, property, finding.constraint, finding.value, finding.message].join('|'),
        iri: finding.iri ?? undefined,
        text: who + (property ? ', ' + localName(property) : '')
            + (withValue && finding.value ? ' ' + valueName(finding.value) : '') + ': ' + checkWord(finding),
        reasons: [{ text: message, short: shortMessage(message), range: placeOfValue(document, finding.iri, finding.value) }, {
            text: 'Rule in ' + (source.place === 'inside' ? 'this file' : path.basename(source.file)),
            short: rule ? 'the rule' : undefined,
            range: rule,
            uri: rule && source.place === 'nearby' ? vscode.Uri.file(source.file) : undefined
        }, ...(value ? [{
            text: 'Nothing here says what ' + value + ' is. If another file describes it, import that file with owl:imports.',
            short: 'nothing here says what ' + value + ' is'
        }] : [])],
        range: placeOf(document, finding.iri, property)
    };
}

function placeOf(document: OntologyText, iri: string | null, property: string): vscode.Range | undefined {
    if (!iri) { return undefined; }
    return (property ? findStatement(document, [iri, property]) : null) ?? findEntity(document, iri) ?? undefined;
}

function emptyRow(source: RuleSource): RuleRow {
    return {
        name: nameOf(source), sameFile: source.place !== 'nearby', uri: vscode.Uri.file(source.file), note: 'could not be checked', unusable: true, faulty: false, notes: []
    };
}

function rowFor(source: RuleSource, report: RuleReport): RuleRow {
    const own = source.place === 'own';
    const warnings = report.warnings ?? [];
    const unmatched = report.unmatched ?? [];
    const unusable = Boolean(report.refused) || Boolean(report.status && report.status !== 'COMPLETE');
    return {
        ...emptyRow(source),
        unusable,
        faulty: !own && warnings.length > 0,
        note: noteFor(report, own, unusable),
        notes: [
            ...(report.refused ? [plainRefusal(report.refused)] : []),
            ...(report.missing ?? []).map(iri => 'It imports a file that is not in this folder: ' + iri),
            ...(report.undecided ? [plural(report.undecided, 'result') + ' left open, because an imported file is not here'] : []),
            ...(own ? [] : warnings.map(w => 'In the rules: ' + w)),
            ...unmatched.map(name => '“' + name + '” matches nothing in this file'),
            ...(unmatched.length === MOST_UNMATCHED ? ['Only the first ' + MOST_UNMATCHED + ' of these are shown'] : [])
        ]
    };
}

function noteFor(report: RuleReport, own: boolean, unusable: boolean): string {
    if (report.refused) { return 'not used'; }
    if (unusable) { return statusNote(report); }
    if (report.undecided && !report.found?.length) { return plural(report.undecided, 'result') + ' left open'; }
    const warnings = report.warnings?.length ?? 0;
    const found = report.found?.length ?? 0;
    if (own && warnings) { return plural(warnings, 'mistake') + ' in the rules'; }
    if (warnings) { return (found ? plural(found, 'problem') : 'no problems') + ', but ' + plural(warnings, 'mistake') + ' in these rules'; }
    if (found) { return plural(found, 'problem'); }
    return own && report.unmatched?.length ? 'no mistakes found' : 'no problems';
}

function nameOf(source: RuleSource): string {
    return source.place === 'nearby' ? path.basename(source.file) : 'the rules in this file';
}
