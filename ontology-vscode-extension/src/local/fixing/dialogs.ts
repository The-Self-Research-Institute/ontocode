import * as vscode from 'vscode';

export interface Choice {
    label: string;
    description: string;
    action?: string;
    code?: string;
}

export interface Confirmation {
    question: string;
    change: string;
    removed: string[];
    added?: boolean;
    effect: string;
    warning?: string;
    yes: string;
}

export interface Dialogs {
    choose(title: string, note: string, choices: Choice[], outcomes?: Array<() => Promise<string>>): Promise<number | undefined>;
    confirm(confirmation: Confirmation): Promise<boolean>;
    close(): void;
}

export const nativeDialogs: Dialogs = {
    async choose(title, note, choices) {
        const items = choices.map((choice, index) => ({ ...choice, index }));
        return (await vscode.window.showQuickPick(items, { title, placeHolder: note }))?.index;
    },
    async confirm({ question, change, effect, warning, yes }) {
        const detail = [change + ' You can undo it.', warning, effect].filter(Boolean).join('\n\n');
        return await vscode.window.showWarningMessage(question, { modal: true, detail }, yes) === yes;
    },
    close: () => undefined
};

const answering = new WeakSet<Dialogs>();

export async function oneAtATime(dialogs: Dialogs, run: () => Promise<boolean>): Promise<boolean> {
    if (answering.has(dialogs)) {
        void vscode.window.showInformationMessage('Finish or cancel the open fix first.');
        return false;
    }
    answering.add(dialogs);
    try {
        return await run();
    } finally {
        answering.delete(dialogs);
        dialogs.close();
    }
}
