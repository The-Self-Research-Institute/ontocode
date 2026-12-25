import { ChangePlan, NOT_IN_A_KNOWN_FORM, NO_BLOCK, StatementObject, cutLinesOr, replaceText, wholeLines } from './change';
import { RDF, lineBreakOf } from './format';
import { TurtleObject, TurtlePair, TurtleSubject, scanTurtle } from './turtleScan';
import type { Prefixes } from './xmlScan';

const COMMENT_IN_THE_WAY: ChangePlan = { refusal: 'a comment stands in the way' };

interface Found {
    subject: TurtleSubject;
    pairIndex: number;
    objectIndex: number;
    pair: TurtlePair;
    object: TurtleObject;
}

export function addToTurtle(text: string, iri: string, predicate: string, object: StatementObject): ChangePlan {
    const { subjects, prefixes } = scanTurtle(text);
    const all = subjects.filter(s => s.iri === iri);
    const subject = all.find(s => s.pairs.some(p => p.predicate === RDF + 'type')) ?? all[0];
    if (!subject) { return NO_BLOCK; }
    const lineBreak = lineBreakOf(text);
    const statement = shorten(prefixes, predicate) + ' ' + written(prefixes, object);
    const semicolon = subject.pairs[0].semicolon;
    if (semicolon === null) {
        const objects = subject.pairs[subject.pairs.length - 1].objects;
        const end = objects[objects.length - 1].end;
        return replaceText(end, end, ' ;' + lineBreak + '    ' + statement);
    }
    const lineStart = text.lastIndexOf('\n', semicolon - 1) + 1;
    const before = text.slice(lineStart, semicolon);
    const after = semicolon + 1;
    if (lineStart > subject.start && /^[ \t]*$/.test(before)) {
        return replaceText(after, after, ' ' + statement + lineBreak + before + ';');
    }
    const next = /^([ \t]*(?:#[^\r\n]*)?)\r?\n([ \t]*)(?=[^\s.\]])/.exec(text.slice(after, after + 2000));
    if (!next) { return replaceText(after, after, ' ' + statement + ' ;'); }
    const lineEnd = after + next[1].length;
    return replaceText(lineEnd, lineEnd, lineBreak + next[2] + statement + ' ;');
}

export function removeFromTurtle(text: string, iri: string, predicate: string, object: StatementObject): ChangePlan {
    const found = find(text, iri, predicate, object);
    if (!found) { return NOT_IN_A_KNOWN_FORM; }
    if (found.pair.objects.length > 1) { return removeOneOfMany(text, found); }
    if (found.subject.pairs.length === 1) { return cutLinesOr(text, found.subject.start, found.subject.stop); }
    return removePair(text, found);
}

export function changeInTurtle(text: string, iri: string, predicate: string, object: StatementObject, replacement: string): ChangePlan {
    const found = find(text, iri, predicate, object);
    if (!found) { return NOT_IN_A_KNOWN_FORM; }
    const escaped = replacement.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const quotes = /[\r\n]/.test(replacement) ? '"""' : '"';
    return replaceText(found.object.textStart, found.object.textEnd, quotes + escaped + quotes);
}

function find(text: string, iri: string, predicate: string, object: StatementObject): Found | null {
    for (const subject of scanTurtle(text).subjects.filter(s => s.iri === iri)) {
        for (const [pairIndex, pair] of subject.pairs.entries()) {
            const objectIndex = pair.predicate === predicate ? pair.objects.findIndex(o => same(o, object)) : -1;
            if (objectIndex >= 0) { return { subject, pairIndex, objectIndex, pair, object: pair.objects[objectIndex] }; }
        }
    }
    return null;
}

function same(written: TurtleObject, wanted: StatementObject): boolean {
    if (wanted.iri !== undefined) { return written.iri === wanted.iri; }
    return written.text === wanted.text && written.language.toLowerCase() === wanted.language.toLowerCase();
}

function removeOneOfMany(text: string, { pair, object, objectIndex }: Found): ChangePlan {
    const last = objectIndex === pair.objects.length - 1;
    const [from, to] = last ? [pair.objects[objectIndex - 1].end, object.end] : [object.start, pair.objects[objectIndex + 1].start];
    const gap: [number, number] = last ? [from, object.start] : [object.end, to];
    return hasComment(text, ...gap) ? COMMENT_IN_THE_WAY : replaceText(from, to, '');
}

function removePair(text: string, { subject, pair, pairIndex, object }: Found): ChangePlan {
    const next = subject.pairs[pairIndex + 1];
    if (next && pair.semicolon !== null) {
        if (hasComment(text, object.end, pair.semicolon)) { return COMMENT_IN_THE_WAY; }
        const lines = wholeLines(text, pair.start, pair.semicolon + 1);
        if (lines) { return replaceText(lines[0], lines[1], ''); }
        const end = hasComment(text, pair.semicolon, next.start) ? pair.semicolon + 1 : next.start;
        return replaceText(pair.start, end, '');
    }
    const objects = subject.pairs[pairIndex - 1].objects;
    const from = objects[objects.length - 1].end;
    return hasComment(text, from, pair.start)
        ? replaceText(pair.start, object.end, '')
        : replaceText(from, pair.semicolon ?? object.end, '');
}

function hasComment(text: string, start: number, end: number): boolean {
    return text.slice(start, end).replace(/<[^<>\s]*>|"(?:[^"\\]|\\.)*"/g, '').includes('#');
}

function shorten(prefixes: Prefixes, iri: string): string {
    const known = Object.entries(prefixes)
        .filter(([, namespace]) => namespace && iri.startsWith(namespace) && /^[A-Za-z_][\w-]*$/.test(iri.slice(namespace.length)))
        .sort((a, b) => b[1].length - a[1].length)[0];
    return known ? known[0] + ':' + iri.slice(known[1].length) : '<' + iri + '>';
}

function written(prefixes: Prefixes, object: StatementObject): string {
    if (object.iri !== undefined) { return shorten(prefixes, object.iri); }
    const text = object.text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
    return '"' + text + '"' + (object.language ? '@' + object.language : '');
}
