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
const outlines = new WeakMap<OntologyText, { version: number; blocks: Map<string, Block> }>();

export function blocksOf(document: OntologyText): Map<string, Block> {
    const known = outlines.get(document);
    if (known?.version === document.version) { return known.blocks; }
    const blocks = new Map<string, Block>();
    const add = (iri: string | null, block: Block): void => {
        const other = iri ? blocks.get(iri) : undefined;
        if (iri && (!other || (!other.main && block.main))) { blocks.set(iri, block); }
    };
    try {
        readBlocks(document.getText(), add);
    } catch {
        blocks.clear();
    }
    outlines.set(document, { version: document.version, blocks });
    return blocks;
}

export function findEntity(document: OntologyText, iri: string): vscode.Range | null {
    const block = blocksOf(document).get(iri);
    if (!block) { return null; }
    const text = document.getText().slice(block.start, block.nameEnd);
    const name = localName(iri);
    const at = text.lastIndexOf(name);
    const start = block.start + Math.max(0, at);
    return new vscode.Range(document.positionAt(start), document.positionAt(at < 0 ? block.nameEnd : start + name.length));
}

export function findStatement(document: OntologyText, iris: string[]): vscode.Range | null {
    const [first, second] = iris;
    for (const [subject, object] of [[first, second], [second, first]]) {
        const range = subject ? findEntity(document, subject) : null;
        if (!range) { continue; }
        if (!object) { return range; }
        const found = findNameBelow(document, range, object);
        if (found) { return found; }
    }
    return null;
}

export function findUse(document: OntologyText, iri: string): vscode.Range | null {
    const match = new RegExp('[#/:;]' + escapeForPattern(localName(iri)) + '(?![\\w-]|\\.\\w)').exec(document.getText());
    if (!match) { return null; }
    return new vscode.Range(document.positionAt(match.index + 1), document.positionAt(match.index + match[0].length));
}

export function findLine(document: OntologyText, pattern: RegExp): vscode.Range | null {
    for (let line = 0; line < Math.min(document.lineCount, HEADER_LINES); line++) {
        if (pattern.test(document.lineAt(line).text)) { return wholeLine(document, line); }
    }
    return null;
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
