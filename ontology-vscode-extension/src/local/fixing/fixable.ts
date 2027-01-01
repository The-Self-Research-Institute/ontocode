import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { CheckedFile } from '../check/checkedFile';
import type { Issue, IssueReason } from '../issues/issue';

export function canRemove(file: CheckedFile, reason: IssueReason): boolean {
    return Boolean(reason.statement && reason.range) && !reason.uri && file.editable && !file.stale;
}

export function canFix(file: CheckedFile, issue: Issue): boolean {
    if (file.stale || !file.editable || !issue.range || issue.fixed) { return false; }
    return issue.code === 'MISSING_LABEL' || Boolean(issue.suggestion ?? issue.splitInto) || issue.reasons.some(r => canRemove(file, r));
}

export function fixHint(issue: Issue): string {
    if (issue.splitInto) { return 'use ' + issue.splitInto.map(localName).join(' and '); }
    if (issue.suggestion) { return 'use ' + localName(issue.suggestion); }
    return issue.code === 'MISSING_LABEL' ? 'add a label' : 'you choose what to change';
}
