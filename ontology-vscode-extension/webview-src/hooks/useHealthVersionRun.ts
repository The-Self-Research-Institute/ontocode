import { useCallback, useEffect, useRef, useState } from "react";
import type { HealthVersion } from "../components/healthReport/HealthVersionPicker";
import type { HealthMachine } from "../utils/healthReportMachine";
import { isRunning, type HealthView } from "../utils/healthReportState";

interface Side {
  view: HealthView;
  machine: HealthMachine;
}

interface Args {
  projectId: string;
  version: HealthVersion;
  editsAvailable: boolean;
  saved: Side;
  edits: Side;
  picked: string[];
  request: string[] | null;
}

export interface HealthVersionRun {
  checkingSaved: boolean;
  run: () => void;
  stop: () => void;
}

const freshReport = (view: HealthView) =>
  view.kind === "report" && !view.stale && !isRunning(view.report) ? view.report : null;

function coversPicked(view: HealthView, picked: string[]): boolean {
  const report = freshReport(view);
  if (!report || report.status !== "COMPLETE") {
    return false;
  }
  const finished = new Set(report.checks.filter((check) => check.status === "COMPLETE").map((check) => check.code));
  return picked.every((code) => finished.has(code));
}

export function useHealthVersionRun({ projectId, version, editsAvailable, saved, edits, picked, request }: Args): HealthVersionRun {
  const [checkingSaved, setCheckingSaved] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    if (!editsAvailable) {
      pending.current = false;
      setCheckingSaved(false);
    }
  }, [editsAvailable, projectId]);

  useEffect(() => {
    if (!pending.current) {
      return;
    }
    if (freshReport(saved.view)) {
      pending.current = false;
      setCheckingSaved(false);
      edits.machine.start(true, request ?? undefined);
    } else if (saved.view.kind === "report" && saved.view.stale) {
      saved.machine.start(true, request ?? undefined);
    } else if (saved.view.kind === "error" || saved.view.kind === "expired") {
      pending.current = false;
      setCheckingSaved(false);
    }
  }, [saved.view, saved.machine, edits.machine, request]);

  const run = useCallback(() => {
    if (pending.current) {
      return;
    }
    if (!editsAvailable || version === "SAVED") {
      saved.machine.start(true, request ?? undefined);
    } else if (version === "EDITS" || coversPicked(saved.view, picked)) {
      edits.machine.start(true, request ?? undefined);
    } else {
      pending.current = true;
      setCheckingSaved(true);
      saved.machine.start(true, request ?? undefined);
    }
  }, [editsAvailable, version, saved, edits.machine, picked, request]);

  const stop = useCallback(() => {
    if (pending.current) {
      pending.current = false;
      setCheckingSaved(false);
      saved.machine.stop();
      return;
    }
    (editsAvailable && version !== "SAVED" ? edits.machine : saved.machine).stop();
  }, [editsAvailable, version, saved.machine, edits.machine]);

  return { checkingSaved, run, stop };
}
