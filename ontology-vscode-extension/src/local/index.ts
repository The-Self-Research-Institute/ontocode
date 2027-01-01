import * as path from 'path';
import * as vscode from 'vscode';
import { Checker } from './check/checker';
import { FileComparison } from './check/comparison';
import { Display } from './check/display';
import { Session } from './check/session';
import { registerCommands } from './commands/register';
import { ONTOLOGY_GLOB } from './documents';
import { EditorPlaces } from './editor';
import { EntityEdits } from './fixing/entityEdits';
import { FileEditor } from './fixing/fileEditor';
import { IssueFixer } from './fixing/fixIssue';
import { QuickFixes } from './fixing/quickFixes';
import { StatementRemoval } from './fixing/removeStatement';
import { Helper } from './helper';
import { FolderSearch } from './navigation/folderSearch';
import { NavigationProvider } from './navigation/providers';
import { GraphView } from './views/graphView';
import { ProblemView } from './views/problemView';
import { Sidebar } from './views/sidebar';
import { Watcher } from './watching';

const FILES: vscode.DocumentFilter = { scheme: 'file', pattern: ONTOLOGY_GLOB };

export function startLocalCheck(context: vscode.ExtensionContext): void {
    const output = vscode.window.createOutputChannel('OntoCode check');
    const log = (text: string): void => output.appendLine(new Date().toLocaleTimeString('en-GB') + ' ' + text);
    context.subscriptions.push(output);
    try {
        start(context, log, () => output.show());
    } catch (error) {
        log('The checks without sign-in could not start. ' + error);
    }
}

function start(context: vscode.ExtensionContext, log: (text: string) => void, showLog: () => void): void {
    const helper = new Helper(path.join(context.extensionPath, 'checker'), log);
    const session = new Session();
    const display = new Display(session);
    const places = new EditorPlaces(session);
    const checker = new Checker(helper, session, display, log);
    const comparison = new FileComparison(helper, session);
    checker.afterCheck = () => comparison.again();
    const openReportPage = (): PromiseLike<boolean> => vscode.env.openExternal(vscode.Uri.parse(context.extension.packageJSON.bugs.url));
    const openHelp = (): PromiseLike<unknown> =>
        vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.joinPath(context.extensionUri, 'readme.md'));
    const services = { helper, session, checker, display, places };
    const editor = new FileEditor(services);
    const edits = new EntityEdits(session, editor);
    const problem = new ProblemView(session);
    const removal = new StatementRemoval(services, editor, problem);
    problem.removal = removal;
    const fixer = new IssueFixer(session, edits, removal, problem);
    const search = new FolderSearch(log);
    const navigation = new NavigationProvider(search);
    const graph = new GraphView(context.extensionUri, session);
    context.subscriptions.push(
        session, display, graph, problem, new Sidebar(session, problem),
        ...registerCommands({ ...services, comparison, search, edits, removal, fixer, graph, problem, showLog, openHelp, openReportPage }),
        vscode.window.registerWebviewViewProvider('ontocode.problem', problem),
        vscode.window.registerWebviewViewProvider('ontocode.graph', graph, { webviewOptions: { retainContextWhenHidden: true } }),
        vscode.languages.registerDefinitionProvider(FILES, navigation),
        vscode.languages.registerReferenceProvider(FILES, navigation),
        vscode.languages.registerCodeActionsProvider(FILES, new QuickFixes(session), QuickFixes.metadata),
        new Watcher({ session, checker, display, places, editor }),
        { dispose: () => checker.stop() }
    );
}
