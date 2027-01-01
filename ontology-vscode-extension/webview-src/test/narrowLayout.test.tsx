import { readFileSync } from 'node:fs';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DLQueryPanel } from '../components/DLQueryPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const originalMatchMedia = window.matchMedia;

const openAt = (width: number) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: width <= Number(/max-width: (\d+)px/.exec(query)?.[1] ?? 0),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  act(() => {
    root.render(
      <DLQueryPanel
        projectId="p"
        classes={[{ id: 'http://example.org/#Person', label: 'Person' }]}
        objectProperties={[]}
        dataProperties={[]}
        individuals={[]}
        apiClient={{ post: vi.fn(), get: vi.fn() }}
      />,
    );
  });
};

const option = (label: string) => Array.from(host.querySelectorAll('label'))
  .filter(one => one.textContent === label)
  .map(one => one.querySelector('input') as HTMLInputElement);

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.matchMedia = originalMatchMedia;
});

describe('DL Query at different widths', () => {
  it('keeps the result choices in the side panel on a wide screen', () => {
    openAt(1280);
    expect(option('Superclasses')).toHaveLength(1);
    expect(option('Superclasses')[0].closest('aside')).not.toBeNull();
    expect(host.querySelectorAll('[role="separator"]')).toHaveLength(2);
  });

  it('moves the result choices next to the query on a narrow screen', () => {
    openAt(420);
    expect(option('Superclasses')).toHaveLength(1);
    expect(option('Superclasses')[0].closest('main')).not.toBeNull();
    expect(host.querySelectorAll('[role="separator"]')).toHaveLength(0);
  });

  it('still switches a result choice on a narrow screen', () => {
    openAt(420);
    expect(option('Superclasses')[0].checked).toBe(false);
    act(() => option('Superclasses')[0].click());
    expect(option('Superclasses')[0].checked).toBe(true);
  });
});

describe('top menu', () => {
  it('is never a scroll box, which would hide its open lists', () => {
    const css = readFileSync('index.css', 'utf8');
    const rules = [...css.matchAll(/\.ontocode-top-menu\s*\{([^}]*)\}/g)].map(match => match[1]);
    expect(rules.filter(rule => rule.includes('overflow'))).toEqual([]);
  });
});
