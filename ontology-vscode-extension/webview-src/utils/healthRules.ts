export interface RulesText {
  known: boolean;
  text: string | null;
}

export type RulesChange = "SAME" | "DIFFER" | "UNKNOWN";

export interface DiffLine {
  kind: "same" | "add" | "rm";
  text: string;
}

const MAX_DIFF_LINES = 1500;

export const normaliseRules = (text: string | null | undefined): string =>
  (text ?? "").replace(/\r\n?/g, "\n").trim();

export function compareRules(saved: RulesText, edits: RulesText): RulesChange {
  if (!saved.known || !edits.known) {
    return "UNKNOWN";
  }
  return normaliseRules(saved.text) === normaliseRules(edits.text) ? "SAME" : "DIFFER";
}

const linesOf = (text: string | null) => {
  const clean = normaliseRules(text);
  return clean === "" ? [] : clean.split("\n");
};

export function diffLines(saved: string | null, edits: string | null): DiffLine[] {
  const before = linesOf(saved);
  const after = linesOf(edits);
  if (before.length > MAX_DIFF_LINES || after.length > MAX_DIFF_LINES) {
    return [
      ...before.map((text): DiffLine => ({ kind: "rm", text })),
      ...after.map((text): DiffLine => ({ kind: "add", text })),
    ];
  }
  const table: number[][] = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      table[i][j] = before[i] === after[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) {
      out.push({ kind: "same", text: before[i] });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      out.push({ kind: "rm", text: before[i] });
      i += 1;
    } else {
      out.push({ kind: "add", text: after[j] });
      j += 1;
    }
  }
  while (i < before.length) {
    out.push({ kind: "rm", text: before[i] });
    i += 1;
  }
  while (j < after.length) {
    out.push({ kind: "add", text: after[j] });
    j += 1;
  }
  return out;
}
