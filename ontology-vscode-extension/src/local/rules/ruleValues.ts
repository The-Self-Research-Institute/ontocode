import * as vscode from 'vscode';
import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { OntologyText } from '../documents';
import { blocksOf, findStatement } from '../places';
import type { RuleFinding } from '../report';
import { escapeForPattern } from '../text/format';

const LONGEST_VALUE = 24;
const LITERAL = /^"([\s\S]*)"(?:@([\w-]+)|\^\^<[^>]+>)?$/;
const LINK = /^<(.+)>$/;

export function valuesToName(findings: RuleFinding[]): Set<RuleFinding> {
    const groups = new Map<string, RuleFinding[]>();
    for (const finding of findings) {
        const key = [finding.iri, finding.shape, finding.path, finding.constraint].join('|');
        groups.set(key, [...(groups.get(key) ?? []), finding]);
    }
    return new Set([...groups.values()].filter(group => group.length > 1).flat().filter(finding => finding.value));
}

export function valueName(value: string): string {
    const link = LINK.exec(value);
    if (link) { return localName(link[1]); }
    const literal = LITERAL.exec(value);
    if (!literal) { return cut(value); }
    const [, text, language] = literal;
    if (value.includes('"^^<')) { return cut(text); }
    return '“' + cut(text) + '”' + (language ? ' (' + language + ')' : '');
}

export function placeOfValue(document: OntologyText, iri: string | null, value: string | null): vscode.Range | undefined {
    if (!iri || !value) { return undefined; }
    const link = LINK.exec(value);
    if (link) { return link[1] === iri ? undefined : findStatement(document, [iri, link[1]]) ?? undefined; }
    const block = blocksOf(document).get(iri);
    if (!block || !LITERAL.test(value)) { return undefined; }
    const match = new RegExp(escapeForPattern(value) + '(?![\\w@^-])').exec(document.getText().slice(block.start, block.end));
    if (!match) { return undefined; }
    const start = block.start + match.index;
    return new vscode.Range(document.positionAt(start), document.positionAt(start + value.length));
}

function cut(text: string): string {
    return text.length > LONGEST_VALUE ? text.slice(0, LONGEST_VALUE - 1) + '…' : text;
}
