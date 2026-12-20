import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import tailwindcss from '@tailwindcss/postcss';

const root = process.cwd();
const cssPath = path.join(root, 'index.css');
const pluginSourceDirective = "@source '../../plugins/*/src/**/*.{ts,tsx}';";
const pluginOnlyClass = String.raw`.max-w-\[200px\]`;

async function build(css: string) {
  const result = await postcss([tailwindcss()]).process(css, { from: cssPath });
  return result.css;
}

describe('tailwind content globs', () => {
  it('list the plugin source folders', () => {
    const source = fs.readFileSync(cssPath, 'utf8');
    expect(source).toContain(pluginSourceDirective);
  });

  it('generate a class that only a plugin panel uses', async () => {
    const source = fs.readFileSync(cssPath, 'utf8');
    const appOnly = await build(source.replace(pluginSourceDirective, ''));
    const configured = await build(source);
    expect(appOnly).not.toContain(pluginOnlyClass);
    expect(configured).toContain(pluginOnlyClass);
  }, 120000);
});
