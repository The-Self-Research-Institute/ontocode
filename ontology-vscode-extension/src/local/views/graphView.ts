import { randomBytes } from 'crypto';
import * as vscode from 'vscode';
import type { CheckedFile } from '../check/checkedFile';
import type { Session } from '../check/session';
import type { Edge, Entity } from '../report';

const DRAWN_WHOLE_BELOW = 2000;
const MOST_NEARBY = 120;
const STEPS = 2;

interface Drawing {
    iris: string[];
    edges: Edge[];
}

export class GraphView implements vscode.WebviewViewProvider, vscode.Disposable {
    private readonly webviews = new Set<vscode.Webview>();
    private readonly tabs = new Set<vscode.WebviewPanel>();
    private readonly subscriptions: vscode.Disposable[];
    private readonly folder: vscode.Uri;
    private neighbours: { file: CheckedFile; edges: Map<string, Edge[]> } | null = null;

    constructor(extension: vscode.Uri, private readonly session: Session) {
        this.folder = vscode.Uri.joinPath(extension, 'webview-src', 'dist', 'local-graph');
        this.subscriptions = [session.onDidChange(() => this.send()), session.onDidSelect(() => this.send())];
    }

    resolveWebviewView(view: vscode.WebviewView): void {
        view.onDidDispose(() => this.webviews.delete(view.webview));
        view.webview.options = this.options();
        this.fill(view.webview, false);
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
        webview.onDidReceiveMessage((message: { type: string; id?: string }) => {
            if (message.type === 'ready') { void webview.postMessage(this.content()); }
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
        const drawing = file ? this.drawingOf(file, selected) : { iris: [], edges: [] };
        return {
            nodes: drawing.iris.map(iri => ({ id: iri, label: this.session.name(iri), type: nodeType(file?.byIri.get(iri)) })),
            edges: drawing.edges.map((e, i) => ({ id: 'e' + i, from: e.from, to: e.to, type: e.type, label: e.type, name: e.name })),
            focus: selected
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
    --bg: var(--vscode-sideBar-background);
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
