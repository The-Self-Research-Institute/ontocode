import { checkedFile } from '../../src/local/check/checkedFile';
import { addThoroughIssues, setIssues } from '../../src/local/check/issuesOfRun';
import { TextSnapshot } from '../../src/local/documents';
import type { ThoroughReport } from '../../src/local/report';
import { claimOf, questionOf, staysTrue } from '../../src/local/fixing/questions';
import { conflictWords, grouped, totalWords } from '../../src/local/issues/causes';
import type { Issue } from '../../src/local/issues/issue';
import type { CheckedFile } from '../../src/local/check/checkedFile';
import { problemPage } from '../../src/local/views/problemPage';
import { describe, expect, it, vi } from 'vitest';
import { oneAtATime } from '../../src/local/fixing/dialogs';
import { inheritedReasons } from '../../src/local/issues/inherited';
import { explainTogether } from '../../src/local/issues/rootCause';
import { IssueDraft, Severity } from '../../src/local/issues/issue';

vi.mock('vscode', async () => ({ ...await import('./vscodeStub'), window: { showInformationMessage: vi.fn() } }));

const OWL = 'http://www.w3.org/2002/07/owl#';
const same = { text: 'Guide is the same as Mini', drawn: ['Guide', OWL + 'equivalentClass', 'Mini'] as [string, string, string] };
const apart = { text: 'Guide and Mini cannot overlap', drawn: ['Guide', OWL + 'disjointWith', 'Mini'] as [string, string, string] };
const impossible = (iri: string, reasons: IssueDraft['reasons']): IssueDraft =>
  ({ code: 'IMPOSSIBLE', iri, reasons, severity: Severity.Serious, text: iri + " can't have members" });
const name = (iri: string) => iri;

describe('one cause behind several classes', () => {
  it('puts the cause first, names what it affects and says it in words', () => {
    const drafts = explainTogether([
      impossible('Pony', [{ text: 'Pony is a kind of Mini' }, same, apart]),
      impossible('Guide', [same, apart]),
    ], name);
    expect(drafts.map(draft => draft.iri)).toEqual(['Guide', 'Pony']);
    expect(drafts.map(draft => draft.cause?.text)).toEqual(['Guide and Mini conflict', 'Guide and Mini conflict']);
    expect(drafts[0].explained?.text).toBe('Nothing can be a Guide: Guide and Mini have the same members, yet cannot overlap. This affects 2 classes');
    expect(drafts.map(draft => draft.heading)).toEqual(['Guide and Mini must both be empty', undefined]);
    const asks = (draft: Partial<Issue>) => questionOf({ code: 'IMPOSSIBLE', iri: 'Pony', ...draft } as Issue, name);
    expect(asks({ heading: drafts[0].heading })).toBe('Guide and Mini must both be empty. What is wrong?');
    expect(asks({})).toBe('“Pony” can’t have members. What is wrong?');
    expect(drafts[1].explained?.text).toBe('Nothing can be a Pony, because of the conflict between Guide and Mini. This affects 2 classes');
  });

  it('does not group classes that only share one statement', () => {
    const drafts = explainTogether([
      impossible('Cat', [{ text: 'Cat is a kind of Guide' }, apart]),
      impossible('Dog', [{ text: 'Dog is a kind of Mini' }, apart]),
    ], name);
    expect(drafts.map(draft => draft.cause)).toEqual([undefined, undefined]);
  });

  it('does not promise reasons it does not have, nor an exact count', () => {
    const drafts = explainTogether([impossible('Guide', [same, apart]), impossible('Pony', [same, apart]), impossible('Far', [])], name);
    expect(drafts[0].explained?.text).toContain('This affects at least 2 classes');
    expect(drafts[2].explained?.text).toBe('Nothing can be a Far. The reason was not worked out for this one');
  });
});

describe('the classes a shared cause affects', () => {
  it('names each one with its reason and line, without a click', () => {
    const file = { stale: false, editable: true, report: {} } as unknown as CheckedFile;
    const issue = { id: 'a', code: 'IMPOSSIBLE', severity: 0, text: 'Guide cannot have members', reasons: [] } as unknown as Issue;
    const page = problemPage(file, [issue], {
      affected: [
        { iri: 'x:Guide', name: 'Guide', why: 'in the conflict itself', id: 'a' },
        { iri: 'x:Pony', name: '<Pony>', why: 'Pony is a kind of Mini', id: 'b', reason: 0, line: 6 },
      ],
    });
    expect(page).toContain('Affects 2 classes');
    expect(page).toContain('in the conflict itself');
    expect(page).toContain('&lt;Pony&gt;');
    expect(page).toContain('>line 6</a>');
  });
});

describe('counting conflicts instead of classes', () => {
  const inConflict = (key: string) => ({ cause: { key, text: '' } }) as unknown as Issue;

  it('says how many conflicts and how many classes, and what else is serious', () => {
    const serious = [inConflict('conflict a'), inConflict('conflict a'), inConflict('conflict b'), {} as Issue];
    expect(conflictWords(serious)).toBe('2 conflicts + 1 other');
    expect(conflictWords([{} as Issue])).toBeUndefined();
  });

  it('counts a conflict once, next to what else there is', () => {
    const own = { severity: Severity.Serious, ...inConflict('conflict a') } as Issue;
    const warning = { severity: Severity.Problem } as Issue;
    expect(grouped([own, { ...own }, warning, { ...warning }]).map(group => group.length)).toEqual([2, 1, 1]);
    expect(totalWords([own, { ...own }, warning, { ...warning }])).toBe('1 conflict, 2 warnings');
    expect(totalWords([warning])).toBeUndefined();
  });
});

describe('fixes offered in the panel', () => {
  const file = { stale: false, editable: true, report: {} } as unknown as CheckedFile;
  const issue = { id: 'a', code: 'IMPOSSIBLE', severity: 0, text: 'Guide cannot have members', reasons: [] } as unknown as Issue;
  const offer = (compares: boolean) => ({
    id: 'a', token: -1, nonce: 'n', compares,
    cards: [{ index: 1, action: 'Remove line 13', code: '<x>', claim: 'they overlap' }],
  });

  it('shows what each one removes, and tries them only when told to', () => {
    const tried = problemPage(file, [issue], { offer: offer(true) });
    expect(tried).toContain('Preview: remove line 13');
    expect(tried).not.toContain('&lt;x&gt;');
    expect(tried).toContain('data-result="0"');
    expect(tried).toContain("script-src 'nonce-n'");
    const untried = problemPage(file, [issue], { offer: offer(false) });
    expect(untried).not.toContain('data-result="0"');
    expect(untried).toContain('Show what follows from each');
  });

  it('offers nothing once the text has changed', () => {
    expect(problemPage({ ...file, stale: true }, [issue], { offer: offer(true) })).not.toContain('Remove line 13');
  });
});

describe('classes the checker did not explain', () => {
  const link = (iri: string, under: string, text: string) => ({ iri, under, because: { text, iris: [iri, under] } });

  it('takes the reason from the empty class the checker says it follows from', () => {
    const why = new Map([['Guide', [{ text: 'Guide is odd', iris: ['Guide'] }]]]);
    const follows = [link('Pony', 'Guide', 'Pony is a kind of Guide'), link('Foal', 'Pony', 'every Foal must have: p some Pony')];
    const { why: found, under } = inheritedReasons(why, follows, name);
    expect(found.get('Foal')?.map(reason => reason.text))
      .toEqual(['every Foal must have: p some Pony', 'Pony is a kind of Guide', 'Guide is odd']);
    expect([...under]).toEqual([['Pony', 'Guide'], ['Foal', 'Guide']]);
  });

  it('says at least when some classes are still unexplained', () => {
    const drafts = explainTogether([impossible('Guide', [same, apart]), impossible('Mini', [same, apart]), impossible('Far', [])], name);
    expect(drafts[0].cause?.atLeast).toBe(true);
    expect(conflictWords(drafts.map(draft => ({ ...draft, id: '', reasons: [] })) as Issue[])).toBe('1 conflict + 1 other');
  });
});

describe('what choosing a fix would claim', () => {
  const link = (predicate: string) => ({ text: '', statement: ['Guide', OWL + predicate, 'Mini'] as [string, string, string] });
  const equal = link('equivalentClass');
  const apartToo = link('disjointWith');

  it('says the two are the same thing when the other line keeps them identical', () => {
    expect(claimOf(apartToo, name, [equal, apartToo])).toBe('“Guide” and “Mini” are really the same thing');
    expect(staysTrue(apartToo, [equal, apartToo])).toBe('They keep exactly the same members.');
    expect(staysTrue(equal, [equal, apartToo])).toBe('They still cannot overlap.');
  });

  it('only says something can be both when nothing else makes them identical', () => {
    expect(claimOf(apartToo, name, [apartToo])).toBe('Something can be both “Guide” and “Mini”');
    expect(staysTrue(apartToo, [apartToo])).toBeUndefined();
  });

  it('folds away the changes that only concern the class looked at', () => {
    const file = { stale: false, editable: true, report: {} } as unknown as CheckedFile;
    const issue = { id: 'a', code: 'IMPOSSIBLE', severity: 0, text: 'Horse cannot have members', reasons: [] } as unknown as Issue;
    const card = (index: number, partial: boolean) => ({ index, action: 'Remove line ' + index, code: '', claim: '', partial });
    const page = problemPage(file, [issue], { offer: { id: 'a', token: -1, nonce: 'n', compares: false, about: 'Horse', cards: [card(5, true), card(12, false)] } });
    expect(page.indexOf('Preview: remove line 12')).toBeLessThan(page.indexOf('Or change why Horse is affected'));
    expect(page.indexOf('Or change why Horse is affected')).toBeLessThan(page.indexOf('Preview: remove line 5'));
  });
});

describe('one open question at a time', () => {
  it('refuses a second one and leaves the first alone', async () => {
    const dialogs = { choose: vi.fn(), confirm: vi.fn(), close: vi.fn() };
    let finish: (value: boolean) => void = () => undefined;
    const first = oneAtATime(dialogs, () => new Promise<boolean>(resolve => { finish = resolve; }));
    const second = vi.fn(async () => true);
    expect(await oneAtATime(dialogs, second)).toBe(false);
    expect(second).not.toHaveBeenCalled();
    expect(dialogs.close).not.toHaveBeenCalled();
    finish(true);
    expect(await first).toBe(true);
    expect(await oneAtATime(dialogs, second)).toBe(true);
  });
});

const follows = (chain: string[], top: string) => chain.map((iri, i) => {
  const under = i ? chain[i - 1] : top;
  return { iri, under, because: { text: iri + ' is a kind of ' + under, iris: [iri, under] } };
});

describe('inherited and look-alike reasons', () => {
  it('keeps the parent’s name in a sentence the child inherits', () => {
    const why = new Map([['Zone', [{ text: 'it is a kind of Meat', self: true, iris: ['Zone', 'Meat'] }]]]);
    const { why: found } = inheritedReasons(why, follows(['Kind'], 'Zone'), name);
    expect(found.get('Kind')?.map(reason => reason.text)).toEqual(['Kind is a kind of Zone', 'Zone is a kind of Meat']);
  });

  it('does not rename a class that is itself called it', () => {
    const why = new Map([['Zone', [{ text: 'it is a kind of Meat', iris: ['it', 'Meat'] }]]]);
    const { why: found } = inheritedReasons(why, follows(['Kind'], 'Zone'), name);
    expect(found.get('Kind')?.at(-1)?.text).toBe('it is a kind of Meat');
  });

  it('keeps a class far down a long chain in the same conflict', () => {
    const chain = Array.from({ length: 80 }, (_, i) => 'C' + i);
    const why = new Map([['Guide', [{ text: 'Guide is odd', iris: ['Guide'] }]]]);
    const { why: found, under } = inheritedReasons(why, follows(chain, 'Guide'), name);
    const drafts = explainTogether(['Guide', ...chain].map(iri => impossible(iri, found.get(iri))), name, under);
    expect(drafts).toHaveLength(81);
    expect(drafts.every(draft => draft.cause?.key === 'conflict Guide')).toBe(true);
    expect(found.get('C79')!.length).toBeLessThan(35);
  });

  it('does not merge two conflicts only because they read the same', () => {
    const pair = (space: string) => [
      { text: 'Guide and Mini cannot overlap', statement: [space + 'Guide', OWL + 'disjointWith', space + 'Mini'] as [string, string, string] },
    ];
    const drafts = explainTogether([impossible('a:Guide', pair('a:')), impossible('b:Guide', pair('b:'))], name);
    expect(drafts.map(draft => draft.cause)).toEqual([undefined, undefined]);
  });
});

describe('long chains and offered fixes', () => {
  it('names the class a shortened chain starts from', () => {
    const chain = Array.from({ length: 40 }, (_, i) => 'C' + i);
    const why = new Map([['Zone', [{ text: 'it is a kind of Nothing', self: true, iris: ['Zone'] }]]]);
    const { why: found } = inheritedReasons(why, follows(chain, 'Zone'), name);
    const said = found.get('C39')!.map(reason => reason.text);
    expect(said.at(-1)).toBe('Zone is a kind of Nothing');
    expect(said.filter(text => text.endsWith('Nothing'))).toHaveLength(1);
  });

  it('keeps every fix reachable when more exist than are tried', () => {
    const file = { stale: false, editable: true, report: {} } as unknown as CheckedFile;
    const issue = { id: 'a', code: 'IMPOSSIBLE', severity: 0, text: 'Guide cannot have members', reasons: [] } as unknown as Issue;
    const page = problemPage(file, [issue], {
      offer: { id: 'a', token: -1, nonce: 'n', compares: true, more: 6, cards: [{ index: 0, action: 'Remove line 2', code: '', claim: 'x' }] },
    });
    expect(page).toContain('See all 6 fixes');
  });
});

describe('what the thorough check adds', () => {
  it('keeps the quick reasons of a class it did not explain itself', () => {
    const empty = { file: '/a.ttl', brief: false, consistent: true, impossible: ['urn:A'] };
    const quick = { ...empty, why: [{ iri: 'urn:A', because: [{ text: 'A is odd', iris: ['urn:A'] }] }] };
    const document = new TextSnapshot('/a.ttl', '');
    const file = checkedFile(document, quick, { nearby: [], older: null, memory: '512m', thoroughSeconds: 30, failure: null, large: false, seen: '' });
    setIssues(file, document);
    addThoroughIssues(file, document, { ...empty, deep: 'done', why: [] } as unknown as ThoroughReport);
    expect(file.issues.find(issue => issue.code === 'IMPOSSIBLE')?.reasons.map(reason => reason.text)).toEqual(['A is odd']);
  });
});
