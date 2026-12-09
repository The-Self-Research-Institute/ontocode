import type { HealthBatchProgress } from "../services/healthBatchService";

export const isBatchActive = (progress: HealthBatchProgress | null): boolean =>
  progress !== null && (progress.state === "WAITING" || progress.state === "RUNNING" || progress.state === "STOPPING");

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const batchSettledCount = (progress: HealthBatchProgress): number =>
  progress.items.filter((item) => item.state !== "WAITING" && item.state !== "CHECKING").length;

export function batchProgressText(progress: HealthBatchProgress): string {
  const total = progress.items.length;
  const count = (test: (item: HealthBatchProgress["items"][number]) => boolean) => progress.items.filter(test).length;
  if (progress.state === "WAITING") {
    return progress.batchesAhead > 0
      ? `Waiting for ${plural(progress.batchesAhead, "other check", "other checks")} to finish`
      : "Starting…";
  }
  if (progress.state === "RUNNING" || progress.state === "STOPPING") {
    const settled = batchSettledCount(progress);
    const position = `Checking ${Math.min(settled + 1, total)} of ${total}`;
    return progress.state === "STOPPING" ? `${position} · stopping after this file` : position;
  }
  const parts: Array<[number, string]> = [
    [count((item) => item.state === "DONE"), "checked"],
    [count((item) => item.reason === "UP_TO_DATE"), "already up to date"],
    [count((item) => item.reason === "NO_ACCESS"), "you can't open"],
    [count((item) => item.reason === "NOT_READY"), "not ready yet"],
    [count((item) => item.reason === "STOPPED"), "not started"],
    [count((item) => item.state === "FAILED"), "couldn't be checked"],
  ];
  const summary = parts
    .filter(([n]) => n > 0)
    .map(([n, label]) => `${plural(n, "file", "files")} ${label}`)
    .join(" · ");
  return `${progress.state === "STOPPED" ? "Stopped" : "Finished"}: ${summary || "nothing to check"}`;
}
