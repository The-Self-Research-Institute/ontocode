import * as path from 'path';
import * as vscode from 'vscode';
import { checkedFile, openIssues } from '../check/checkedFile';
import type { Display } from '../check/display';
import { setIssues } from '../check/issuesOfRun';
import type { FolderFile, Session } from '../check/session';
import { ONTOLOGY_GLOB, isLarge, openText } from '../documents';
import type { Helper } from '../helper';
import { grouped } from '../issues/causes';
import { Severity } from '../issues/issue';
import { plural } from '../numbers';
import type { CheckReport } from '../report';
import { TemporaryFolder } from '../temporary';

const MOST_FILES = 200;
const MOST_NEARBY = 60;

export async function checkFolder(helper: Helper, session: Session, display: Display): Promise<number> {
    const found = await vscode.workspace.findFiles(ONTOLOGY_GLOB, '**/node_modules/**', MOST_FILES + 1);
    const uris = found.slice(0, MOST_FILES);
    if (!uris.length) {
        void vscode.window.showInformationMessage('There are no ontology files in the open folder.');
        return 0;
    }
    display.busy('Checking ' + plural(uris.length, 'file'));
    const reports = await reportsOf(helper, uris.map(uri => uri.fsPath).sort());
    const files: FolderFile[] = [];
    for (const report of reports) { files.push(await folderFile(report, display)); }
    session.folder = files;
    display.update();
    session.refresh();
    const serious = files.filter(f => f.serious).length;
    const unchecked = uris.length - files.length;
    const more = found.length > MOST_FILES;
    const missing = (unchecked ? ', ' + unchecked + ' not checked' : '') + (more ? ', only the first ' + MOST_FILES + ' were tried' : '');
    display.message((serious ? '$(error)' : unchecked || more ? '$(warning)' : '$(pass)') + ' Folder: ' + plural(files.length, 'file') + ', '
        + serious + ' with serious problems' + missing);
    await vscode.commands.executeCommand('workbench.actions.view.problems');
    return files.length;
}

async function reportsOf(helper: Helper, files: string[]): Promise<CheckReport[]> {
    const folder = new TemporaryFolder();
    const reports: CheckReport[] = [];
    try {
        const list = folder.write('files.txt', files.join('\n'));
        await helper.run<CheckReport>(['check-all', list], report => reports.push(report), '1g').done;
    } finally {
        folder.remove();
    }
    return reports;
}

async function folderFile(report: CheckReport, display: Display): Promise<FolderFile> {
    const document = await openText(report.file);
    const nearby = await Promise.all((report.imports ?? []).slice(0, MOST_NEARBY).map(openText));
    const file = checkedFile(document, report, {
        nearby, older: null, memory: '1g', thoroughSeconds: 0, failure: null, large: isLarge(report.file), seen: undefined
    });
    setIssues(file, document);
    const issues = openIssues(file);
    display.mark(document.uri, issues);
    const amount = (severity: Severity): number => grouped(issues.filter(i => i.severity === severity)).length;
    return {
        name: vscode.workspace.asRelativePath(document.uri) || path.basename(report.file), uri: document.uri,
        serious: amount(Severity.Serious), problems: amount(Severity.Problem)
    };
}
