import type { AppliedRange, ProposedDiffEntry, ProposedEditGroupResult } from "../services/codeAssistantSession";
import { toCodeViewFormat, type CodeViewFormat } from "./codeViewHighlight";

interface PageWindow {
  startLine: number;
  lineCount: number;
}

function sameFormat(a: string, b: string): boolean {
  const normalize = (value: string) => toCodeViewFormat(value) ?? value.trim().toLowerCase();
  return normalize(a) === normalize(b);
}

export function withAppliedLines(group: ProposedEditGroupResult, ranges: AppliedRange[]): ProposedEditGroupResult {
  const unused = [...ranges];
  return {
    ...group,
    diff: group.diff.map((entry) => {
      const index = unused.findIndex((range) => sameFormat(range.format, entry.targetPath));
      if (index < 0) return entry;
      const [range] = unused.splice(index, 1);
      return entry.after
        ? { ...entry, startLine: range.startLine, lineCount: range.lineCount, applied: true }
        : { ...entry, startLine: range.startLine, applied: true };
    }),
  };
}

function textLines(text: string): string[] {
  if (!text) return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export function displayEntries(entries: ProposedDiffEntry[]): ProposedDiffEntry[] {
  const out = [...entries];
  const order = entries.map((entry, index) => ({ entry, index }))
    .sort((x, y) => (x.entry.startLine ?? 0) - (y.entry.startLine ?? 0));
  let shift = 0;
  for (const { entry, index } of order) {
    const before = textLines(entry.before);
    const after = textLines(entry.after);
    let lead = 0;
    while (lead < before.length && lead < after.length && before[lead] === after[lead]) lead++;
    let trail = 0;
    while (trail < before.length - lead && trail < after.length - lead
      && before[before.length - 1 - trail] === after[after.length - 1 - trail]) trail++;
    const removed = before.slice(lead, before.length - trail);
    const added = after.slice(lead, after.length - trail);
    const shown: ProposedDiffEntry = { ...entry, before: removed.join("\n"), after: added.join("\n") };
    if (typeof entry.startLine === "number") {
      const start = entry.startLine + lead;
      if (entry.applied) {
        shown.startLine = start;
        shown.lineCount = added.length || removed.length;
      } else {
        shown.startLine = start + shift;
        shown.lineCount = removed.length;
        shown.jumpLine = start;
        shift += added.length - removed.length;
      }
    }
    out[index] = shown;
  }
  return out;
}

export function appliedFormat(ranges: AppliedRange[], current: CodeViewFormat): CodeViewFormat {
  if (ranges.length === 0 || ranges.some((range) => sameFormat(range.format, current))) return current;
  return toCodeViewFormat(ranges[0].format) ?? current;
}

export function pageHoldingRange(ranges: AppliedRange[], format: CodeViewFormat, page: PageWindow | null): number | null {
  const target = ranges.find((range) => sameFormat(range.format, format));
  if (!page || !target) return null;
  const inside = target.startLine >= page.startLine && target.startLine < page.startLine + page.lineCount;
  return inside ? null : target.startLine;
}
