import { byCause, conflictKey, conflictWords, grouped } from '../issues/causes';
import { Issue, Severity } from '../issues/issue';
import { plural } from '../numbers';
import { Row, command } from './row';

export function verdictRows(issues: Issue[]): Row[] {
    const real = issues.filter(issue => issue.severity !== Severity.Hint);
    if (real.length < 2) { return []; }
    const oneConflict = grouped(real.filter(issue => issue.severity === Severity.Serious));
    if (oneConflict.length === 1 && conflictKey(oneConflict[0][0])) { return []; }
    const serious = real.filter(issue => issue.severity === Severity.Serious);
    const causes = byCause(real);
    const [first] = serious.length ? serious : causes[0];
    const label = serious.length ? 'Not ready: ' + (conflictWords(serious) ?? plural(serious.length, 'serious problem'))
        : real.every(issue => issue.code === 'MISSING_LABEL') ? plural(real.length, 'missing label')
            : plural(real.length, 'problem') + ' in ' + plural(causes.length, 'group');
    return [new Row(label, {
        icon: 'flag', description: first.range ? 'line ' + (first.range.start.line + 1) : '',
        tooltip: 'Start here: ' + (first.cause?.text ?? first.text), command: first.range && command('goTo', 'Go to line', first.range, undefined, first.iri)
    })];
}
