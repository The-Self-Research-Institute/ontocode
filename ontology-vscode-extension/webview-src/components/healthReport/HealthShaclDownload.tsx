import React, { useEffect, useRef, useState } from "react";
import { fetchShaclReport } from "../../services/healthReportService";
import type { HealthTarget } from "../../services/healthReportTypes";
import type { HealthView } from "../../utils/healthReportState";

const SHAPE_CHECK = "SHACL_SHAPES";
const FAILED = "Couldn't make the SHACL report. Try again.";

const failureText = (error: unknown): string => {
  const failure = error as { status?: number; data?: { message?: unknown } } | null;
  const message = failure?.data?.message;
  const explained = failure?.status === 409 || failure?.status === 422 || failure?.status === 429;
  return explained && typeof message === "string" ? message : FAILED;
};

export const canDownloadShacl = (view: HealthView): boolean =>
  view.kind === "report" && !view.stale && view.report.checks.some((check) => check.code === SHAPE_CHECK && check.status === "COMPLETE");

interface HealthShaclDownloadProps {
  projectId: string;
  target: HealthTarget;
  view: HealthView;
}

export default function HealthShaclDownload({ projectId, target, view }: HealthShaclDownloadProps) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  if (!canDownloadShacl(view)) {
    return null;
  }

  const download = async () => {
    if (view.kind !== "report") {
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const file = await fetchShaclReport(projectId, view.report.reportId, target);
      if (mounted.current) {
        window.vscode.postMessage({ type: "downloadFile", content: file.turtle, filename: file.filename, format: "turtle" });
      }
    } catch (error) {
      if (mounted.current) {
        setProblem(failureText(error));
      }
    } finally {
      if (mounted.current) {
        setBusy(false);
      }
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => void download()}
        disabled={busy}
        title="The shape rule results in the W3C SHACL report format (Turtle)"
        className="health-report-action self-start rounded-md border px-2.5 py-1.5 text-[13px] min-h-[44px] sm:min-h-0 disabled:cursor-not-allowed disabled:opacity-60"
        style={{ borderColor: "var(--border)", background: "var(--surface-1)", color: "var(--hr-link)" }}
      >
        {busy ? "Making the report…" : "Download SHACL report"}
      </button>
      {problem && <div role="alert" className="text-xs" style={{ color: "var(--hr-err-text)" }}>{problem}</div>}
    </div>
  );
}
