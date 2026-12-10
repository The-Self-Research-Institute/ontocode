import { checkStatusText, isNotPicked } from "./healthReportLabels";
import { isRunning, type HealthView } from "./healthReportState";

export type ShapeCardState =
  | { kind: "waiting" }
  | { kind: "checking" }
  | { kind: "empty" }
  | { kind: "problems"; count: number; unmatched: string[] }
  | { kind: "passing"; unmatched: string[] }
  | { kind: "failed"; text: string };

const SHAPES_CHECK = "SHACL_SHAPES";
const SHAPES_RESULT = "SHACL_RESULT";

export function shapeCardState(view: HealthView): ShapeCardState {
  if (view.kind !== "report") {
    return { kind: "waiting" };
  }
  const page = view.report;
  const check = page.checks.find((item) => item.code === SHAPES_CHECK);
  if (!check || isNotPicked(check)) {
    return { kind: "waiting" };
  }
  if (check.status === "PENDING" || check.status === "RUNNING" || (isRunning(page) && check.status === "NOT_READY")) {
    return { kind: "checking" };
  }
  if (check.status === "SKIPPED" && check.reason === "NO_SHAPES") {
    return { kind: "empty" };
  }
  if (check.status === "COMPLETE") {
    const count = page.groups?.find((group) => group.code === SHAPES_RESULT)?.count ?? 0;
    const unmatched = check.unmatchedRules ?? [];
    return count > 0 ? { kind: "problems", count, unmatched } : { kind: "passing", unmatched };
  }
  return { kind: "failed", text: checkStatusText(check) };
}
