import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Activity } from "lucide-react";
import { useHealthAutoCheck } from "../../hooks/useHealthAutoCheck";
import { useHealthRefreshAfterSave } from "../../hooks/useHealthRefreshAfterSave";
import { useHealthCheckChoice } from "../../hooks/useHealthCheckChoice";
import { useHealthDraftReport } from "../../hooks/useHealthDraftReport";
import { useHealthReport } from "../../hooks/useHealthReport";
import { useHealthVersionRun } from "../../hooks/useHealthVersionRun";
import { useHealthWorkingCopy } from "../../hooks/useHealthWorkingCopy";
import { useHealthPanelWidth } from "../../hooks/useHealthPanelWidth";
import { usePrHealthReport } from "../../hooks/usePrHealthReport";
import type { HealthCheckResult, HealthIssue, HealthNavigationTarget, HealthScope } from "../../services/healthReportTypes";
import { classifyHealthError, fixHealthIssue } from "../../services/healthReportService";
import type { EntitySearchAncestor, FlatHit } from "../../services/searchApi";
import { isDesktop } from "../../utils/desktop";
import { isDraftScopeActive } from "../../utils/draftScope";
import { announceMutationApplied } from "../../utils/committedChange";
import { resolveHealthEntity } from "../../utils/healthReportNavigation";
import { buttonLabel, buttonTone, isRunning, type HealthTone, type HealthView } from "../../utils/healthReportState";
import { shapeCardState } from "../../utils/healthShapeCard";
import { subscribeOpenPrHealth } from "../../utils/prHealthBridge";
import HealthReportPanel from "./HealthReportPanel";
import HealthShapeEditor from "./HealthShapeEditor";
import HealthRulesNotice from "./HealthRulesNotice";
import HealthShaclDownload from "./HealthShaclDownload";
import { useHealthRules } from "../../hooks/useHealthRules";
import HealthVersionPicker, { VERSION_ACTION, type HealthVersion } from "./HealthVersionPicker";

interface HealthReportProps {
  demoRequest?: number;
  projectId: string;
  ready: boolean;
  draftMode: boolean;
  canEdit: boolean;
  userId: string;
  onOpenEntity: (hit: FlatHit, ancestors: EntitySearchAncestor[]) => void | Promise<void>;
  onOpenImports: () => void;
  onShapesSaved?: () => void;
}

const TONE_COLORS: Record<HealthTone, string> = {
  neutral: "var(--text-disabled)",
  busy: "var(--accent)",
  ok: "var(--success)",
  warning: "var(--warning)",
  info: "var(--info)",
  error: "var(--error)",
};

const NO_CHECKS: HealthCheckResult[] = [];
const IDLE_VIEW: HealthView = { kind: "idle" };

const checksOf = (view: HealthView): HealthCheckResult[] =>
  view.kind === "report" ? view.report.checks : view.kind === "error" ? view.checks : NO_CHECKS;

const tickMs = (view: HealthView, open: boolean): number | null => {
  if ((view.kind === "waiting" || view.kind === "busy") && view.retryAt !== null) {
    return 1000;
  }
  return open ? 30000 : null;
};

export default function HealthReport(props: HealthReportProps) {
  const { projectId, ready, draftMode, canEdit, userId, onOpenEntity, onOpenImports, onShapesSaved } = props;
  const { view, machine } = useHealthReport(projectId, ready);
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<HealthScope>("SAVED");
  const [prTarget, setPrTarget] = useState<{ prId: string; version: string } | null>(null);
  const prId = prTarget?.prId ?? null;
  const unsaved = useHealthWorkingCopy(projectId, open);
  const editsOn = isDesktop() && !draftMode && !prId && unsaved.unsavedEdits;
  const draft = useHealthDraftReport(projectId, open && draftMode && scope === "DRAFT" && !prId, view);
  const rules = useHealthRules(projectId, open, editsOn ? "FILE" : draftMode && !prId ? "DRAFT" : null);
  const rulesApart = editsOn && rules.change !== "SAME";
  const savedRules = useHealthDraftReport(projectId, open && rulesApart, IDLE_VIEW, "SAVED_EDIT_RULES");
  const compareSaved = rulesApart ? savedRules : { view, machine };
  const edits = useHealthDraftReport(projectId, open && editsOn, compareSaved.view, "EDITS", rulesApart ? "SAVED_EDIT_RULES" : "SAVED");
  const pr = usePrHealthReport(projectId, prId, open && !!prId, prTarget?.version);
  const [picked, setPicked] = useState<HealthVersion>("SAVED");
  const version: HealthVersion = editsOn ? picked : "SAVED";
  const activeScope: HealthScope = prId ? "PR" : draftMode ? scope : version !== "SAVED" ? "EDITS" : "SAVED";
  const shown = activeScope === "PR" ? pr.view : activeScope === "DRAFT" ? draft.view : activeScope === "EDITS" ? edits.view : view;
  const active = activeScope === "PR" ? pr.machine : activeScope === "DRAFT" ? draft.machine : activeScope === "EDITS" ? edits.machine : machine;
  const canWrite = activeScope !== "PR" && (activeScope === "DRAFT" ? draftMode : canEdit && !draftMode);
  const choice = useHealthCheckChoice(userId, checksOf(shown));
  const versionRun = useHealthVersionRun({ projectId, version, editsAvailable: editsOn, saved: { view, machine }, compareSaved, edits, picked: choice.picked, request: choice.request });
  useHealthAutoCheck({
    open,
    key: `${projectId}:${activeScope}`,
    ready,
    enabled: activeScope !== "PR" && activeScope !== "EDITS" && choice.picked.length > 0,
    view: shown,
    start: () => active.start(false, choice.request),
  });
  useHealthRefreshAfterSave({ enabled: open && isDesktop() && !draftMode && !prId, projectId, view, start: () => machine.start(false, choice.request) });
  const [now, setNow] = useState(() => Date.now());
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [panelTop, setPanelTop] = useState(0);
  const panelSize = useHealthPanelWidth(open);

  useLayoutEffect(() => {
    if (!open) {
      return undefined;
    }
    const button = buttonRef.current;
    const bar = button?.closest(".border-b") ?? button?.parentElement;
    const measure = () => {
      setPanelTop(Math.max(0, Math.round(bar?.getBoundingClientRect().bottom ?? 0)));
    };
    measure();
    const observer = bar && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (bar) observer?.observe(bar);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [open]);
  const label = buttonLabel(view);
  const disabled = view.kind === "noAccess";
  const interval = tickMs(shown, open);

  useEffect(() => {
    if (interval === null) {
      return undefined;
    }
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(id);
  }, [interval]);

  useEffect(() => {
    setOpen(false);
    setScope("SAVED");
    setPrTarget(null);
  }, [projectId]);

  useEffect(() => {
    if (props.demoRequest !== undefined) setOpen(props.demoRequest > 0);
  }, [props.demoRequest]);

  useEffect(() => subscribeOpenPrHealth((request) => {
    if (request.projectId !== projectId) {
      return;
    }
    if (request.open) {
      setPrTarget({ prId: request.prId, version: request.version });
      setOpen(true);
    } else {
      setPrTarget((current) => (current?.prId === request.prId ? { prId: request.prId, version: request.version } : current));
    }
  }), [projectId]);

  const close = useCallback(() => {
    setOpen(false);
    setPrTarget(null);
    buttonRef.current?.focus();
  }, []);

  const openTarget = useCallback(
    async (target: HealthNavigationTarget): Promise<boolean> => {
      if (target.type === "ONTOLOGY_IMPORTS") {
        onOpenImports();
        return true;
      }
      if (target.type === "NONE") {
        return false;
      }
      const found = await resolveHealthEntity(projectId, target, { userId, draft: isDraftScopeActive() });
      if (!found) {
        return false;
      }
      await onOpenEntity(found.hit, found.ancestors);
      return true;
    },
    [projectId, userId, onOpenEntity, onOpenImports],
  );

  const reportId = shown.kind === "report" ? shown.report.reportId : null;
  const addLabel = useCallback(
    async (issue: HealthIssue, value: string, language: string) => {
      const target = issue.navigationTarget;
      if (target.type !== "ENTITY" || !reportId) {
        return;
      }
      try {
        const result = await fixHealthIssue(projectId, reportId, issue.id, value, language || undefined, activeScope);
        announceMutationApplied(projectId, [{ type: "addAnnotation", iri: target.entityIri }], result?.changeSetId, activeScope === "DRAFT");
      } catch (error) {
        const kind = classifyHealthError(error).kind;
        if (kind === "STALE") {
          active.markStale();
          throw new Error("This report is out of date. Check again, then add the label.");
        }
        if (kind === "SAVED_GRAPH_NOT_READY") {
          throw new Error("Loading the ontology. Try again in a moment.");
        }
        if (kind === "DRAFT_NOT_READY") {
          throw new Error("Your draft is not ready yet. Try again in a moment.");
        }
        throw error;
      }
    },
    [projectId, reportId, active, activeScope],
  );

  const fixedIssues = useMemo(() => {
    const fixed = draft.comparison?.fixedIds;
    if (!fixed || view.kind !== "report") {
      return [];
    }
    return view.issues.filter((issue) => fixed.has(issue.id));
  }, [draft.comparison, view]);
  const scanning = versionRun.checkingSaved || shown.kind === "starting" || (shown.kind === "report" && !shown.stale && isRunning(shown.report));
  const editsFixed = useMemo(() => {
    const fixed = edits.comparison?.fixedIds;
    return fixed && compareSaved.view.kind === "report" ? compareSaved.view.issues.filter((issue) => fixed.has(issue.id)) : [];
  }, [edits.comparison, compareSaved.view]);

  return (
    <span className="health-report">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setPrTarget(null);
          setOpen((value) => !value || !!prId);
        }}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="health-report-panel"
        className="flex items-center gap-1 text-xs px-2 py-1 rounded-sm border transition-colors disabled:cursor-not-allowed disabled:opacity-60"
        style={{ borderColor: "var(--color-border)" }}
        title={disabled ? "You no longer have access to this project's report." : "Ontology health report for the saved version"}
      >
        <Activity size={12} aria-hidden="true" />
        <span>{label}</span>
        <span aria-hidden="true" className="inline-block w-2 h-2 rounded-full" style={{ background: TONE_COLORS[buttonTone(view)] }} />
      </button>
      <span className="sr-only" aria-live="polite">{view.kind === "idle" ? "" : label}</span>
      {open && (
        <HealthReportPanel
          view={versionRun.checkingSaved ? compareSaved.view : shown}
          now={now}
          draftMode={draftMode}
          scope={versionRun.checkingSaved ? (rulesApart ? "SAVED_EDIT_RULES" : "SAVED") : activeScope}
          onScope={setScope}
          comparison={activeScope === "PR" ? pr.comparison : activeScope === "EDITS" ? edits.comparison : draft.comparison}
          fixedIssues={activeScope === "PR" ? [] : activeScope === "EDITS" ? editsFixed : fixedIssues}
          onClose={close}
          onCheck={activeScope === "EDITS" || (editsOn && version === "SAVED") ? versionRun.run : () => active.start(true, choice.request)}
          onRetry={(code) => active.start(true, [code])}
          onStop={activeScope === "EDITS" ? versionRun.stop : () => active.stop()}
          checkLabel={editsOn ? VERSION_ACTION[version] : undefined}
          versionPicker={editsOn || draftMode ? <><HealthRulesNotice rules={rules} webDraft={!editsOn} />{editsOn && <HealthVersionPicker rulesChanged={rules.change === "DIFFER"} version={version} disabled={scanning} onChange={setPicked} note={versionRun.checkingSaved ? "Step 1 of 2: checking the saved file. Your edits are checked next." : undefined} />}</> : undefined}
          choice={choice}
          onShowMore={() => active.showMore()}
          onCode={(code) => active.setCode(code)}
          onOpenTarget={activeScope === "PR" ? undefined : openTarget}
          top={panelTop}
          resize={panelSize}
          onAddLabel={canWrite && activeScope !== "EDITS" ? addLabel : undefined}
          shapes={<>
            {activeScope !== "PR" && (
              <HealthShapeEditor key={`${projectId}:${activeScope === "DRAFT" ? "DRAFT" : "SAVED"}`} projectId={projectId} draft={activeScope === "DRAFT"}
                editable={canWrite} state={shapeCardState(shown)} onSaved={onShapesSaved} onCheck={() => active.start(true, choice.request)} />
            )}
            <HealthShaclDownload key={`${projectId}:${activeScope}:${prId ?? ""}`} projectId={projectId}
              target={prId ? { scope: "PR", prId } : activeScope === "PR" ? "SAVED" : activeScope} view={shown} />
          </>}
        />
      )}
    </span>
  );
}
