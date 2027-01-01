import * as vscode from 'vscode';
import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { Session } from '../check/session';
import { grouped, rootOf } from '../issues/causes';
import type { Issue } from '../issues/issue';
import { EQUIVALENT } from '../text/format';
import { canFix } from './fixable';

export class QuickFixes implements vscode.CodeActionProvider {
    static readonly metadata = { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] };

    constructor(private readonly session: Session) { }

    provideCodeActions(document: vscode.TextDocument, range: vscode.Range): vscode.CodeAction[] {
        const { file } = this.session;
        if (file?.file !== document.fileName) { return []; }
        const here = (issue: Issue): boolean => [issue.range, ...(issue.cause ? issue.reasons.map(reason => (reason.uri ? undefined : reason.range)) : [])]
            .some(found => found?.intersection(range));
        const ownLine = (issue: Issue): boolean => issue.reasons.some(({ statement, uri, range: line }) => statement && !uri
            && (statement[0] === issue.iri || (statement[1] === EQUIVALENT && statement[2] === issue.iri)) && line?.intersection(range));
        const offered = grouped(this.session.visibleIssues()).flatMap(group => {
            if (!group.some(here)) { return []; }
            const usable = (issue: Issue): boolean => canFix(file, issue);
            const root = rootOf(group);
            const own = group.find(issue => issue !== root && ownLine(issue) && usable(issue));
            const main = usable(root) ? root : group.find(issue => usable(issue) && here(issue));
            return [...new Set([own, main])].filter(issue => issue !== undefined);
        });
        return offered.map(issue => {
            const action = new vscode.CodeAction(titleOf(issue), vscode.CodeActionKind.QuickFix);
            action.command = { command: 'ontocode.fix', title: action.title, arguments: [issue] };
            action.isPreferred = Boolean(issue.suggestion);
            return action;
        });
    }
}

function titleOf(issue: Issue): string {
    if (issue.splitInto) { return 'Change to ' + issue.splitInto.map(localName).join(' and '); }
    if (issue.suggestion) { return 'Change to ' + localName(issue.suggestion); }
    return issue.code === 'MISSING_LABEL' ? 'Add a label to ' + localName(issue.iri ?? '') + '…' : 'Fix: ' + issue.text + '…';
}
