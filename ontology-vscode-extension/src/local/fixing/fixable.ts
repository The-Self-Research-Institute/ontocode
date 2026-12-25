import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { CheckedFile } from '../check/checkedFile';
import type { Issue, IssueReason } from '../issues/issue';

export function canRemove(file: CheckedFile, reason: IssueReason): boolean {
    return Boolean(reason.statement && reason.range) && !reason.uri && !file.large;
}

export function canFix(file: CheckedFile, issue: Issue): boolean {
    if (file.large || file.style || !issue.range || issue.fixed) { return false; }
    return issue.code === 'MISSING_LABEL' || Boolean(issue.suggestion) || issue.reasons.some(r => canRemove(file, r));
}

export function fixHint(issue: Issue): string {
    if (issue.suggestion) { return 'use ' + localName(issue.suggestion); }
    return issue.code === 'MISSING_LABEL' ? 'add a label' : 'choose what is wrong';
}
