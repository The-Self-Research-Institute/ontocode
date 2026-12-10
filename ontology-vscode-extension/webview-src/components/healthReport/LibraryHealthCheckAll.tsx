import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useHealthBatch } from "../../hooks/useHealthBatch";
import { useHealthCheckChoice } from "../../hooks/useHealthCheckChoice";
import { HEALTH_BATCH_MAX, healthBatchChecks } from "../../services/healthBatchService";
import { batchProgressText, batchSettledCount } from "../../utils/healthBatchText";
import { libraryChecksLine } from "../../utils/healthLibraryChecksText";
import HealthChecksDialog from "./HealthChecksDialog";

const BUTTON = "flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors whitespace-nowrap flex-shrink-0 disabled:cursor-not-allowed disabled:opacity-70";

const NO_CHECKS: never[] = [];
const PENDING = (code: string) => ({ code, status: "PENDING" as const, reason: null });
const NO_RETRY = () => undefined;

export default function LibraryHealthCheckAll({ projectId, userId, fileIds }: { projectId: string; userId: string; fileIds: string[] }) {
  const { progress, active, error, start, stop } = useHealthBatch();
  const [available, setAvailable] = useState<string[]>([]);
  const [choosing, setChoosing] = useState(false);
  const closeChoosing = useCallback(() => setChoosing(false), []);
  const checks = useMemo(() => available.map(PENDING), [available]);
  const choice = useHealthCheckChoice(userId, checks);
  useEffect(() => {
    let live = true;
    healthBatchChecks().then((codes) => live && setAvailable(codes)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const ids = fileIds.slice(0, HEALTH_BATCH_MAX).map((fileId) => `${projectId}--${fileId}`);
  const mine = progress !== null && progress.items.some((item) => ids.includes(item.projectId));

  if (fileIds.length === 0) {
    return null;
  }
  const total = progress?.items.length ?? 0;
  const settled = progress ? batchSettledCount(progress) : 0;
  const running = active && mine && progress?.state !== "WAITING";
  const label = !active || !mine ? "Check all files" : running ? `Checking ${Math.min(settled + 1, total)} of ${total}` : "Waiting…";
  const line = libraryChecksLine(choice.codes, choice.picked, fileIds.length, HEALTH_BATCH_MAX);
  const title = fileIds.length > HEALTH_BATCH_MAX
    ? `Runs the Health check on the first ${HEALTH_BATCH_MAX} files, one after another.`
    : "Runs the Health check on every file, one after another.";

  return (
    <>
      <button type="button" className={BUTTON} disabled={active || choice.picked.length === 0}
        onClick={() => start(ids, choice.request)} title={choice.picked.length === 0 ? "Pick at least one check." : title}>
        {active && mine ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Activity size={16} aria-hidden="true" />}
        {label}
      </button>
      <div className="health-report w-full order-last flex flex-col gap-1 text-[13px] text-gray-500">
        {(mine || active || error) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1" role="group" aria-label="Health check for all files">
            {running && (
              <div className="w-32 h-1.5 rounded-full bg-gray-200 overflow-hidden" aria-hidden="true">
                <div className="h-full rounded-full bg-purple-500 transition-all" style={{ width: `${total ? (settled / total) * 100 : 0}%` }} />
              </div>
            )}
            {mine && progress && (
              <span role="status" className="flex items-center gap-1.5">
                {!active && <CheckCircle2 size={14} className="text-green-600" aria-hidden="true" />}
                {batchProgressText(progress)}
              </span>
            )}
            {active && !mine && <span role="status">A check is running for files in another project.</span>}
            {active && mine && progress?.state !== "STOPPING" && (
              <button type="button" className="font-medium text-purple-600 hover:underline" onClick={() => stop()}>
                Stop
              </button>
            )}
            {error && (
              <span role="alert" className="flex items-center gap-1.5 text-red-600">
                <AlertCircle size={14} aria-hidden="true" />
                {error}
              </span>
            )}
          </div>
        )}
        {!active && (
          <p className="m-0">
            <span className={line.kind === "none" ? "text-amber-600" : undefined}>{line.text}</span>{" "}
            <button type="button" className="font-semibold text-purple-600 hover:underline" onClick={() => setChoosing(true)}>
              Choose checks ›
            </button>
          </p>
        )}
      </div>
      {choosing && (
        <HealthChecksDialog
          rows={{ checks: NO_CHECKS, codes: choice.codes, picked: choice.picked, durations: choice.durations, running: active, onPick: choice.pick, onRetry: NO_RETRY }}
          selected={`${choice.picked.length} of ${choice.codes.length} selected`}
          onClose={closeChoosing}
        />
      )}
    </>
  );
}
