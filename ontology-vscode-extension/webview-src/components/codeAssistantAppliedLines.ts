import type { AppliedRange, ProposedEditGroupResult } from "../services/codeAssistantSession";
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
        ? { ...entry, startLine: range.startLine, lineCount: range.lineCount }
        : { ...entry, startLine: range.startLine };
    }),
  };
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
