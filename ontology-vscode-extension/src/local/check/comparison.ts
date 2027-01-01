import * as path from 'path';
import * as vscode from 'vscode';
import { OntologyText, openText } from '../documents';
import { Helper, memoryFor } from '../helper';
import { findDisjointGroup, saysNoOverlap } from '../disjointGroups';
import { findEntity, findStatement } from '../places';
import type { ComparedItem, ComparedSide, ComparisonReport } from '../report';
import { TemporaryFolder } from '../temporary';
import type { Session } from './session';

export interface ShownItem {
    text: string;
    range?: vscode.Range;
    uri: vscode.Uri;
}

export interface ShownSide {
    statements: ShownItem[];
    entities: ShownItem[];
    names: Array<{ language: string; items: ShownItem[] }>;
    total: number;
    shown: number;
}

export interface Comparison {
    file: string;
    other: string;
    state: 'running' | 'done' | 'failed';
    problem: string;
    onlyThere: ShownSide | null;
    onlyHere: ShownSide | null;
    unnamed: number;
    moved: NonNullable<ComparisonReport['moved']>;
    otherLanguage: number;
}

export class FileComparison {
    private turn = 0;

    constructor(private readonly helper: Helper, private readonly session: Session) { }

    async start(other: string): Promise<void> {
        const { file } = this.session;
        if (!file) { return; }
        const turn = ++this.turn;
        const earlier = this.session.comparison;
        const base: Comparison = earlier?.other === other && earlier.file === file.file ? { ...earlier, state: 'running' }
            : { file: file.file, other, state: 'running', problem: '', onlyThere: null, onlyHere: null, unnamed: 0, moved: { amount: 0 }, otherLanguage: 0 };
        this.show(base);
        const here = await openText(file.file);
        const report = await this.report(here, other);
        if (turn !== this.turn || this.session.comparison !== base) { return; }
        if (!report || report.error) {
            this.show({ ...base, state: 'failed', problem: report?.error ?? 'The comparison stopped unexpectedly' });
            return;
        }
        const there = await openText(other);
        if (turn !== this.turn) { return; }
        this.show({
            ...base, state: 'done', problem: '', unnamed: report.unnamed ?? 0, moved: report.moved ?? { amount: 0 },
            otherLanguage: report.onlyThere?.otherLanguage ?? 0,
            onlyThere: shownSide(there, report.onlyThere), onlyHere: shownSide(here, report.onlyHere)
        });
    }

    again(): void {
        const { comparison, file } = this.session;
        if (!comparison || !file) { return; }
        if (comparison.file === file.file) { void this.start(comparison.other); } else if (comparison.other !== file.file) { this.close(); }
    }

    close(): void {
        this.turn++;
        this.show(null);
    }

    private async report(here: OntologyText, other: string): Promise<ComparisonReport | null> {
        const folder = new TemporaryFolder();
        try {
            const source = here.isDirty ? folder.write('unsaved' + path.extname(here.fileName), here.getText()) : here.fileName;
            const reports: ComparisonReport[] = [];
            const memory = memoryFor(here.getText().length * 2);
            await this.helper.run<ComparisonReport>(['compare', other, source, here.fileName], r => reports.push(r), memory).done;
            return reports[0] ?? null;
        } finally {
            folder.remove();
        }
    }

    private show(comparison: Comparison | null): void {
        this.session.comparison = comparison;
        this.session.refresh();
    }
}

function shownSide(document: OntologyText, side: ComparedSide | undefined): ShownSide {
    const place = (item: ComparedItem): ShownItem => ({
        text: item.text, uri: document.uri,
        range: saysNoOverlap(item.text) ? findDisjointGroup(document, item) ?? undefined
            : findStatement(document, item.iris) ?? (item.iris[0] ? findEntity(document, item.iris[0]) : null) ?? undefined
    });
    const languages = new Map<string, ShownItem[]>();
    for (const item of side?.names ?? []) {
        const language = item.language ?? '';
        languages.set(language, [...(languages.get(language) ?? []), place(item)]);
    }
    const statements = (side?.statements ?? []).map(place);
    const entities = (side?.entities ?? []).map(place);
    return {
        statements, entities,
        names: [...languages].map(([language, items]) => ({ language, items })).sort((a, b) => b.items.length - a.items.length),
        total: (side?.statementsTotal ?? 0) + (side?.entitiesTotal ?? 0) + (side?.namesTotal ?? 0),
        shown: statements.length + entities.length + (side?.names.length ?? 0)
    };
}
