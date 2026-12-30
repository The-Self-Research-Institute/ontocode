import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import { ChangePlan, StatementObject, TextChange, planFor } from './change';
import { RDFS, formatOf } from './format';
import { TurtleReference, scanTurtle } from './turtleScan';
import { XmlReference, scanXml } from './xmlScan';
import { addToTurtle, changeInTurtle, removeFromTurtle } from './turtleEdits';
import { addToXml, changeInXml, removeFromXml } from './xmlEdits';

const SIMPLE_VALUE = /^\s+(?:\d+|"[^"\\\n]*"(?:\^\^[\w:]+)?)(?=\s*(?:[;\]]|\.\s))/;
const LONGEST_SIMPLE_VALUE = 200;
const AFTER_TYPE = /(?:^|[\s;[])(?:a|rdf:type)\s+(?:[^\s,;]+\s*,\s*)*$/;
const LONGEST_TYPE_LIST = 300;

export interface WrittenLabel {
    text: string;
    language: string;
}

export function addStatement(text: string, iri: string, predicate: string, object: StatementObject): ChangePlan {
    return planFor(text, {
        xml: () => addToXml(text, iri, predicate, object),
        turtle: () => addToTurtle(text, iri, predicate, object)
    });
}

export function removeStatement(text: string, iri: string, predicate: string, object: StatementObject): ChangePlan {
    return planFor(text, {
        xml: () => removeFromXml(text, iri, predicate, object),
        turtle: () => removeFromTurtle(text, iri, predicate, object)
    });
}

export function changeText(text: string, iri: string, predicate: string, object: StatementObject, replacement: string): ChangePlan {
    return planFor(text, {
        xml: () => changeInXml(text, iri, predicate, object, replacement),
        turtle: () => changeInTurtle(text, iri, predicate, object, replacement)
    });
}

export function renameEntity(text: string, from: string, to: string, allowExisting = false): ChangePlan {
    const oldName = localName(from);
    const newName = localName(to);
    if (!oldName || from.slice(0, -oldName.length) !== to.slice(0, -newName.length)) {
        return { refusal: 'only the last part of the address can be changed' };
    }
    if (!/^[A-Za-z_][\w-]*(?:\.[\w-]+)*$/.test(newName)) {
        return { refusal: 'the new name has characters that are not safe in every file format' };
    }
    const rename = <T extends { iri: string; start: number }>(references: T[], change: (r: T) => TextChange | null): ChangePlan => {
        if (!allowExisting && references.some(r => r.iri === to)) { return { refusal: 'the new name is already used in this file' }; }
        const places = new Map(references.filter(r => r.iri === from).map(r => [r.start, r]));
        if (!places.size) { return { refusal: 'not used in this file' }; }
        const changes = [...places.values()].map(change);
        if (changes.includes(null)) { return { refusal: 'written with special characters in one place' }; }
        return { changes: (changes as TextChange[]).sort((a, b) => a.start - b.start) };
    };
    return planFor(text, {
        xml: () => rename(scanXml(text).references, r => renameInXml(r, oldName, newName)),
        turtle: () => rename(scanTurtle(text).references, r => renameInTurtle(r, oldName, newName))
    });
}

export function fitsEverywhere(text: string, places: number[], better: string): boolean {
    const isType = /^[A-Z]/.test(localName(better));
    return places.every(start => AFTER_TYPE.test(text.slice(Math.max(0, start - LONGEST_TYPE_LIST), start)) === isType);
}

export function splitPredicate(text: string, iri: string, into: string[]): ChangePlan {
    const [first, ...others] = into.map(localName);
    const refusal = 'only one simple value after the word can be split';
    return planFor(text, {
        xml: () => ({ refusal }),
        turtle: () => {
            const changes = scanTurtle(text).references.filter(r => r.iri === iri).flatMap(reference => {
                const [value] = SIMPLE_VALUE.exec(text.slice(reference.end, reference.end + LONGEST_SIMPLE_VALUE)) ?? [];
                const renamed = renameInTurtle(reference, localName(iri), first);
                if (!value || !renamed) { return [null]; }
                const end = reference.end + value.length;
                const more = others.map(name => ' ; ' + text.slice(reference.start, reference.end).replace(localName(iri), name) + value).join('');
                return [renamed, { start: end, end, text: more }];
            });
            return changes.length && !changes.includes(null) ? { changes: changes as TextChange[] } : { refusal };
        }
    });
}

export function labelsOf(text: string, iri: string): WrittenLabel[] {
    if (formatOf(text) === 'xml') {
        const { subjects, decode } = scanXml(text);
        return subjects.filter(s => s.iri === iri).flatMap(s => s.statements)
            .filter(s => s.predicate === RDFS + 'label' && !s.selfClosed && !s.nested)
            .map(s => ({ text: decode(text.slice(s.textStart, s.textEnd)), language: s.language }));
    }
    return scanTurtle(text).subjects.filter(s => s.iri === iri).flatMap(s => s.pairs)
        .filter(p => p.predicate === RDFS + 'label').flatMap(p => p.objects)
        .map(o => ({ text: o.text ?? '', language: o.language }));
}

export function commonLabelLanguage(text: string): string {
    const counts = new Map<string, number>();
    const labels = /<rdfs:label(?:\s+xml:lang="([\w-]+)")?[^>]*>|\brdfs:label\s+"(?:[^"\\]|\\.)*"(?:@([\w-]+))?/g;
    for (const label of text.matchAll(labels)) {
        const language = label[1] ?? label[2] ?? '';
        counts.set(language, (counts.get(language) ?? 0) + 1);
    }
    const english = (language: string): number => Number(language.startsWith('en'));
    const sorted = [...counts].sort((a, b) => b[1] - a[1] || english(b[0]) - english(a[0]));
    return sorted.length ? sorted[0][0] : 'en';
}

function renameInXml(reference: XmlReference, oldName: string, newName: string): TextChange | null {
    if (reference.raw === null) { return { start: reference.start, end: reference.end, text: newName }; }
    if (!reference.raw.endsWith(oldName)) { return null; }
    return { start: reference.end - oldName.length, end: reference.end, text: newName };
}

function renameInTurtle(reference: TurtleReference, oldName: string, newName: string): TextChange | null {
    if (reference.kind === 'name') {
        return { start: reference.start + reference.raw.indexOf(':') + 1, end: reference.end, text: newName };
    }
    if (!reference.raw.endsWith(oldName)) { return null; }
    return { start: reference.end - 1 - oldName.length, end: reference.end - 1, text: newName };
}
