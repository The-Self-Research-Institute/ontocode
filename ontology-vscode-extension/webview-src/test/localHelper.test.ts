import { EventEmitter } from 'events';
import { spawn } from 'child_process';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Helper } from '../../src/local/helper';

vi.mock('child_process', () => ({ spawn: vi.fn(), default: { spawn: vi.fn() } }));

const FILE = 'C:/பண்ணை/牛.ttl';

describe('starting the Java program', () => {
  const sent = vi.fn();
  const commandLine = () => vi.mocked(spawn).mock.calls[0][1] as string[];
  const input = () => (sent.mock.calls[0][0] as Buffer).toString('utf8');

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(spawn).mockImplementation((() => {
      const child = Object.assign(new EventEmitter(), {
        stdin: Object.assign(new EventEmitter(), { end: sent }), stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn(),
      });
      setTimeout(() => {
        child.stdout.emit('data', Buffer.from('OK\n'));
        child.emit('close', 0, null);
      });
      return child;
    }) as unknown as typeof spawn);
  });

  it('sends file names as input, because Windows spoils other alphabets on a command line', async () => {
    const args = ['check', '--original', FILE, FILE];
    await new Helper('C:/studio/checker', () => undefined).run(args, () => undefined).done;
    expect(commandLine().join(' ')).toMatch(/^[ -~]*$/);
    expect(input()).toBe(JSON.stringify(args) + '\n');
  });

  it('sends an edit and both texts as input', async () => {
    const args = ['ttl', 'change', 'http://example.org/பசு', '', 'lit', 'one\ntwo', '', '', '牛'];
    expect(await new Helper('C:/studio/checker', () => undefined).verify(args, 'before', 'after')).toBe('as asked');
    expect(commandLine().join(' ')).toMatch(/^[ -~]*$/);
    expect(input()).toBe(JSON.stringify(['edit', ...args]) + '\nbefore\0after');
  });
});
