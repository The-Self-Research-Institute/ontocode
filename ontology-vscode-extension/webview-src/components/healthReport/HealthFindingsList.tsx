import React from "react";
import type { HealthGroup, HealthIssue, HealthNavigationTarget } from "../../services/healthReportTypes";
import { groupLabel, type HealthComparison } from "../../utils/healthReportCompare";
import { issueName } from "../../utils/healthReportLabels";
import HealthFindingRow from "./HealthFindingRow";
import HealthShapeItemCard from "./HealthShapeItemCard";
import HealthProblemFilter, { type ProblemRow } from "./HealthProblemFilter";
import HealthViewControl from "./HealthViewControl";

interface HealthFindingsListProps {
  issues: HealthIssue[];
  groups: HealthGroup[];
  code: string | null;
  total: number;
  stale: boolean;
  settled: boolean;
  soFar: string;
  draftMode: boolean;
  compared: HealthComparison | null;
  nextCursor: string | null;
  onShowMore: () => void;
  onCode: (code: string | null) => void;
  onOpenTarget?: (target: HealthNavigationTarget) => Promise<boolean>;
  onAddLabel?: (issue: HealthIssue, label: string, language: string) => Promise<void>;
}

const SHAPE_CODE = "SHACL_RESULT";

const itemOf = (issue: HealthIssue): string | null =>
  issue.code === SHAPE_CODE && issue.navigationTarget?.type === "ENTITY" ? issue.navigationTarget.entityIri : null;

type Unit = { issues: HealthIssue[]; start: number };

function toUnits(issues: HealthIssue[]): Unit[] {
  const units: Unit[] = [];
  issues.forEach((issue, index) => {
    const last = units[units.length - 1];
    const item = itemOf(issue);
    if (last && item !== null && itemOf(last.issues[0]) === item) {
      last.issues.push(issue);
    } else {
      units.push({ issues: [issue], start: index });
    }
  });
  return units;
}

const moreStyle: React.CSSProperties = { borderColor: "var(--border)", background: "var(--surface-1)", color: "var(--hr-link)" };

export default function HealthFindingsList(props: HealthFindingsListProps) {
  const [grouped, setGrouped] = React.useState(true);
  const { issues, groups, code, total, stale, settled, soFar, draftMode, compared, nextCursor, onShowMore, onCode, onOpenTarget, onAddLabel } = props;
  const active = code ? groups.find((group) => group.code === code) ?? null : null;
  const pressed = active?.code ?? null;
  const of = active ? active.count : Math.max(total, issues.length);
  const biggest = Math.max(1, ...groups.map((group) => group.count));
  const chips: ProblemRow[] = !stale && groups.length > 1
    ? [{ code: null, name: "All problems", count: settled ? `${total}${soFar}` : `${groups.reduce((sum, group) => sum + group.count, 0)} so far`, share: null },
      ...groups.map((group) => ({ code: group.code as string | null, name: issueName(group.code), count: String(group.count), share: Math.max(3, Math.round((group.count / biggest) * 100)) }))]
    : [];
  const headed = !active && groups.length > 1;
  const canGroup = toUnits(issues).some((unit) => unit.issues.length > 1);

  if (issues.length === 0 && chips.length === 0) {
    return null;
  }

  return (
    <>
      {chips.length > 0 && <HealthProblemFilter rows={chips} pressed={pressed} onCode={onCode} />}
      {canGroup && <HealthViewControl grouped={grouped} onChange={setGrouped} />}
      <ul className="health-findings m-0 p-0 list-none grid gap-2" aria-label="Findings">
        {(grouped ? toUnits(issues) : issues.map((one, at) => ({ issues: [one], start: at }))).map((unit) => {
          const issue = unit.issues[0];
          const index = unit.start;
          const group = headed && (index === 0 || issues[index - 1].code !== issue.code)
            ? groups.find((item) => item.code === issue.code)
            : undefined;
          return (
            <React.Fragment key={issue.id}>
              {group && (
                <li role="presentation" className="col-span-full mt-1 text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  {issueName(group.code)} · {group.count}
                  {typeof group.items === "number" && group.items < group.count ? ` · ${group.items} items` : ""}
                </li>
              )}
              {unit.issues.length > 1 ? (
                <HealthShapeItemCard
                  issues={unit.issues}
                  dimmed={stale}
                  statusOf={(item) => groupLabel(compared, item)}
                  onOpenTarget={onOpenTarget}
                />
              ) : (
                <HealthFindingRow
                  issue={issue}
                  dimmed={stale}
                  draftMode={draftMode}
                  group={groupLabel(compared, issue)}
                  onOpenTarget={onOpenTarget}
                  onAddLabel={onAddLabel}
                />
              )}
            </React.Fragment>
          );
        })}
      </ul>
      {settled && !stale && issues.length > 0 && (
        <div className="flex items-center gap-2 text-[13px]" style={{ color: "var(--text-tertiary)" }}>
          <span>
            Showing {issues.length} of {of}
            {soFar}
          </span>
          {nextCursor && (
            <button
              type="button"
              onClick={onShowMore}
              className="ml-auto rounded-md border px-2.5 py-1.5 min-h-[44px] sm:min-h-[32px]"
              style={moreStyle}
            >
              Show more
            </button>
          )}
        </div>
      )}
    </>
  );
}
