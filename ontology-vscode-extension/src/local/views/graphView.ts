import { randomBytes } from 'crypto';
import * as vscode from 'vscode';
import type { CheckedFile } from '../check/checkedFile';
import type { Session } from '../check/session';
import { issuesToExplain } from './problemView';
import type { Edge, Entity, Statement } from '../report';
import { conflictKey } from '../issues/causes';
import { saysKind } from '../issues/clash';
import { EQUIVALENT } from '../text/format';
import type { Issue } from '../issues/issue';

const DRAWN_WHOLE_BELOW = 2000;
const MOST_NEARBY = 120;
const MOST_EXPLAINED = 12;
const STEPS = 2;

interface Drawing {
    iris: string[];
    edges: Edge[];
}

interface Explanation {
    nodes: { id: string; label: string; type: string }[];
    edges: { id: string; from: string; to: string; type: string; statement: Statement; reason: { id: string; index: number } }[];
    leftOut: number;
}

export class GraphView implements vscode.WebviewViewProvider, vscode.Disposable {
    private readonly webviews = new Set<vscode.Webview>();
    private readonly tabs = new Set<vscode.WebviewPanel>();
    private readonly subscriptions: vscode.Disposable[];
    private readonly folder: vscode.Uri;
    private pointed: Statement | null = null;
    private neighbours: { file: CheckedFile; edges: Map<string, Edge[]> } | null = null;

    constructor(extension: vscode.Uri, private readonly session: Session) {
        this.folder = vscode.Uri.joinPath(extension, 'webview-src', 'dist', 'local-graph');
        const forget = (): void => {
            this.pointed = null;
            this.send();
        };
        this.subscriptions = [session.onDidChange(forget), session.onDidSelect(forget)];
    }

    resolveWebviewView(view: vscode.WebviewView): void {
        view.onDidDispose(() => this.webviews.delete(view.webview));
        view.webview.options = this.options();
        this.fill(view.webview, false);
    }

    point(statement: Statement | undefined): void {
        this.pointed = statement ?? null;
        this.send();
    }

    openLarge(): void {
        const column = { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true };
        const panel = vscode.window.createWebviewPanel('ontocode.graphLarge', this.title(), column, this.options());
        const { webview } = panel;
        this.tabs.add(panel);
        panel.onDidDispose(() => {
            this.tabs.delete(panel);
            this.webviews.delete(webview);
        });
        this.fill(webview, true);
    }

    dispose(): void {
        this.subscriptions.forEach(subscription => subscription.dispose());
    }

    private title(): string {
        const { selected } = this.session;
        return 'Graph: ' + (selected ? this.session.name(selected) : 'ontology');
    }

    private options(): vscode.WebviewOptions {
        return { enableScripts: true, localResourceRoots: [this.folder] };
    }

    private fill(webview: vscode.Webview, large: boolean): void {
        webview.onDidReceiveMessage((message: { type: string; id?: string; index?: number }) => {
            if (message.type === 'ready') { void webview.postMessage(this.content()); }
            if (message.type === 'reason' && message.id && Number.isInteger(message.index)) {
                void vscode.commands.executeCommand('ontocode.goToReason', message.id, message.index);
            }
            if (message.type === 'select' && message.id) { void vscode.commands.executeCommand('ontocode.select', message.id); }
        });
        this.webviews.add(webview);
        webview.html = page(webview.asWebviewUri(vscode.Uri.joinPath(this.folder, 'graph.js')), large);
    }

    private send(): void {
        if (!this.webviews.size) { return; }
        const content = this.content();
        this.tabs.forEach(tab => { tab.title = this.title(); });
        this.webviews.forEach(webview => { void webview.postMessage(content); });
    }

    private content(): object {
        const { file, selected } = this.session;
        const pair = selected && file && !file.stale
            ? this.session.issuesOf(selected).find(issue => issue.clash && !this.session.hidden.has(issue.code))?.clash?.both : undefined;
        const focus = selected ?? (file && !file.stale ? issuesToExplain(this.session)[0]?.iri ?? null : null);
        const drawing = file ? this.drawingOf(file, focus) : { iris: [], edges: [] };
        const why = file && !file.stale ? explanation(file, this.session) : null;
        return {
            nodes: drawing.iris.map(iri => ({ id: iri, label: this.session.name(iri), type: nodeType(file?.byIri.get(iri)) })),
            edges: drawing.edges.map((e, i) => ({
                id: 'e' + i, from: e.from, to: e.to, type: e.type, label: e.type, name: e.name,
                conflict: e.type === 'disjointWith' && e.from !== e.to && pair?.includes(e.from) && pair.includes(e.to)
            })),
            focus,
            why,
            looked: why?.edges.find(edge => this.pointed && edge.statement.every((part, i) => part === this.pointed![i]))?.id ?? null
        };
    }

    private drawingOf(file: CheckedFile, selected: string | null): Drawing {
        if (file.entities.length <= DRAWN_WHOLE_BELOW) { return { iris: file.entities.map(e => e.iri), edges: file.edges }; }
        return selected ? this.around(file, selected) : { iris: [], edges: [] };
    }

    private around(file: CheckedFile, start: string): Drawing {
        const near = this.edgesByName(file);
        const iris = new Set([start]);
        const edges = new Set<Edge>();
        let ring = [start];
        for (let step = 0; step < STEPS; step++) {
            const next: string[] = [];
            for (const iri of ring) {
                for (const edge of near.get(iri) ?? []) {
                    const other = edge.from === iri ? edge.to : edge.from;
                    if (!iris.has(other) && iris.size < MOST_NEARBY) {
                        iris.add(other);
                        next.push(other);
                    }
                    if (iris.has(other)) { edges.add(edge); }
                }
            }
            ring = next;
        }
        return { iris: [...iris].filter(iri => file.byIri.has(iri)), edges: [...edges] };
    }

    private edgesByName(file: CheckedFile): Map<string, Edge[]> {
        if (this.neighbours?.file === file) { return this.neighbours.edges; }
        const edges = new Map<string, Edge[]>();
        for (const edge of file.edges) {
            for (const iri of [edge.from, edge.to]) {
                const known = edges.get(iri);
                if (known) { known.push(edge); } else { edges.set(iri, [edge]); }
            }
        }
        this.neighbours = { file, edges };
        return edges;
    }
}

function explanation(file: CheckedFile, session: Session): Explanation | null {
    const [issue] = issuesToExplain(session);
    if (!issue || issue.reasonsAreExamples) { return null; }
    const own = issue.reasons.flatMap((reason, index) => (reason.drawn ? [{ statement: reason.drawn, id: issue.id, index }] : []));
    if (!own.length) { return null; }
    const drawn = [...own, ...draggedIn(session, issue, own.map(({ statement }) => statement))];
    const iris = [...new Set(drawn.flatMap(({ statement: [subject, , object] }) => [subject, object]))];
    return {
        nodes: iris.map(iri => ({ id: iri, label: session.name(iri), type: nodeType(file.byIri.get(iri)) ?? 'class' })),
        edges: drawn.map(({ statement, id, index }, i) => {
            const [from, predicate, to] = statement;
            const word = predicate.slice(predicate.lastIndexOf('#') + 1);
            return { id: 'w' + i, from, to, type: word === 'type' ? 'instanceOf' : word, statement, reason: { id, index } };
        }),
        leftOut: issue.reasons.length - own.length
    };
}

function draggedIn(session: Session, shown: Issue, known: Statement[]): Array<{ statement: Statement; id: string; index: number }> {
    const key = conflictKey(shown);
    if (!key) { return []; }
    const said = new Set(known.map(statement => statement.join(' ')));
    const iris = new Set(known.flatMap(([subject, , object]) => [subject, object]));
    const kinds = session.visibleIssues().filter(issue => issue !== shown && conflictKey(issue) === key)
        .flatMap(({ id, reasons }) => reasons.flatMap((reason, index) => (reason.drawn && (saysKind(reason.drawn) || reason.drawn[1] === EQUIVALENT) ? [{ statement: reason.drawn, id, index }] : [])));
    const found: typeof kinds = [];
    for (let added = true; added;) {
        added = false;
        for (const kind of kinds) {
            const [from, predicate, to] = kind.statement;
            const [subject, object] = predicate === EQUIVALENT && iris.has(from) ? [to, from] : [from, to];
            if (said.has(kind.statement.join(' ')) || !iris.has(object) || (!iris.has(subject) && iris.size >= MOST_EXPLAINED)) { continue; }
            said.add(kind.statement.join(' '));
            iris.add(subject);
            found.push(kind);
            added = true;
        }
    }
    return found;
}

function page(script: vscode.Uri, large: boolean): string {
    const nonce = randomBytes(16).toString('hex');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<title>Graph</title>
<style>
:root {
    --bg: var(--vscode-panel-background, var(--vscode-editor-background));
    --border: var(--vscode-panel-border, #8884);
    --surface-1: var(--vscode-sideBarSectionHeader-background);
    --text-primary: var(--vscode-foreground);
    --text-secondary: var(--vscode-descriptionForeground);
}
html, body, #root {
    height: 100%; margin: 0; padding: 0; overflow: hidden;
    color: var(--vscode-foreground); font-family: var(--vscode-font-family);
}
</style>
</head>
<body data-large="${large}">
<div id="root"></div>
<script nonce="${nonce}" src="${script.toString()}"></script>
</body>
</html>`;
}

function nodeType(entity: Entity | undefined): string | undefined {
    return entity?.kind === 'annotationProperty' ? 'annotation' : entity?.kind;
}
