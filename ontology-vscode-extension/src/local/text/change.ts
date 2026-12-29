import { TextFormat, formatOf } from './format';

export interface TextChange {
    start: number;
    end: number;
    text: string;
}

export type ChangePlan = { changes: TextChange[]; refusal?: undefined } | { changes?: undefined; refusal: string };

export type StatementObject =
    | { iri: string; text?: undefined; language?: undefined }
    | { iri?: undefined; text: string; language: string };

export const NOT_IN_A_KNOWN_FORM: ChangePlan = { refusal: 'written in a form this version does not change' };
export const NO_BLOCK: ChangePlan = { refusal: 'no block for it in this file' };

export function replaceText(start: number, end: number, text: string): ChangePlan {
    return { changes: [{ start, end, text }] };
}

export function applyChanges(text: string, changes: TextChange[]): string {
    let result = '';
    let position = 0;
    for (const change of changes) {
        result += text.slice(position, change.start) + change.text;
        position = change.end;
    }
    return result + text.slice(position);
}

export function wholeLines(text: string, start: number, end: number): [number, number] | null {
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const nextBreak = text.indexOf('\n', end);
    const lineEnd = nextBreak < 0 ? text.length : nextBreak + 1;
    const alone = /^[ \t]*$/.test(text.slice(lineStart, start)) && /^[ \t]*\r?\n?$/.test(text.slice(end, lineEnd));
    return alone ? [lineStart, lineEnd] : null;
}

export function cutLinesOr(text: string, start: number, end: number): ChangePlan {
    const [from, to] = wholeLines(text, start, end) ?? [start, end];
    return replaceText(from, to, '');
}

export function planFor(text: string, plans: { [K in 'xml' | 'turtle']: () => ChangePlan }): ChangePlan {
    const format: TextFormat = formatOf(text);
    if (format !== 'xml' && format !== 'turtle') { return { refusal: 'this file format is not supported yet' }; }
    try {
        return plans[format]();
    } catch (error) {
        return { refusal: 'the file uses something this reader does not know: ' + (error as Error).message };
    }
}
