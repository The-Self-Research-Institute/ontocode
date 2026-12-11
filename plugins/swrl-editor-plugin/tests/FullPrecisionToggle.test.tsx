import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  FullPrecisionToggle,
  fullPrecisionOn,
  setFullPrecision,
  withFullPrecision,
} from '../src/FullPrecisionToggle';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  setFullPrecision(false);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  setFullPrecision(false);
});

describe('full precision switch', () => {
  it('leaves run addresses alone while it is off', () => {
    expect(withFullPrecision('/api/swrl/p1/execute/selected')).toBe('/api/swrl/p1/execute/selected');
    expect(withFullPrecision('/api/ontology/p1/rules/execute?draft=true')).toBe('/api/ontology/p1/rules/execute?draft=true');
  });

  it('adds the flag to run addresses once it is on', () => {
    setFullPrecision(true);

    expect(withFullPrecision('/api/swrl/p1/execute/selected')).toBe('/api/swrl/p1/execute/selected?fullPrecision=true');
    expect(withFullPrecision('/api/ontology/p1/rules/execute?draft=true&userId=u1'))
      .toBe('/api/ontology/p1/rules/execute?draft=true&userId=u1&fullPrecision=true');
  });

  it('starts unchecked, and ticking it turns the flag on and keeps it for later runs', () => {
    act(() => root.render(<FullPrecisionToggle />));
    const box = container.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(box.checked).toBe(false);

    act(() => box.click());

    expect(box.checked).toBe(true);
    expect(fullPrecisionOn()).toBe(true);
    expect(window.localStorage.getItem('ontocode.swrl.fullPrecision')).toBe('true');
  });

  it('says what it does when you hover', () => {
    act(() => root.render(<FullPrecisionToggle />));

    const label = container.querySelector('label') as HTMLLabelElement;

    expect(label.title).toContain('100 digits');
    expect(label.title).toContain('next run');
  });
});
