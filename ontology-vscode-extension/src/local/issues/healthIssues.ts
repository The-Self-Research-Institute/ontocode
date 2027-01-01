import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { Finding } from '../report';
import { OWL, RDF, RDFS } from '../text/format';
import { IssueDraft, IssueReason, Severity } from './issue';

const HINT_CODES = new Set(['ISOLATED_CLASS', 'UNUSED_PROPERTY', 'LABEL_LANGUAGE']);
const PLAIN_HINTS: Record<string, string> = {
    ISOLATED_CLASS: ' is not linked to any other class and has no members',
    UNUSED_PROPERTY: ' is described, but not used in this file'
};
const SINGULAR: Record<string, string> = { properties: 'property', classes: 'class', 'custom datatypes': 'custom datatype' };

export interface Undeclared {
    amount: number;
    what: string;
    names: string[];
}

export function undeclaredNames(finding: Finding): Undeclared | null {
    const match = /^(\d+) (.+?) are used but never declared: (.+?)\. OWL/.exec(finding.message);
    if (!match) { return null; }
    const names = match[3].replace(/ and \d+ more$/, '').split(', ');
    return { amount: Number(match[1]), what: match[2], names };
}

export function unknownWord(finding: Finding): string | null {
    return /^Unknown OWL word\. (\S+) is not a word/.exec(finding.message)?.[1] ?? null;
}

function betterWord(finding: Finding): string | undefined {
    const [, prefix, name] = /Did you mean (owl|rdfs|rdf):(\w+)\?/.exec(finding.message) ?? [];
    return prefix ? { owl: OWL, rdfs: RDFS, rdf: RDF }[prefix] + name : undefined;
}

export function dataFileIssue(findings: Finding[]): IssueDraft {
    const reasons = findings.map(undeclaredNames).filter((u): u is Undeclared => u !== null).map((u): IssueReason => ({
        text: amountOf(u) + (u.amount === 1 ? ' is' : ' are') + ' described in another file: ' + u.names.join(', ')
            + (u.amount > u.names.length ? ' and ' + (u.amount - u.names.length) + ' more' : ''),
        short: amountOf(u) + ' from elsewhere'
    }));
    return {
        severity: Severity.Hint,
        code: 'DATA_FILE',
        text: 'This file is data, not an ontology',
        reasons,
        reasonsAreExamples: true
    };
}

export function healthIssue(finding: Finding, name: (iri: string) => string): IssueDraft {
    const aboutAnEntity = Boolean(finding.iri) && !finding.iri?.startsWith('urn:');
    const iri = aboutAnEntity ? finding.iri ?? undefined : undefined;
    if (/^Datatype outside OWL 2/.test(finding.message)) { return datatypeIssue(finding, iri); }
    if (finding.code === 'MISSING_LABEL') {
        return { severity: Severity.Problem, code: finding.code, iri, text: localName(finding.iri ?? '') + ' has no label' };
    }
    const undeclared = undeclaredNames(finding);
    const word = unknownWord(finding);
    const message = finding.message.replace(/ in Code view\b/g, ' in the file');
    if (word) {
        return {
            severity: Severity.Problem, code: finding.code, iri: finding.iri ?? undefined, key: finding.message,
            text: message, short: 'Unknown word: ' + word, suggestion: betterWord(finding)
        };
    }
    return {
        severity: HINT_CODES.has(finding.code) ? Severity.Hint : Severity.Problem,
        code: finding.code,
        iri,
        key: finding.message,
        text: (iri ? name(iri) + ': ' : '') + message,
        short: undeclared ? undeclared.amount + ' undeclared ' + wordFor(undeclared)
            : iri && PLAIN_HINTS[finding.code] ? name(iri) + PLAIN_HINTS[finding.code] : undefined
    };
}

function datatypeIssue(finding: Finding, iri: string | undefined): IssueDraft {
    const name = /(\S+:\S+) is used/.exec(finding.message)?.[1] ?? 'One data type';
    const text = name + ' is not on the OWL 2 list of data types. Most tools accept it.';
    return { severity: Severity.Hint, code: 'DATATYPE', iri, key: text, text, short: name + ': not an OWL 2 data type' };
}

function amountOf(undeclared: Undeclared): string {
    return undeclared.amount + ' ' + wordFor(undeclared);
}

function wordFor({ amount, what }: Undeclared): string {
    return amount === 1 ? SINGULAR[what] ?? what : what;
}
