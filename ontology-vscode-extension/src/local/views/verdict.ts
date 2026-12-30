import { byCause } from '../issues/causes';
import { Issue, Severity } from '../issues/issue';
import { plural } from '../numbers';
import { Row, command } from './row';

export function verdictRows(issues: Issue[]): Row[] {
    const real = issues.filter(issue => issue.severity !== Severity.Hint);
    if (real.length < 2) { return []; }
    const serious = real.filter(issue => issue.severity === Severity.Serious);
    const causes = byCause(real);
    const [first] = serious.length ? serious : causes[0];
    const label = serious.length ? 'Not ready: ' + plural(serious.length, 'serious problem')
        : plural(real.length, 'problem') + ', ' + plural(causes.length, 'cause');
    return [new Row(label, {
        icon: 'flag', description: first.range ? 'start at line ' + (first.range.start.line + 1) : '',
        tooltip: 'Start here: ' + (first.cause?.text ?? first.text), command: first.range && command('goTo', 'Go to line', first.range)
    })];
}
