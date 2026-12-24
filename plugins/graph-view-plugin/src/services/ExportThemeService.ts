import * as d3 from 'd3';

export type ThemeColours = {
  pairs: Map<string, string>;
  tc: (darkValue: string, lightValue: string) => string;
  tcDerive: (value: string, derive: (color: string) => string) => string;
};

export function createThemeColours(dark: boolean): ThemeColours {
  const pairs = new Map<string, string>();
  const tags = new Map<string, string>();

  const tc = (darkValue: string, lightValue: string): string => {
    const current = dark ? darkValue : lightValue;
    const other = dark ? lightValue : darkValue;
    if (current === other) return current;
    const pairKey = `${current}|${other}`;
    const known = tags.get(pairKey);
    if (known) return known;
    const parsed = d3.color(current);
    if (!parsed) return current;
    const rgb = parsed.rgb();
    const baseAlpha = Math.round((rgb.opacity ?? 1) * 255);
    for (let step = 1; step <= 24 && baseAlpha - step > 0; step++) {
      const tagged = d3.rgb(rgb.r, rgb.g, rgb.b, (baseAlpha - step) / 255).formatHex8();
      if (!pairs.has(tagged)) {
        pairs.set(tagged, other);
        tags.set(pairKey, tagged);
        return tagged;
      }
    }
    return current;
  };

  const tcDerive = (value: string, derive: (color: string) => string): string => {
    const parsed = d3.color(value);
    const other = parsed ? pairs.get(parsed.formatHex8()) : undefined;
    if (!other || !parsed) return derive(value);
    const derivedCurrent = derive(parsed.formatHex());
    const derivedOther = derive(other);
    return dark ? tc(derivedCurrent, derivedOther) : tc(derivedOther, derivedCurrent);
  };

  return { pairs, tc, tcDerive };
}

const THEMED_PROPS = ['fill', 'stroke', 'stop-color', 'flood-color', 'color'];

export function swapThemeColours(root: Element, pairs: Map<string, string>): void {
  const swap = (value: string) => {
    const parsed = d3.color(value);
    return parsed ? (pairs.get(parsed.formatHex8()) ?? value) : value;
  };
  [root, ...Array.from(root.querySelectorAll('*'))].forEach(el => {
    THEMED_PROPS.forEach(prop => {
      const attr = el.getAttribute(prop);
      if (attr) el.setAttribute(prop, swap(attr));
      const style = (el as SVGElement).style;
      const inline = style?.getPropertyValue(prop);
      if (inline) style.setProperty(prop, swap(inline));
    });
    const style = (el as SVGElement).style;
    const background = style?.getPropertyValue('background-color');
    if (background) style.setProperty('background-color', swap(background));
  });
}
