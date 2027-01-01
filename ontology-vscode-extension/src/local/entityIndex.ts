import * as vscode from 'vscode';
import { LineStarts } from './lineStarts';
import { RDF, formatOf } from './text/format';
import { scanTurtle } from './text/turtleScan';
import { scanXml } from './text/xmlScan';

export interface EntityUse {
    iri: string;
    start: number;
    end: number;
}

const MOST_KEPT = 30;
const kept = new Map<string, { version: string; index: EntityIndex }>();

export function indexOf(key: string, version: string, text: string): EntityIndex {
    const known = kept.get(key);
    const index = known?.version === version ? known.index : new EntityIndex(text);
    kept.delete(key);
    kept.set(key, { version, index });
    if (kept.size > MOST_KEPT) { kept.delete(kept.keys().next().value as string); }
    return index;
}

export function indexOfDocument(document: vscode.TextDocument): EntityIndex {
    return indexOf(document.uri.toString(), 'v' + document.version, document.getText());
}

export class EntityIndex {
    readonly all: EntityUse[] = [];
    private readonly byIri = new Map<string, EntityUse[]>();
    private readonly definitions = new Map<string, { use: EntityUse; declared: boolean }>();
    private readonly lines: LineStarts;

    constructor(text: string) {
        this.lines = new LineStarts(text);
        try {
            this.read(text);
        } catch {
            this.definitions.clear();
        }
    }

    uses(iri: string): EntityUse[] {
        return this.byIri.get(iri) ?? [];
    }

    definition(iri: string): { use: EntityUse; declared: boolean } | undefined {
        return this.definitions.get(iri);
    }

    definedNames(): string[] {
        return [...this.definitions.keys()];
    }

    rangeOf(use: EntityUse): vscode.Range {
        return this.lines.rangeOf(use);
    }

    at(offset: number): EntityUse | null {
        let low = 0;
        let high = this.all.length - 1;
        let found: EntityUse | null = null;
        while (low <= high) {
            const middle = (low + high) >> 1;
            if (this.all[middle].start <= offset) {
                found = this.all[middle];
                low = middle + 1;
            } else {
                high = middle - 1;
            }
        }
        return found && offset <= found.end ? found : null;
    }

    private read(text: string): void {
        const format = formatOf(text);
        if (format === 'xml') {
            const { subjects, references } = scanXml(text);
            this.addUses(references);
            subjects.forEach(s => this.define(s.iri, s.start, s.end, s.depth === 1 && !/(^|:)Description$/.test(s.tag)));
        } else if (format === 'turtle') {
            const { subjects, references } = scanTurtle(text);
            this.addUses(references);
            subjects.forEach(s => this.define(s.iri, s.start, s.stop, s.pairs.some(p => p.predicate === RDF + 'type')));
        }
    }

    private addUses(references: EntityUse[]): void {
        this.all.push(...references.filter(r => r.iri));
        this.all.sort((a, b) => a.start - b.start);
        for (const use of this.all) {
            const uses = this.byIri.get(use.iri);
            if (uses) { uses.push(use); } else { this.byIri.set(use.iri, [use]); }
        }
    }

    private define(iri: string | null, start: number, end: number, declared: boolean): void {
        if (!iri) { return; }
        const known = this.definitions.get(iri);
        if (known && (known.declared || !declared)) { return; }
        const use = this.uses(iri).find(u => u.start >= start && u.start < end);
        if (use) { this.definitions.set(iri, { use, declared }); }
    }
}
