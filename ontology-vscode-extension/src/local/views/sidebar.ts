import * as path from 'path';
import * as vscode from 'vscode';
import type { Session } from '../check/session';
import { Severity } from '../issues/issue';
import { plural } from '../numbers';
import { detailsView } from './detailsView';
import { entitiesView } from './entitiesView';
import { issuesView } from './issuesView';
import { Row, RowTree } from './row';

export class Sidebar implements vscode.Disposable {
    private readonly trees: Record<'issues' | 'entities' | 'details', RowTree>;
    private readonly issues: vscode.TreeView<Row>;
    private readonly entities: vscode.TreeView<Row>;
    private readonly details: vscode.TreeView<Row>;
    private readonly subscriptions: vscode.Disposable[];

    constructor(private readonly session: Session) {
        this.trees = {
            issues: new RowTree(() => issuesView(session)),
            entities: new RowTree(() => entitiesView(session, this.details.visible)),
            details: new RowTree(() => detailsView(session))
        };
        this.details = vscode.window.createTreeView('ontocode.details', { treeDataProvider: this.trees.details });
        this.issues = vscode.window.createTreeView('ontocode.issues', { treeDataProvider: this.trees.issues });
        this.entities = vscode.window.createTreeView('ontocode.entities', { treeDataProvider: this.trees.entities });
        this.subscriptions = [
            this.issues, this.entities, this.details, ...Object.values(this.trees),
            session.onDidChange(() => this.refresh()),
            session.onDidSelect(() => {
                this.setTitles();
                this.trees.details.refresh();
            }),
            this.details.onDidChangeVisibility(() => this.trees.entities.refresh())
        ];
    }

    dispose(): void {
        this.subscriptions.forEach(subscription => subscription.dispose());
    }

    private refresh(): void {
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
        const value = file.since ? real.filter(i => i.isNew).length : real.length;
        return { value, tooltip: plural(value, file.since ? 'new problem' : 'problem') };
    }
}
