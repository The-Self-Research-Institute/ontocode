import * as path from 'path';
import * as vscode from 'vscode';
import type { Session } from '../check/session';
import { Severity } from '../issues/issue';
import { grouped, totalWords } from '../issues/causes';
import { plural } from '../numbers';
import { detailsView } from './detailsView';
import { entitiesView } from './entitiesView';
import { issuesView } from './issuesView';
import type { ProblemView } from './problemView';
import { Row, RowTree } from './row';

export class Sidebar implements vscode.Disposable {
    private readonly trees: Record<'issues' | 'entities' | 'details', RowTree>;
    private readonly issues: vscode.TreeView<Row>;
    private readonly entities: vscode.TreeView<Row>;
    private readonly details: vscode.TreeView<Row>;
    private readonly subscriptions: vscode.Disposable[];
    private graphShown = false;

    constructor(private readonly session: Session, private readonly problem: ProblemView) {
        this.trees = {
            issues: new RowTree(() => issuesView(session, this.isRightSideOpen())),
            entities: new RowTree(() => entitiesView(session, this.isRightSideOpen())),
            details: new RowTree(() => detailsView(session))
        };
        this.details = vscode.window.createTreeView('ontocode.details', { treeDataProvider: this.trees.details });
        this.issues = vscode.window.createTreeView('ontocode.issues', { treeDataProvider: this.trees.issues });
        this.entities = vscode.window.createTreeView('ontocode.entities', { treeDataProvider: this.trees.entities });
        const refreshLists = (): void => {
            this.trees.issues.refresh();
            this.trees.entities.refresh();
        };
        this.subscriptions = [
            this.issues, this.entities, this.details, ...Object.values(this.trees),
            session.onDidChange(() => this.refresh()),
            session.onDidSelect(() => {
                this.setTitles();
                this.trees.details.refresh();
            }),
            this.details.onDidChangeVisibility(refreshLists),
            problem.onDidChangeVisibility(refreshLists)
        ];
    }

    dispose(): void {
        this.subscriptions.forEach(subscription => subscription.dispose());
    }

    private isRightSideOpen(): boolean {
        return this.details.visible || this.problem.visible;
    }

    private revealGraph(): void {
        const found = this.session.visibleIssues().some(issue => issue.severity !== Severity.Hint);
        if (!found || this.graphShown) { return; }
        this.graphShown = true;
        void vscode.commands.executeCommand('ontocode.problem.focus', { preserveFocus: true });
        void vscode.commands.executeCommand('ontocode.graph.focus', { preserveFocus: true });
    }

    private refresh(): void {
        this.revealGraph();
        this.setTitles();
        Object.values(this.trees).forEach(tree => tree.refresh());
    }

    private setTitles(): void {
        const { file, selected } = this.session;
        void vscode.commands.executeCommand('setContext', 'ontocode.hasEntities', Boolean(file?.entities.length));
        this.issues.description = file ? path.basename(file.file) : '';
        this.entities.description = file ? 'as written in the file' : '';
        this.details.description = selected ? this.session.name(selected) : '';
        this.issues.badge = this.badge();
    }

    private badge(): vscode.ViewBadge | undefined {
        const { file } = this.session;
        const real = this.session.visibleIssues().filter(i => i.severity !== Severity.Hint);
        if (!file || !real.length) { return undefined; }
        const value = grouped(file.since ? real.filter(i => i.isNew) : real).length;
        return { value, tooltip: (file.since ? undefined : totalWords(real)) ?? plural(value, file.since ? 'new problem' : 'problem') };
    }
}
