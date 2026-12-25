import * as vscode from 'vscode';

const SECTION = 'ontocode.check';

export function checksOnSave(): boolean {
    return vscode.workspace.getConfiguration(SECTION).get('onSave', true);
}

export function checksOnOpen(): boolean {
    return vscode.workspace.getConfiguration(SECTION).get('onOpen', true);
}

export function thoroughSeconds(): number {
    return vscode.workspace.getConfiguration(SECTION).get('thoroughSeconds', 30);
}
