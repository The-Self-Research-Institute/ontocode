import * as vscode from 'vscode';
import type { Issue, IssueReason } from '../issues/issue';
import { count } from '../numbers';

const MOST_ROWS = 500;

export interface RowOptions {
    icon?: string;
    color?: string;
    description?: string;
    tooltip?: string;
    context?: string;
    command?: vscode.Command;
    open?: boolean;
    children?: () => Row[];
    iri?: string;
    code?: string;
    issue?: Issue;
    reason?: IssueReason;
}

export class Row extends vscode.TreeItem {
    readonly children?: () => Row[];
    readonly iri?: string;
    readonly code?: string;
    readonly issue?: Issue;
    readonly reason?: IssueReason;

    constructor(label: string, options: RowOptions = {}) {
        super(label, stateOf(options));
        const color = options.color ? new vscode.ThemeColor(options.color) : undefined;
        this.iconPath = options.icon ? new vscode.ThemeIcon(options.icon, color) : undefined;
        this.description = options.description;
        this.tooltip = options.tooltip ? label + '\n' + options.tooltip : undefined;
        this.contextValue = options.context;
        this.command = options.command;
        this.children = options.children;
        this.iri = options.iri;
        this.code = options.code;
        this.issue = options.issue;
        this.reason = options.reason;
    }
}

export class RowTree implements vscode.TreeDataProvider<Row>, vscode.Disposable {
    private readonly changes = new vscode.EventEmitter<void>();
    readonly onDidChangeTreeData = this.changes.event;

    constructor(private readonly roots: () => Row[]) { }

    refresh(): void {
        this.changes.fire();
    }

    getTreeItem(row: Row): Row {
        return row;
    }

    getChildren(row?: Row): Row[] {
        return row ? row.children?.() ?? [] : this.roots();
    }

    dispose(): void {
        this.changes.dispose();
    }
}

export function limited<T>(items: T[], toRow: (item: T) => Row, more: RowOptions): Row[] {
    if (items.length <= MOST_ROWS) { return items.map(toRow); }
    return [...items.slice(0, MOST_ROWS).map(toRow), new Row('… ' + count(items.length - MOST_ROWS) + ' more', more)];
}

export function command(id: string, title: string, ...args: unknown[]): vscode.Command {
    return { command: 'ontocode.' + id, title, arguments: args };
}

function stateOf(options: RowOptions): vscode.TreeItemCollapsibleState {
    if (!options.children) { return vscode.TreeItemCollapsibleState.None; }
    return options.open ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed;
}
