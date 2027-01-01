import * as vscode from 'vscode';
import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import { FixHistory } from '../fixing/fixHistory';
import type { Baseline } from '../git';
import type { Issue } from '../issues/issue';
import { CheckedFile, openIssues } from './checkedFile';
import type { Comparison } from './comparison';

export interface FolderFile {
    name: string;
    uri: vscode.Uri;
    serious: number;
    problems: number;
}

export class Session implements vscode.Disposable {
    file: CheckedFile | null = null;
    folder: FolderFile[] | null = null;
    baseline: Baseline | null = null;
    comparison: Comparison | null = null;
    selected: string | null = null;
    readonly fixes = new FixHistory();
    readonly hidden = new Set<string>();

    private readonly changes = new vscode.EventEmitter<void>();
    private readonly selections = new vscode.EventEmitter<string>();
    private issuesByIri = new Map<string, Issue[]>();
    readonly onDidChange = this.changes.event;
    readonly onDidSelect = this.selections.event;

    refresh(): void {
        this.issuesByIri = new Map();
        for (const issue of this.file ? openIssues(this.file) : []) {
            if (issue.iri) { this.issuesByIri.set(issue.iri, [...this.issuesOf(issue.iri), issue]); }
        }
        this.changes.fire();
    }

    select(iri: string): void {
        this.selected = iri;
        this.selections.fire(iri);
    }

    issue(id: string): Issue | undefined {
        return this.visibleIssues().find(issue => issue.id === id);
    }

    issuesOf(iri: string): Issue[] {
        return this.issuesByIri.get(iri) ?? [];
    }

    name(iri: string): string {
        return this.file?.byIri.get(iri)?.label || localName(iri);
    }

    visibleIssues(): Issue[] {
        return this.file ? openIssues(this.file).filter(issue => !this.hidden.has(issue.code)) : [];
    }

    dispose(): void {
        this.changes.dispose();
        this.selections.dispose();
    }
}
