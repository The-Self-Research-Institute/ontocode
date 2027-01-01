import * as vscode from 'vscode';
import type { OntologyText } from './documents';
import type { Statement } from './report';
import { OWL, formatOf } from './text/format';
import { scanTurtle } from './text/turtleScan';
import { scanXml } from './text/xmlScan';

const EITHER_WAY = [OWL + 'disjointWith', OWL + 'equivalentClass'];
const known = new WeakMap<OntologyText, { version: number; places: Map<string, [number, number]> }>();

export function findTriple(document: OntologyText, [subject, predicate, object]: Statement): vscode.Range | null {
    const places = placesOf(document);
    const found = places.get([subject, predicate, object].join(' '))
        ?? (EITHER_WAY.includes(predicate) ? places.get([object, predicate, subject].join(' ')) : undefined);
    return found ? new vscode.Range(document.positionAt(found[0]), document.positionAt(found[1])) : null;
}

function placesOf(document: OntologyText): Map<string, [number, number]> {
    const before = known.get(document);
    if (before?.version === document.version) { return before.places; }
    const places = new Map<string, [number, number]>();
    const add = (subject: string | null, predicate: string | null, object: string | null, start: number, end: number): void => {
        const key = [subject, predicate, object].join(' ');
        if (subject && predicate && object && !places.has(key)) { places.set(key, [start, end]); }
    };
    try {
        const text = document.getText();
        const format = formatOf(text);
        if (format === 'turtle') {
            for (const { iri, pairs } of scanTurtle(text).subjects) {
                for (const { predicate, objects } of pairs) {
                    objects.forEach(object => add(iri, predicate, object.iri, object.start, object.end));
                }
            }
        } else if (format === 'xml') {
            for (const { iri, statements } of scanXml(text).subjects) {
                statements.forEach(({ predicate, resource, start, end }) => add(iri, predicate, resource, start, end));
            }
        }
    } catch {
        places.clear();
    }
    known.set(document, { version: document.version, places });
    return places;
}
