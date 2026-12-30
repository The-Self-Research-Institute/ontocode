import * as path from 'path';
import * as vscode from 'vscode';
import type { Session } from '../check/session';
import { Baseline, Commit, gitApi } from '../git';

const MOST_COMMITS = 40;

type VersionItem = vscode.QuickPickItem & { baseline: Baseline | null | 'ask' | 'file' };

export async function pickBaseline(session: Session): Promise<boolean | 'file'> {
    if (!session.file) { return false; }
    const api = await gitApi();
    if (!api) { return 'file'; }
    const uri = vscode.Uri.file(session.file.file);
    const repository = api.getRepository(uri);
    if (!repository) { return 'file'; }
    const commits = await repository.log({ maxEntries: MOST_COMMITS, path: uri.fsPath });
    const items: VersionItem[] = [...commits.map(commitItem), { label: 'A branch or tag…', baseline: 'ask' },
        { label: 'Another file…', description: 'lists what only one of the two files says', baseline: 'file' }];
    const picked = await vscode.window.showQuickPick(items, {
        title: 'Show what is new since', placeHolder: 'Pick an earlier version of ' + path.basename(uri.fsPath), matchOnDescription: true
    });
    if (!picked) { return false; }
    if (picked.baseline === 'file') { return 'file'; }
    const baseline = picked.baseline === 'ask' ? await askForReference() : picked.baseline;
    if (baseline === undefined) { return false; }
    session.baseline = baseline;
    return true;
}

function commitItem(commit: Commit, position: number): VersionItem {
    const label = commit.message.split('\n')[0];
    const date = commit.authorDate ?? commit.commitDate;
    const day = date ? new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    return {
        label, description: day + (position ? '' : ' · last commit'),
        baseline: position ? { reference: commit.hash, name: '“' + label + '”' } : null
    };
}

async function askForReference(): Promise<Baseline | undefined> {
    const reference = await vscode.window.showInputBox({
        title: 'Branch or tag', validateInput: value => (/^-|\s/.test(value) ? 'Not a branch or tag name' : undefined)
    });
    return reference ? { reference, name: '“' + reference + '”' } : undefined;
}
