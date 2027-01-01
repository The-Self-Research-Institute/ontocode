import * as vscode from 'vscode';
import { localName } from '../../webview-src/utils/healthLabelSuggestion';
import type { OntologyText } from './documents';
import { RDF, escapeForPattern, formatOf } from './text/format';
import { scanTurtle } from './text/turtleScan';
import { scanXml } from './text/xmlScan';

export interface Block {
    start: number;
    nameEnd: number;
    end: number;
    main: boolean;
}

const MOST_LINES_IN_A_BLOCK = 80;
const HEADER_LINES = 400;
const DESCRIPTIONS = [
    ['^\\s*(?:Class|ObjectProperty|DataProperty|AnnotationProperty|Individual):\\s*\\S*[#/:]', '(?![\\w-])'],
    ['Declaration\\(\\w+\\([^)\\n]*[#/:]', '>?\\)\\)'],
    ['<Declaration>\\s*<\\w+ \\w+="[^"]*[#/:]?', '"'],
    ['"@id"\\s*:\\s*"[^"]*[#/:]', '"'],
    ['^\\s*"[^"]*[#/:]', '"\\s*:\\s*\\{']
];
interface Outline {
    version: number;
    blocks: Map<string, Block>;
    every: Map<string, Block[]>;
}

const outlines = new WeakMap<OntologyText, Outline>();

export function blocksOf(document: OntologyText): Map<string, Block> {
    return outlineOf(document).blocks;
}

function outlineOf(document: OntologyText): Outline {
    const known = outlines.get(document);
    if (known?.version === document.version) { return known; }
    const blocks = new Map<string, Block>();
    const every = new Map<string, Block[]>();
    const add = (iri: string | null, block: Block): void => {
        if (!iri) { return; }
        const all = every.get(iri);
        if (all) { all.push(block); } else { every.set(iri, [block]); }
        const other = blocks.get(iri);
        if (!other || (!other.main && block.main)) { blocks.set(iri, block); }
    };
    try {
        readBlocks(document.getText(), add);
    } catch {
        blocks.clear();
        every.clear();
    }
    const outline = { version: document.version, blocks, every };
    outlines.set(document, outline);
    return outline;
}

export function findEntity(document: OntologyText, iri: string): vscode.Range | null {
    const blocks = blocksOf(document);
    const block = blocks.get(iri);
    if (!block) { return blocks.size ? null : findDescription(document, iri); }
    const text = document.getText().slice(block.start, block.nameEnd);
    const name = localName(iri);
    const at = text.lastIndexOf(name);
    const start = block.start + Math.max(0, at);
    return new vscode.Range(document.positionAt(start), document.positionAt(at < 0 ? block.nameEnd : start + name.length));
}

function findDescription(document: OntologyText, iri: string): vscode.Range | null {
    const name = escapeForPattern(localName(iri));
    const start = DESCRIPTIONS.map(([before, after]) => new RegExp(before + '(' + name + ')' + after, 'm').exec(document.getText()))
        .filter(match => match !== null).map(match => match.index + match[0].lastIndexOf(match[1]))[0];
    if (start !== undefined) { return new vscode.Range(document.positionAt(start), document.positionAt(start + localName(iri).length)); }
    const id = /^(.+)_([^_]+)$/.exec(localName(iri));
    const line = id ? new RegExp('^id:\\s*' + escapeForPattern(id[1] + ':' + id[2]) + '\\s*$', 'm').exec(document.getText()) : null;
    return line ? wholeLine(document, document.positionAt(line.index).line) : findUse(document, iri);
}

export function findStatement(document: OntologyText, iris: string[]): vscode.Range | null {
    const [first, second] = iris;
    const functional = !!second && formatOf(document.getText()) === 'functional';
    const written = !second ? null : functional ? findAxiomLine(document, iris) : findInAnyBlock(document, iris);
    if (written) { return written; }
    if (functional) { return findEntity(document, first); }
    for (const [subject, object] of [[first, second], [second, first]]) {
        const range = subject ? findEntity(document, subject) : null;
        if (!range) { continue; }
        if (!object) { return range; }
        const found = findNameBelow(document, range, object);
        if (found) { return found; }
    }
    return null;
}

function findAxiomLine(document: OntologyText, [first, second]: string[]): vscode.Range | null {
    const named = (iri: string): string => '[#/:]' + escapeForPattern(localName(iri)) + '(?![\\w-])';
    for (const [subject, object] of [[first, second], [second, first]]) {
        const line = new RegExp('^(?![ \\t]*(?:Declaration|AnnotationAssertion)\\b).*\\(.*' + named(subject) + '.*?' + named(object), 'm')
            .exec(document.getText());
        if (!line) { continue; }
        const end = line.index + line[0].length;
        return new vscode.Range(document.positionAt(end - localName(object).length), document.positionAt(end));
    }
    return null;
}

function findInAnyBlock(document: OntologyText, iris: string[]): vscode.Range | null {
    const [first, second] = iris;
    const { every } = outlineOf(document);
    const text = document.getText();
    const named = (iri: string): RegExp => new RegExp('[#/:]' + escapeForPattern(localName(iri)) + '(?![\\w-])');
    for (const [subject, object] of [[first, second], [second, first]]) {
        const others = iris.filter(iri => iri !== subject).map(named);
        for (const block of every.get(subject) ?? []) {
            const said = text.slice(block.nameEnd, block.end);
            if (!others.every(name => name.test(said))) { continue; }
            const match = named(object).exec(said)!;
            const start = block.nameEnd + match.index + 1;
            return new vscode.Range(document.positionAt(start), document.positionAt(start + match[0].length - 1));
        }
    }
    return null;
}

export function findUse(document: OntologyText, iri: string): vscode.Range | null {
    const match = new RegExp('[#/:;]' + escapeForPattern(localName(iri)) + '(?![\\w-]|\\.\\w)').exec(document.getText());
    if (!match) { return null; }
    return new vscode.Range(document.positionAt(match.index + 1), document.positionAt(match.index + match[0].length));
}

export function findWord(document: OntologyText, word: string): vscode.Range[] {
    const uses = document.getText().matchAll(new RegExp('(?<![\\w:-])' + escapeForPattern(word) + '(?![\\w-])', 'g'));
    return [...uses].map(({ index }) =>
        new vscode.Range(document.positionAt(index), document.positionAt(index + word.length)));
}

export function findLine(document: OntologyText, pattern: RegExp): vscode.Range | null {
    for (let line = 0; line < Math.min(document.lineCount, HEADER_LINES); line++) {
        if (pattern.test(document.lineAt(line).text)) { return wholeLine(document, line); }
    }
    return null;
}

export function findImport(document: OntologyText, iri: string): vscode.Range | null {
    const written = iri.startsWith('file:') ? localName(iri) : iri;
    const uses = document.getText().matchAll(new RegExp('(?<=[<"/])' + escapeForPattern(written) + '(?=[>"])', 'g'));
    const [use] = [...uses].filter(({ index }) => /\bimports?\b[^;]*$/i.test(document.getText().slice(Math.max(0, index - 4000), index)));
    return use ? wholeLine(document, document.positionAt(use.index).line) : null;
}

export function wholeLine(document: OntologyText, line: number): vscode.Range {
    if (line >= document.lineCount) { return new vscode.Range(line, 0, line, 1); }
    const { text, firstNonWhitespaceCharacterIndex: start } = document.lineAt(line);
    return new vscode.Range(line, start, line, Math.max(text.trimEnd().length, start + 1));
}

export function headerOf(document: OntologyText): vscode.Range {
    return findLine(document, /<owl:Ontology\b|\sowl:Ontology\b/) ?? new vscode.Range(0, 0, 0, 1);
}

function readBlocks(text: string, add: (iri: string | null, block: Block) => void): void {
    const format = formatOf(text);
    if (format === 'xml') {
        for (const s of scanXml(text, true).subjects) {
            add(s.iri, { start: s.start, nameEnd: s.end, end: s.close, main: s.depth === 1 });
        }
    } else if (format === 'turtle') {
        for (const s of scanTurtle(text).subjects) {
            add(s.iri, { start: s.start, nameEnd: s.end, end: s.stop, main: s.pairs.some(p => p.predicate === RDF + 'type') });
        }
    }
}

function findNameBelow(document: OntologyText, from: vscode.Range, iri: string): vscode.Range | null {
    const name = new RegExp('[#/:]' + escapeForPattern(localName(iri)) + '(?![\\w-])');
    const lastLine = Math.min(document.lineCount, from.start.line + MOST_LINES_IN_A_BLOCK);
    for (let line = from.start.line; line < lastLine; line++) {
        const { text } = document.lineAt(line);
        const start = line === from.start.line ? from.end.character : 0;
        const match = name.exec(text.slice(start));
        if (match) { return new vscode.Range(line, start + match.index + 1, line, start + match.index + match[0].length); }
        if (/^\s*$|^\s*<\/owl:|\.\s*$/.test(text)) { return null; }
    }
    return null;
}
