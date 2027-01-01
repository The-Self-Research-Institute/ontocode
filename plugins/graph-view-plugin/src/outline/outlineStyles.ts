import { nodeAccent } from '../utils/nodePalette';

export interface OutlineColors {
  thing: string;
  dot: string;
  leaf: string;
  second: string;
  line: string;
  ring: string;
  paper: string;
  ink: string;
  soft: string;
  faint: string;
  edge: string;
  selected: string;
  match: string;
  hover: string;
  pinned: string;
  empty: string;
  big: string;
  bigInk: string;
  small: string;
  smallInk: string;
  also: string;
  alsoInk: string;
  blue: string;
  grey: string;
  branch: string;
  here: string;
}

const LIGHT: OutlineColors = {
  thing: '#334155', dot: nodeAccent('class'), leaf: '#8db4f2', second: '#f47230', line: '#c3cede', ring: '#93b4ee',
  paper: '#ffffff', ink: '#111827', soft: '#374151', faint: '#6b7280', edge: '#e5e7eb',
  selected: '#e8f0fe', match: '#fef3c7', hover: '#f3f6fa', pinned: '#f8fafd', empty: '#eef2f7',
  big: '#dbeafe', bigInk: '#1e3a8a', small: '#f1f5f9', smallInk: '#586274', also: '#fff7ed', alsoInk: '#7c4a21',
  blue: '#4a7fd6', grey: '#7f8da3', branch: 'rgba(30, 41, 59, 0.55)', here: '#2563eb'
};

const DARK: OutlineColors = {
  thing: '#cbd5e1', dot: '#60a5fa', leaf: '#3f6fb5', second: '#fb923c', line: '#3b4a63', ring: '#5b8fdc',
  paper: '#111826', ink: '#f2f4f7', soft: '#c7cdd6', faint: '#9aa4b2', edge: '#263246',
  selected: '#1d3a66', match: '#4d4213', hover: '#1a2536', pinned: '#162030', empty: '#1e2a3d',
  big: '#1e3a66', bigInk: '#cfe1ff', small: '#1b2a40', smallInk: '#a9b4c4', also: '#3a2616', alsoInk: '#fdba74',
  blue: '#4a7fd6', grey: '#6b7a92', branch: 'rgba(226, 232, 240, 0.45)', here: '#60a5fa'
};

export const outlineColors = (dark: boolean): OutlineColors => (dark ? DARK : LIGHT);

const variables = (colors: OutlineColors): string => Object.entries(colors).map(([name, value]) => `--oc-${name}: ${value};`).join(' ');

export const FONT = "system-ui, 'Segoe UI', sans-serif";

export const OUTLINE_CSS = `
.oc-outline { ${variables(LIGHT)} position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--oc-paper); color: var(--oc-ink); font: 13px ${FONT}; }
.oc-outline.oc-dark { ${variables(DARK)} color-scheme: dark; }
.oc-outline * { box-sizing: border-box; }
.oc-outline button { font: inherit; color: inherit; }
.oc-bar { position: relative; display: flex; align-items: center; gap: 10px; padding: 6px 12px; border-bottom: 1px solid var(--oc-edge); }
.oc-find { position: relative; flex: 0 1 340px; min-width: 0; display: flex; align-items: center; gap: 4px; }
.oc-find input { flex: 1; min-width: 60px; height: 28px; padding: 0 10px; border: 1px solid var(--oc-edge); border-radius: 7px; background: var(--oc-paper); color: var(--oc-ink); font: 12.5px ${FONT}; }
.oc-find input:focus-visible { outline: 2px solid var(--oc-here); outline-offset: -1px; }
.oc-count { color: var(--oc-faint); font-size: 11.5px; white-space: nowrap; }
.oc-find .oc-count { min-width: 76px; }
.oc-busy { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.oc-said { position: absolute; left: 12px; top: calc(100% + 6px); z-index: 4; max-width: calc(100% - 24px); padding: 6px 12px; border-radius: 8px; background: var(--oc-ink); color: var(--oc-paper); font-size: 12.5px; line-height: 17px; box-shadow: 0 6px 16px rgba(15, 23, 42, 0.25); }
.oc-unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.oc-why { min-height: 27px; padding: 5px 14px; border-bottom: 1px solid var(--oc-edge); background: var(--oc-pinned); color: var(--oc-soft); font-size: 12px; line-height: 16px; }
.oc-small { width: 26px; height: 26px; padding: 0; border: 1px solid var(--oc-edge); border-radius: 6px; background: transparent; cursor: pointer; }
.oc-small:disabled { opacity: 0.4; cursor: default; }
.oc-ask { position: relative; flex: none; margin-left: auto; }
.oc-help { position: absolute; right: 0; top: 32px; z-index: 30; width: min(400px, calc(100vw - 32px)); max-height: min(480px, 66vh); overflow-y: auto; padding: 12px 14px; border: 1px solid var(--oc-edge); border-radius: 10px; background: var(--oc-paper); box-shadow: 0 10px 28px rgba(15, 23, 42, 0.2); }
.oc-help dl { margin: 8px 0 14px; }
.oc-help dl div { padding: 6px 0; border-top: 1px solid var(--oc-edge); }
.oc-help dt { font-weight: 600; }
.oc-help dd { margin: 1px 0 0; color: var(--oc-soft); }
.oc-first { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 8px 12px; border-bottom: 1px solid var(--oc-edge); background: var(--oc-selected); line-height: 1.45; }
.oc-first span { flex: 1 1 340px; }
.oc-first div { display: flex; gap: 8px; }
.oc-first button { height: 26px; padding: 0 10px; border: 1px solid var(--oc-ring); border-radius: 6px; background: var(--oc-paper); cursor: pointer; white-space: nowrap; }
.oc-body { position: relative; flex: 1; display: flex; min-height: 0; }
.oc-scroll { position: relative; flex: 1; min-width: 0; overflow-x: hidden; overflow-y: auto; overflow-anchor: none; outline: none; user-select: none; }
.oc-scroll:focus-visible { box-shadow: inset 0 0 0 2px var(--oc-ring); }
.oc-rows { position: relative; }
.oc-row { position: absolute; left: 0; right: 0; display: flex; align-items: center; gap: 8px; padding-right: 12px; white-space: nowrap; cursor: pointer; }
.oc-row:hover { background: var(--oc-hover); }
.oc-row.oc-match { background: var(--oc-match); }
.oc-row.oc-selected { background: var(--oc-selected); }
.oc-row.oc-gone { opacity: 0.4; pointer-events: none; }
.oc-row svg { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }
.oc-row path { fill: none; stroke: var(--oc-line); }
.oc-fold { position: absolute; top: 0; bottom: 0; width: 22px; padding: 0; border: 0; background: transparent; cursor: pointer; }
.oc-name { flex: 0 1 auto; min-width: 40px; overflow: hidden; text-overflow: ellipsis; color: var(--oc-soft); }
.oc-name.oc-branch { font-weight: 600; color: var(--oc-ink); }
.oc-name.oc-second { font-style: italic; color: var(--oc-faint); }
.oc-name.oc-retired { text-decoration: line-through; }
.oc-address { flex: 0 100 auto; min-width: 0; max-width: 26em; overflow: hidden; text-overflow: ellipsis; direction: rtl; color: var(--oc-faint); font-size: 0.82em; }
.oc-address.oc-shared { min-width: min(9em, 40%); }
.oc-pill { flex: none; padding: 0.1em 0.65em; border: 0; border-radius: 1em; background: var(--oc-small); color: var(--oc-smallInk); font-size: 0.82em; line-height: 1.5; }
.oc-pill.oc-big { background: var(--oc-big); color: var(--oc-bigInk); }
.oc-pill.oc-also { background: var(--oc-also); color: var(--oc-alsoInk); cursor: pointer; }
.oc-pill.oc-also::before { content: ''; display: inline-block; width: 0.5em; height: 0.5em; margin-right: 0.45em; border-radius: 50%; background: var(--oc-second); vertical-align: 0.08em; }
.oc-row input.oc-rename { flex: 0 1 320px; min-width: 60px; height: 22px; padding: 0 6px; border: 1px solid var(--oc-here); border-radius: 5px; background: var(--oc-paper); color: var(--oc-ink); font: inherit; }
.oc-waiting { position: absolute; height: 8px; width: 180px; max-width: 50%; border-radius: 4px; background: var(--oc-empty); }
.oc-pinned { position: sticky; top: 0; height: 0; z-index: 2; }
.oc-pins { position: absolute; left: 0; right: 0; background: var(--oc-pinned); border-bottom: 1px solid var(--oc-edge); box-shadow: 0 4px 10px rgba(15, 23, 42, 0.1); }
.oc-pins .oc-row { position: relative; }
.oc-note { color: var(--oc-faint); font-size: 0.85em; }
.oc-more { display: block; width: 100%; padding: 0; border: 0; background: transparent; color: var(--oc-faint); font-size: 11.5px; text-align: left; cursor: pointer; }
.oc-more:hover { background: var(--oc-hover); }
.oc-parents { position: absolute; left: 24px; right: 12px; max-width: 460px; max-height: 260px; overflow-y: auto; z-index: 3; padding: 4px; border: 1px solid var(--oc-edge); border-radius: 8px; background: var(--oc-paper); box-shadow: 0 10px 28px rgba(15, 23, 42, 0.2); }
.oc-parents button { display: block; width: 100%; padding: 4px 8px; border: 0; border-radius: 5px; background: transparent; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
.oc-parents button:hover { background: var(--oc-hover); }
.oc-side { display: flex; flex: none; border-left: 1px solid var(--oc-edge); }
.oc-side h3 { margin: 0; height: 30px; padding: 9px 10px 0; font-size: 11px; font-weight: 650; color: var(--oc-faint); text-transform: uppercase; letter-spacing: 0.05em; white-space: nowrap; overflow: hidden; }
.oc-strip { position: relative; width: 190px; cursor: pointer; touch-action: none; }
.oc-strip canvas { position: absolute; left: 0; top: 30px; }
.oc-here { position: absolute; left: 0; right: 0; border: solid var(--oc-here); border-width: 2px 0; background: color-mix(in srgb, var(--oc-here) 15%, transparent); pointer-events: none; }
.oc-tops { width: 240px; display: flex; flex-direction: column; min-height: 0; border-left: 1px solid var(--oc-edge); }
.oc-list { flex: 1; overflow-x: hidden; overflow-y: auto; padding: 0 6px 6px; }
.oc-top { position: relative; display: flex; justify-content: space-between; gap: 8px; width: 100%; padding: 3px 6px 5px; border: 0; border-radius: 6px; background: transparent; font-size: 12px; line-height: 16px; text-align: left; cursor: pointer; }
.oc-top:hover { background: var(--oc-hover); }
.oc-top[aria-current='true'] { background: var(--oc-selected); font-weight: 600; }
.oc-top span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-top span:nth-child(2) { color: var(--oc-faint); font-variant-numeric: tabular-nums; }
.oc-top i { position: absolute; left: 6px; bottom: 1px; height: 2px; border-radius: 1px; background: var(--oc-ring); }
.oc-old { display: block; width: 100%; padding: 7px 10px; border: 0; border-top: 1px solid var(--oc-edge); background: transparent; color: var(--oc-faint); font-size: 11.5px; line-height: 15px; text-align: left; cursor: pointer; }
.oc-old:hover { background: var(--oc-hover); }
.oc-old[aria-current='true'] { background: var(--oc-selected); font-weight: 600; }
.oc-foot { display: flex; align-items: center; gap: 16px; min-height: 26px; padding: 0 30px 0 12px; border-top: 1px solid var(--oc-edge); color: var(--oc-faint); font-size: 11.5px; white-space: nowrap; overflow: hidden; }
.oc-start { flex: none; margin: 0 -6px 0 -4px; padding: 1px 8px; border: 1px solid var(--oc-edge); border-radius: 6px; background: transparent; color: var(--oc-ink); font: inherit; cursor: pointer; }
.oc-place { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.oc-foot b { color: var(--oc-ink); font-weight: 600; font-variant-numeric: tabular-nums; }
.oc-foot .oc-hint { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.oc-key { display: inline-flex; align-items: center; gap: 5px; }
.oc-key i { border-radius: 50%; }
.oc-fit { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; background: var(--oc-paper); }
.oc-fit header { display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 5px 12px; border-bottom: 1px solid var(--oc-edge); color: var(--oc-faint); font-size: 12px; }
.oc-fit header b { color: var(--oc-ink); font-size: 13px; white-space: nowrap; }
.oc-fit header span { flex: 1; min-width: 0; }
.oc-back { flex: none; height: 28px; padding: 0 12px; border: 0; border-radius: 7px; background: #1d4ed8; cursor: pointer; }
.oc-outline .oc-back { color: #ffffff; }
.oc-sheet { position: relative; flex: 1; min-height: 0; }
.oc-sheet canvas { position: absolute; left: 0; top: 0; }
.oc-sheet canvas:first-child { cursor: crosshair; }
.oc-sheet canvas:last-of-type { pointer-events: none; }
.oc-tip { position: fixed; z-index: 40; max-width: 420px; padding: 6px 10px; border-radius: 7px; background: #111827; color: #ffffff; font-size: 12px; pointer-events: none; }
.oc-tip small { display: block; margin-top: 2px; color: #cbd5e1; }
.oc-opening { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; color: var(--oc-faint); }
`;
