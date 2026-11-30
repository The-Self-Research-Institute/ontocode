import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

type Rgba = [number, number, number, number];

const toastCss = readFileSync(path.resolve(__dirname, '../components/ToastNotification.css'), 'utf-8');
const themeCss = readFileSync(path.resolve(__dirname, '../index.css'), 'utf-8');

const block = (css: string, selector: RegExp): string => {
  const m = selector.exec(css);
  if (!m) {
    throw new Error('block not found');
  }
  const open = css.indexOf('{', m.index);
  return css.slice(open + 1, css.indexOf('}', open));
};

const tokens = (body: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    out[m[1]] = m[2].trim();
  }
  return out;
};

const light = tokens(block(themeCss, /:root\s*\{/));
const dark = { ...light, ...tokens(block(themeCss, /^\.dark\s*\{/m)) };

const parse = (value: string): Rgba => {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /^rgba?\(([^)]+)\)$/.exec(value);
  if (rgba) {
    const p = rgba[1].split(',').map(x => parseFloat(x));
    return [p[0], p[1], p[2], p[3] ?? 1];
  }
  throw new Error('cannot parse ' + value);
};

const over = (top: Rgba, base: Rgba): Rgba =>
  [0, 1, 2].map(i => top[i] * top[3] + base[i] * (1 - top[3])).concat(1) as Rgba;

const lum = ([r, g, b]: Rgba) => {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

const contrast = (fg: Rgba, bg: Rgba) => {
  const [x, y] = [lum(fg), lum(bg)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const TYPES = ['success', 'error', 'warning', 'info'] as const;

describe('notification snackbar colours outside VS Code', () => {
  it('never uses a VS Code colour without a fallback, so the web and desktop app are not see-through', () => {
    expect(toastCss).not.toMatch(/var\(--vscode-[a-zA-Z0-9-]+\)/);
  });

  it('falls back to the app surface and text colours', () => {
    const toast = block(toastCss, /^\.toast\s*\{/m);
    expect(toast).toMatch(/background:\s*var\(--vscode-editor-background,\s*var\(--surface-1/);
    expect(toast).toMatch(/color:\s*var\(--vscode-foreground,\s*var\(--text-primary/);
  });

  for (const type of TYPES) {
    it(`tints a ${type} snackbar with its own colour on top of a solid surface`, () => {
      const rule = block(toastCss, new RegExp(`^\\.toast\\.toast-${type}\\s*\\{`, 'm'));
      expect(rule).toContain(`var(--${type}-tint`);
      expect(rule).toMatch(/,\s*var\(--vscode-editor-background,\s*var\(--surface-1/);
    });
  }

  for (const [label, set] of [['light', light], ['dark', dark]] as const) {
    for (const type of TYPES) {
      it(`keeps ${type} text readable on its tinted background in the ${label} theme`, () => {
        const surface = parse(set['surface-1']);
        expect(surface[3]).toBe(1);
        const tinted = over(parse(set[`${type}-tint`]), surface);
        expect(tinted).not.toEqual(surface);
        expect(contrast(parse(set['text-primary']), tinted)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
