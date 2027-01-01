import * as path from 'path';
import { escapeHtml } from '../../../webview-src/utils/escapeHtml';
import { suggestLabel } from '../../../webview-src/utils/healthLabelSuggestion';
import type { CheckedFile } from '../check/checkedFile';
import type { Choice, Confirmation } from '../fixing/dialogs';
import type { Row } from './row';
import { canFix, canRemove, fixHint } from '../fixing/fixable';
import { Issue, IssueReason, Severity, orderedReasons } from '../issues/issue';
import { count } from '../numbers';

const LEVELS = ['Serious problem', 'Problem', 'Hint'];
const MOST_ISSUES = 5;
const MOST_REASONS = 12;
const MOST_DETAILS = 12;
const MOST_AFFECTED = 12;

export interface Affected {
    iri: string;
    name: string;
    why: string;
    id: string;
    reason?: number;
    line?: number;
}

export interface LabelRow {
    name: string;
    suggested: string;
}

export interface Offer {
    id: string;
    token: number;
    nonce: string;
    cards: Array<{ index: number; action: string; code: string; claim: string; stays?: string; partial?: boolean; key?: string }>;
    about?: string;
    more?: number;
    compares: boolean;
}

export interface PanelState {
    position?: { index: number; total: number };
    unsaved?: string[];
    details?: { name: string; rows: Row[] };
    current?: { id: string; index: number };
    affected?: Affected[];
    offer?: Offer;
}

export function problemPage(file: CheckedFile, issues: Issue[], { position, unsaved = [], details, current, affected = [], offer }: PanelState = {}): string {
    const shown = file.stale ? [] : issues.slice(0, MOST_ISSUES);
    const left = file.stale ? 0 : issues.length - shown.length;
    const body = file.stale
        ? '<p role="status">The text has changed. Check this file again to refresh the line numbers and fixes.</p>'
        : shown.map((issue, index) => section(file, issue, current, index ? [] : affected, index ? undefined : offer)).join('\n');
    const offered = !file.stale && offer?.compares && shown[0]?.id === offer.id ? offer : undefined;
    return page([
        position && !file.stale ? steps(position) : '',
        body,
        left > 0 ? `<p>${count(left)} more in the list on the left.</p>` : '',
        unsaved.length ? fixedNote(unsaved) : '',
        details ? detailsBox(details.name, details.rows) : '',
        offered ? listener(offered.token, offered.nonce) : ''
    ].join('\n'), offered?.nonce ?? '');
}

function listener(token: number, nonce: string): string {
    return `<script nonce="${nonce}">
const host = acquireVsCodeApi();
window.addEventListener('message', ({ data }) => {
    const card = document.querySelector('[data-result="' + Number(data.result) + '"]');
    if (card && data.token === ${token}) { card.textContent = String(data.text); }
});
host.postMessage({ token: ${token}, ready: true });
</script>`;
}

export function reasonKey({ statement, text }: IssueReason): string {
    return statement ? statement.join(' ') : text;
}

function offerCards(issue: Issue, { cards, compares, about, more }: Offer): string {
    const card = ({ index, action, code, claim, stays, key }: Offer['cards'][number], position: number): string =>
        `<div class="choice"><strong>${escapeHtml(action)}</strong>${/^Remove line \d+$/.test(action) ? '' : `<code>${escapeHtml(code)}</code>`}<small>Choose this if: ${escapeHtml(claim)}</small>`
        + (stays ? `<small>${escapeHtml(stays)}</small>` : '')
        + (compares ? `<small class="outcome" role="status" data-result="${position}">Trying it out…</small>` : '')
        + `<a class="fix" href="${link('fix', issue.id, index, key)}">Preview: ${escapeHtml(action.charAt(0).toLowerCase() + action.slice(1))}</a></div>`;
    const shown = (partial: boolean): string => cards.map((found, position) => (Boolean(found.partial) === partial ? card(found, position) : '')).join('');
    const others = shown(true);
    return '<div class="caps">Choose a fix</div>' + shown(false)
        + (others ? `<details><summary>Or change why ${escapeHtml(about ?? 'this class')} is affected</summary>${others}</details>` : '')
        + (compares && !more ? '' : `<a class="quiet" href="${link('fix', issue.id)}">${more ? 'See all ' + more + ' fixes' : 'Show what follows from each'}</a>`)
        + '<p>Nothing changes until you have seen it.</p>';
}

export function choicePage(token: number, title: string, note: string, choices: Choice[], compared = 0, nonce = ''): string {
    const result = (index: number): string => (index < compared
        ? `<small class="outcome" role="status" data-result="${index}">Trying it out…</small>` : '');
    const card = ({ label, description, action, code }: Choice, index: number): string => (action
        ? `<strong>${escapeHtml(action)}</strong><code>${escapeHtml(code ?? '')}</code>`
            + `<small>Choose this if: ${escapeHtml(label)}</small>${result(index)}<span class="pick">Preview this change</span>`
        : `<span>${escapeHtml(label)}</span><small>${escapeHtml(description)}</small>${result(index)}`);
    const options = choices.map((choice, index) => `<a class="choice" href="${link('answer', token, index)}">${card(choice, index)}</a>`);
    const script = compared ? `<script nonce="${nonce}">
const host = acquireVsCodeApi();
window.addEventListener('message', ({ data }) => {
    const card = document.querySelector('[data-result="' + Number(data.result) + '"]');
    if (card) { card.textContent = String(data.text); }
});
host.postMessage({ token: ${token}, ready: true });
</script>` : '';
    return page(`<div class="caps">Review change</div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(note)}.</p>
${options.join('\n')}
<a class="quiet" href="${link('answer', token, -1)}">Cancel</a>
${script}`, compared ? nonce : '');
}

export function confirmPage(token: number, { question, change, removed, added, effect, warning, yes }: Confirmation): string {
    return page(`<div class="caps">Review change</div><h2>${escapeHtml(question)}</h2>
<pre class="${added ? 'added' : 'removed'}">${removed.map(line => (added ? '+ ' : '− ') + escapeHtml(line)).join('\n')}</pre>
<p>${escapeHtml(change)} You can undo it.</p>
${warning ? `<div class="warning" role="alert">${escapeHtml(warning)}</div>` : ''}
${effect ? `<div class="effect">${escapeHtml(effect)}</div>` : ''}
<a class="fix" href="${link('answer', token, 0)}">${escapeHtml(yes)}</a>
<a class="quiet" href="${link('answer', token, -1)}">Cancel</a>`);
}

export function labelsPage(token: number, names: LabelRow[], more: number, nonce: string): string {
    const rows = names.map(({ name, suggested }, index) => `<div class="row"><label><input type="checkbox" data-row="${index}" checked> ${escapeHtml(name)}</label>`
        + `<input type="text" maxlength="200" data-text="${index}" aria-label="Label for ${escapeHtml(name)}" value="${escapeHtml(suggested)}"></div>`);
    return page(`<div class="caps">Label review</div><h2>Choose labels</h2><p class="dim">Names and web addresses stay as they are.</p>
${rows.join('\n')}
${more ? `<p class="dim">${count(more)} more can be reviewed after these.</p>` : ''}
<button type="button" class="fix" id="next">Preview</button>
<a class="quiet" href="${link('answer', token, -1)}">Cancel</a>
<script nonce="${nonce}">
const host = acquireVsCodeApi();
const button = document.getElementById('next');
const chosen = () => [...document.querySelectorAll('[data-row]')].filter(box => box.checked)
    .map(box => ({ index: Number(box.dataset.row), text: document.querySelector('[data-text="' + box.dataset.row + '"]').value.trim() }));
const update = () => {
    const labels = chosen();
    button.disabled = !labels.length || labels.some(label => !label.text);
    button.textContent = 'Preview ' + labels.length + ' selected';
};
document.addEventListener('input', update);
button.addEventListener('click', () => host.postMessage({ token: ${token}, labels: chosen() }));
update();
</script>`, nonce);
}

export function busyPage(text: string): string {
    return page(`<p role="status">${escapeHtml(text)}…</p>`);
}

export function fixedPage(unsaved: string[], left = 0): string {
    if (left) { return page(fixedNote(unsaved) + `<a class="fix" href="${link('problem.step', 1)}">Next problem (${count(left)} left)</a>`); }
    return page(fixedNote(unsaved));
}

function fixedNote(unsaved: string[]): string {
    return `<div class="fixed" role="status">${[...unsaved].reverse().map(text => `<p>✓ ${escapeHtml(text)}</p>`).join('')}
<p>Not saved yet.</p><a class="quiet" href="${link('undoFix')}">Undo last change</a></div>`;
}

function steps({ index, total }: { index: number; total: number }): string {
    return `<nav aria-label="Problems"><a href="${link('problem.step', -1)}" aria-label="Previous problem">‹</a>`
        + `<span>${index + 1} of ${total}</span><a href="${link('problem.step', 1)}" aria-label="Next problem">›</a></nav>`;
}

function detailsBox(name: string, rows: Row[]): string {
    const said = rows.map(row => {
        const title = escapeHtml(String(row.label));
        if (!row.children) { return `<dt>${title}</dt><dd>${escapeHtml(String(row.description ?? ''))}</dd>`; }
        const children = row.children();
        const items = children.slice(0, MOST_DETAILS).map(child => {
            const [target] = child.command?.arguments ?? [];
            const words = escapeHtml(String(child.label));
            if (child.command?.command === 'ontocode.select') { return `<a href="${link('select', String(target))}">${words}</a>`; }
            if (child.command?.command !== 'ontocode.goTo') { return `<span>${words}</span>`; }
            return `<a title="${escapeHtml(String(child.description ?? ''))}" href="${link('goTo', target)}">${words}</a>`;
        });
        const left = children.length - MOST_DETAILS;
        return `<dt>${title}</dt><dd>${items.join(', ')}${left > 0 ? ` and ${count(left)} more` : ''}</dd>`;
    });
    return `<aside aria-label="Details"><details><summary class="caps">Details · ${escapeHtml(name)}</summary><dl>${said.join('')}</dl></details></aside>`;
}

function section(file: CheckedFile, issue: Issue, current?: PanelState['current'], affected: Affected[] = [], offer?: Offer): string {
    const { clash, explained, note, reasons, severity } = issue;
    const said = offer?.id === issue.id && issue.heading ? [] : [explained?.text, note?.text].filter(Boolean);
    const label = issue.code === 'MISSING_LABEL' && issue.iri ? suggestLabel(issue.iri) : '';
    return `<section>
<div><span class="${severity === Severity.Serious ? 'serious' : ''}">${LEVELS[severity]}</span>${conflictCount(issue, affected)} · checked locally${file.report.rules ? ' · SWRL skipped' : ''}</div>
<h2>${escapeHtml(issue.heading ?? issue.text)}</h2>
${label ? `<p>Suggested label <strong>${escapeHtml(label)}</strong></p>` : ''}
${said.length ? `<p>${escapeHtml(said.join('. '))}.</p>` : ''}
${reasons.length ? reasonList(issue, current?.id === issue.id ? current.index : -1) : ''}
${affected.length > 1 ? affectedList(affected, Boolean(issue.cause?.atLeast)) : ''}
${offer?.id === issue.id ? offerCards(issue, offer) : canFix(file, issue) ? fixButton(file, issue) : ''}
${label && canFix(file, issue) ? `<a class="quiet" href="${link('labels.review')}">Review all missing labels</a>` : ''}
${formalList(reasons)}
${clash ? `<p class="dim">Web address (IRI): ${escapeHtml(clash.about)}</p>` : ''}
</section>`;
}

function reasonList(issue: Issue, current: number): string {
    const { id, reasons, reasonsAreExamples } = issue;
    const left = reasons.length - MOST_REASONS;
    const items = orderedReasons(issue).slice(0, MOST_REASONS).map(({ reason, index }) => `<li>${place(id, reason, index, index === current)}</li>`);
    const title = reasonsAreExamples ? 'Where' : 'Why this happens';
    return `<div class="caps">${title}</div><ol aria-label="${title}">${items.join('')}</ol>`
        + (left > 0 ? `<p>${count(left)} more in the list on the left.</p>` : '');
}

function place(id: string, { range, uri, text }: IssueReason, index: number, current: boolean): string {
    if (!range) { return `<span class="step"><span>${escapeHtml(text)}</span></span>`; }
    const file = uri ? path.basename(uri.fsPath) + ' · ' : '';
    return `<a class="step"${current ? ' aria-current="step"' : ''} href="${link('goToReason', id, index)}"><span>${escapeHtml(file + text)}</span><span class="line">line ${range.start.line + 1}</span></a>`;
}

function conflictCount({ cause }: Issue, affected: Affected[]): string {
    return cause?.key.startsWith('conflict ') && affected.length > 1 ? ` · 1 conflict, ${cause.atLeast ? 'at least ' : ''}${count(affected.length)} classes` : '';
}

function affectedList(affected: Affected[], atLeast: boolean): string {
    const items = affected.slice(0, MOST_AFFECTED).map(({ iri, name, why, id, reason, line }) => {
        const where = reason === undefined ? ''
            : ` <a class="line" href="${link('goToReason', id, reason)}">line ${Number(line)}</a>`;
        return `<li><a href="${link('select', iri)}">${escapeHtml(name)}</a><span class="dim"> · ${escapeHtml(why)}</span>${where}</li>`;
    });
    const left = affected.length - MOST_AFFECTED;
    return `<details><summary>Affects ${atLeast ? 'at least ' : ''}${count(affected.length)} classes</summary><ul class="affected">${items.join('')}</ul>`
        + (left > 0 ? `<p>${count(left)} more in the list on the left.</p>` : '') + '</details>';
}

function formalList(reasons: IssueReason[]): string {
    const formal = reasons.flatMap(reason => (reason.formal ? [reason.formal] : [])).slice(0, MOST_REASONS);
    return formal.length ? `<details><summary>Formal OWL statements</summary><pre>${formal.map(escapeHtml).join('\n')}</pre></details>` : '';
}

function fixButton(file: CheckedFile, issue: Issue): string {
    const compares = !issue.suggestion && !issue.splitInto && issue.code !== 'MISSING_LABEL'
        && issue.reasons.filter(reason => canRemove(file, reason)).length > 1;
    const words = compares ? 'Compare the fixes' : 'Preview fix: ' + fixHint(issue);
    return `<a class="fix" title="You see the change first, and you can undo it." href="${link('fix', issue.id)}">${escapeHtml(words)}</a>`
        + '<p class="dim">Nothing changes until you have seen it.</p>';
}

function link(command: string, ...args: unknown[]): string {
    return escapeHtml('command:ontocode.' + command + '?' + encodeURIComponent(JSON.stringify(args)));
}

function page(body: string, nonce = ''): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'${nonce ? `; script-src 'nonce-${nonce}'` : ''}">
<title>Problem</title>
<style>
body { margin: 0; padding: 4px 12px 12px; color: var(--vscode-foreground); font-family: var(--vscode-font-family, system-ui); font-size: var(--vscode-font-size, 13px); line-height: 1.4; overflow-wrap: anywhere; }
section + section { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--vscode-panel-border, #8884); }
h2 { margin: 6px 0; font-size: 1.08em; line-height: 1.3; }
small, code, pre { font-size: 1em; }
p { margin: 6px 0; }
a { color: var(--vscode-textLink-foreground); text-decoration: none; }
a:focus-visible, summary:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
nav { display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin: 0 -12px 8px; padding: 2px 10px 4px; border-bottom: 1px solid var(--vscode-panel-border, #8884); }
a.step[aria-current] { background: var(--vscode-list-inactiveSelectionBackground, var(--vscode-list-hoverBackground)); border-color: var(--vscode-focusBorder); }
aside { margin: 16px -12px 0; padding: 0 12px; border-top: 1px solid var(--vscode-panel-border, #8884); }
dl { margin: 6px 0; }
dt { margin-top: 8px; font-weight: 600; }
dd { margin: 1px 0 0; }
nav a { font-size: 1.5em; line-height: 1; padding: 0 6px; color: var(--vscode-foreground); }
.caps { margin-top: 14px; font-weight: 600; }
ol { margin: 6px 0; padding: 0; list-style: none; counter-reset: step; }
li { counter-increment: step; }
.step { display: grid; grid-template-columns: 20px 1fr auto; gap: 8px; align-items: start; padding: 7px 5px; border: 1px solid transparent; border-radius: 3px; color: var(--vscode-foreground); }
.step::before { content: counter(step); display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; font-size: .9em; font-weight: 600; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
a.step:hover { background: var(--vscode-list-hoverBackground); border-color: var(--vscode-focusBorder); }
.line { color: var(--vscode-textLink-foreground); text-decoration: underline; font-variant-numeric: tabular-nums; }
.serious { color: var(--vscode-errorForeground); font-weight: 600; }
.fix, .choice { display: block; margin: 8px 0; padding: 7px 9px; border-radius: 2px; }
.fix { text-align: center; font-weight: 600; color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: 1px solid var(--vscode-button-border, transparent); }
.fix:hover { background: var(--vscode-button-hoverBackground); }
.choice { border: 1px solid var(--vscode-panel-border, #8884); color: var(--vscode-foreground); }
.choice:hover { background: var(--vscode-list-hoverBackground); border-color: var(--vscode-focusBorder); }
.choice small { display: block; color: var(--vscode-foreground); }
.choice small.outcome { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--vscode-panel-border, #8884); white-space: pre-wrap; color: var(--vscode-foreground); }
.choice strong { display: block; }
.choice code { text-decoration: none; color: var(--vscode-foreground); display: block; margin: 5px 0; padding: 5px 6px; white-space: pre-wrap; font-family: var(--vscode-editor-font-family, monospace); background: var(--vscode-textCodeBlock-background); }
.pick { display: block; margin-top: 8px; padding: 5px; text-align: center; font-weight: 600; border-radius: 2px; color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
.choice:hover .pick { background: var(--vscode-button-hoverBackground); }
.affected { margin: 6px 0; padding: 0; list-style: none; }
.affected li { padding: 2px 0; }
.quiet { display: inline-block; padding: 4px 0; }
summary { cursor: pointer; margin-top: 10px; }
pre { margin: 8px 0; padding: 7px; white-space: pre-wrap; font-family: var(--vscode-editor-font-family, monospace); background: var(--vscode-textCodeBlock-background); }
.removed { background: var(--vscode-diffEditor-removedTextBackground); }
.effect { white-space: pre-wrap; padding: 8px; border: 1px solid var(--vscode-panel-border, #8884); border-radius: 3px; }
.warning { white-space: pre-wrap; margin: 8px 0; padding: 8px; border: 1px solid var(--vscode-editorWarning-foreground, #cca700); border-left-width: 4px; border-radius: 3px; }
.fixed { margin-top: 12px; color: var(--vscode-foreground); }
.row { margin: 8px 0; }
.row input[type=text] { box-sizing: border-box; width: 100%; margin-top: 3px; padding: 4px 6px; font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, #8886); }
button.fix { width: 100%; font: inherit; font-weight: 600; cursor: pointer; }
button.fix:disabled { opacity: .5; cursor: default; }
.added { background: var(--vscode-diffEditor-insertedTextBackground); }
</style>
</head>
<body>
${body}
</body>
</html>`;
}
