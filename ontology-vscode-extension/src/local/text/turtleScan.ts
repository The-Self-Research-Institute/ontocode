import { RDF, resolveIri } from './format';
import type { Prefixes } from './xmlScan';
import { TurtleToken, TurtleTokenKind, TurtleTokens, stringValue } from './turtleTokens';

export interface TurtleReference {
    iri: string;
    start: number;
    end: number;
    kind: TurtleTokenKind;
    raw: string;
}

export interface TurtleObject {
    start: number;
    end: number;
    kind: TurtleTokenKind;
    iri: string | null;
    text: string | null;
    language: string;
    datatype: string | null;
    textStart: number;
    textEnd: number;
}

export interface TurtlePair {
    predicate: string | null;
    start: number;
    semicolon: number | null;
    objects: TurtleObject[];
}

export interface TurtleSubject {
    iri: string;
    start: number;
    end: number;
    stop: number;
    pairs: TurtlePair[];
}

export interface TurtleScan {
    subjects: TurtleSubject[];
    references: TurtleReference[];
    prefixes: Prefixes;
}

export function scanTurtle(text: string): TurtleScan {
    return new TurtleScanner(text).run();
}

class TurtleScanner {
    private readonly tokens: TurtleTokens;
    private readonly prefixes: Prefixes = {};
    private readonly subjects: TurtleSubject[] = [];
    private readonly references: TurtleReference[] = [];
    private base = '';

    constructor(private readonly text: string) {
        this.tokens = new TurtleTokens(text);
    }

    run(): TurtleScan {
        for (let token = this.tokens.next(); token; token = this.tokens.next()) {
            if (!this.readDirective(token)) { this.readStatement(token); }
        }
        return { subjects: this.subjects, references: this.references, prefixes: this.prefixes };
    }

    private readDirective(token: TurtleToken): boolean {
        const word = token.value.toLowerCase();
        const dotted = token.kind === 'at';
        if (!dotted && token.kind !== 'name') { return false; }
        if (word === (dotted ? '@prefix' : 'prefix')) {
            const prefix = this.need().value.replace(/:$/, '');
            this.prefixes[prefix] = resolveIri(this.base, this.need().value);
        } else if (word === (dotted ? '@base' : 'base')) {
            this.base = resolveIri(this.base, this.need().value);
        } else {
            return false;
        }
        if (dotted) { this.need(); }
        return true;
    }

    private readStatement(first: TurtleToken): void {
        const iri = this.see(first);
        const reader = new PairReader(this.text, isOpening(first) ? 1 : 0);
        let token = this.need();
        while (!reader.finished(token)) {
            reader.read(token, isBracket(token) ? null : this.see(token));
            token = this.need();
        }
        if (iri) { this.subjects.push({ iri, start: first.start, end: first.end, stop: token.end, pairs: reader.pairs }); }
    }

    private see(token: TurtleToken): string | null {
        const iri = this.iriOf(token);
        if (iri) { this.references.push({ iri, start: token.start, end: token.end, kind: token.kind, raw: token.raw }); }
        return iri;
    }

    private iriOf(token: TurtleToken): string | null {
        if (token.kind === 'iri') { return resolveIri(this.base, token.value); }
        const colon = token.value.indexOf(':');
        if (token.kind !== 'name' || token.value.startsWith('_:') || colon < 0) { return null; }
        const namespace = this.prefixes[token.value.slice(0, colon)];
        return namespace === undefined ? null : namespace + token.value.slice(colon + 1).replace(/\\(.)/g, '$1');
    }

    private need(): TurtleToken {
        const token = this.tokens.next();
        if (!token) { throw new Error('no final dot'); }
        return token;
    }
}

class PairReader {
    readonly pairs: TurtlePair[] = [];
    private pair: TurtlePair | null = null;
    private object: TurtleObject | null = null;
    private typed = false;

    constructor(private readonly text: string, private depth: number) { }

    finished(token: TurtleToken): boolean {
        return !this.depth && token.kind === '.';
    }

    read(token: TurtleToken, iri: string | null): void {
        if (isOpening(token)) {
            if (!this.depth && this.pair && !this.object) { this.addObject(token, null); }
            this.depth++;
        } else if (isBracket(token)) {
            this.depth--;
            if (!this.depth && this.object) { this.object.end = token.end; }
        } else if (!this.depth) {
            this.readPart(token, iri);
        }
    }

    private readPart(token: TurtleToken, iri: string | null): void {
        if (token.kind === ';') {
            if (this.pair) { this.pair.semicolon = token.start; }
            this.pair = null;
            this.object = null;
        } else if (token.kind === ',') {
            this.object = null;
        } else if (!this.pair) {
            const predicate = token.kind === 'name' && token.value === 'a' ? RDF + 'type' : iri;
            this.pair = { predicate, start: token.start, semicolon: null, objects: [] };
            this.pairs.push(this.pair);
        } else if (this.object && token.kind === 'at') {
            this.object.language = token.value.slice(1);
            this.object.end = token.end;
        } else if (token.kind === '^^') {
            this.typed = true;
        } else if (this.object && this.typed) {
            this.object.datatype = iri ?? token.value;
            this.object.end = token.end;
            this.typed = false;
        } else {
            this.addObject(token, iri);
        }
    }

    private addObject(token: TurtleToken, iri: string | null): void {
        const text = token.kind === 'string' ? stringValue(token, this.text) : null;
        this.object = {
            start: token.start, end: token.end, kind: token.kind, iri, text, language: '', datatype: null,
            textStart: token.start, textEnd: token.end
        };
        this.pair?.objects.push(this.object);
    }
}

function isOpening(token: TurtleToken): boolean {
    return token.kind === '[' || token.kind === '(';
}

function isBracket(token: TurtleToken): boolean {
    return isOpening(token) || token.kind === ']' || token.kind === ')';
}
