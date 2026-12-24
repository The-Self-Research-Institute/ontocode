import { describe, it, expect } from 'vitest';
import * as d3 from 'd3';
import { createThemeColours, swapThemeColours } from './ExportThemeService';

const hex = (value: string | null) => (value ? d3.color(value)!.formatHex() : value);

type FakeElement = Element & { style: CSSStyleDeclaration };

const fakeElement = (children: FakeElement[] = []): FakeElement => {
  const attrs = new Map<string, string>();
  const styles = new Map<string, string>();
  return {
    getAttribute: (name: string) => attrs.get(name) ?? null,
    setAttribute: (name: string, value: string) => { attrs.set(name, value); },
    querySelectorAll: () => children,
    style: {
      getPropertyValue: (name: string) => styles.get(name) ?? '',
      setProperty: (name: string, value: string) => { styles.set(name, value); }
    }
  } as unknown as FakeElement;
};

describe('ExportThemeService', () => {
  it('shows the screen colour and keeps the other theme colour for export', () => {
    const { tc, pairs } = createThemeColours(true);
    const shown = tc('#cbd5e1', '#000000');
    expect(hex(shown)).toBe('#cbd5e1');
    expect(pairs.get(d3.color(shown)!.formatHex8())).toBe('#000000');
  });

  it('keeps one dark colour apart when it has different light colours', () => {
    const { tc, pairs } = createThemeColours(true);
    const arrow = tc('#cbd5e1', '#000000');
    const line = tc('#cbd5e1', '#374151');
    const domain = tc('#cbd5e1', '#666666');
    expect(new Set([arrow, line, domain]).size).toBe(3);
    expect(pairs.get(arrow)).toBe('#000000');
    expect(pairs.get(line)).toBe('#374151');
    expect(pairs.get(domain)).toBe('#666666');
    expect(tc('#cbd5e1', '#000000')).toBe(arrow);
  });

  it('leaves colours that are the same in both themes untouched', () => {
    const { tc, pairs } = createThemeColours(false);
    expect(tc('#3b82f6', '#3b82f6')).toBe('#3b82f6');
    expect(pairs.size).toBe(0);
  });

  it('works from a light screen to a dark export', () => {
    const { tc, pairs } = createThemeColours(false);
    const shown = tc('#111827', '#ecf0f1');
    expect(hex(shown)).toBe('#ecf0f1');
    expect(pairs.get(shown)).toBe('#111827');
  });

  it('works out colours made from a themed colour for both themes', () => {
    const { tc, tcDerive, pairs } = createThemeColours(true);
    const base = tc('#1e3a8a', '#69c');
    const darker = tcDerive(base, value => d3.color(value)!.darker(0.35).formatHex());
    expect(hex(darker)).toBe(d3.color('#1e3a8a')!.darker(0.35).formatHex());
    expect(pairs.get(darker)).toBe(d3.color('#69c')!.darker(0.35).formatHex());
    expect(tcDerive('#ffffff', value => value)).toBe('#ffffff');
  });

  it('swaps attributes and inline styles in an export copy and leaves the rest', () => {
    const { tc, pairs } = createThemeColours(true);
    const circle = fakeElement();
    circle.setAttribute('fill', tc('#1e3a8a', '#69c'));
    circle.setAttribute('stroke', '#3b82f6');
    const text = fakeElement();
    text.style.setProperty('fill', tc('#e2e8f0', '#1e293b'));
    const stop = fakeElement();
    stop.setAttribute('stop-color', tc('#2a3850', '#ffffff'));
    const shape = fakeElement();
    shape.setAttribute('fill', 'url(#card-grad)');
    const svg = fakeElement([circle, text, stop, shape]);

    swapThemeColours(svg, pairs);

    expect(circle.getAttribute('fill')).toBe('#69c');
    expect(circle.getAttribute('stroke')).toBe('#3b82f6');
    expect(hex(text.style.getPropertyValue('fill'))).toBe('#1e293b');
    expect(stop.getAttribute('stop-color')).toBe('#ffffff');
    expect(shape.getAttribute('fill')).toBe('url(#card-grad)');
  });

  it('swaps the background colour of the drawing', () => {
    const { tc, pairs } = createThemeColours(true);
    const shown = d3.color(tc('#111827', '#ecf0f1'))!.rgb();
    const svg = fakeElement();
    svg.style.setProperty('background-color', `rgba(${shown.r}, ${shown.g}, ${shown.b}, ${Math.round(shown.opacity * 1000) / 1000})`);
    swapThemeColours(svg, pairs);
    expect(svg.style.getPropertyValue('background-color')).toBe('#ecf0f1');
  });

  it('leaves a background that is the same in both themes', () => {
    const { pairs } = createThemeColours(true);
    const svg = fakeElement();
    svg.style.setProperty('background-color', 'rgb(255, 255, 255)');
    swapThemeColours(svg, pairs);
    expect(svg.style.getPropertyValue('background-color')).toBe('rgb(255, 255, 255)');
  });

  it('swaps colours that the browser wrote back as rgba', () => {
    const { tc, pairs } = createThemeColours(true);
    const shown = d3.color(tc('#cbd5e1', '#000000'))!.rgb();
    const path = fakeElement();
    path.setAttribute('stroke', `rgba(${shown.r}, ${shown.g}, ${shown.b}, ${Math.round(shown.opacity * 1000) / 1000})`);
    const svg = fakeElement([path]);
    swapThemeColours(svg, pairs);
    expect(path.getAttribute('stroke')).toBe('#000000');
  });
});
