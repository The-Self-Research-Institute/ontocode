import { useEffect, useState } from "react";
import { subscribeHealthSummariesChanged } from "../services/healthBatchService";
import { healthSummaries, SUMMARY_BATCH, type HealthSummary } from "../services/healthReportService";

export function useLibraryHealthSummaries(projectIds: string[]): Record<string, HealthSummary> {
  const [summaries, setSummaries] = useState<Record<string, HealthSummary>>({});
  const key = [...projectIds].sort().join(",");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => subscribeHealthSummariesChanged(() => setRefresh((count) => count + 1)), []);

  useEffect(() => {
    const ids = key ? key.split(",") : [];
    if (ids.length === 0) {
      setSummaries({});
      return undefined;
    }
    let cancelled = false;
    const batches: string[][] = [];
    for (let i = 0; i < ids.length; i += SUMMARY_BATCH) {
      batches.push(ids.slice(i, i + SUMMARY_BATCH));
    }
    Promise.all(batches.map((batch) => healthSummaries(batch).catch(() => [] as HealthSummary[])))
      .then((results) => {
        if (cancelled) {
          return;
        }
        const next: Record<string, HealthSummary> = {};
        results.flat().forEach((summary) => {
          next[summary.projectId] = summary;
        });
        setSummaries(next);
      });
    return () => {
      cancelled = true;
    };
  }, [key, refresh]);

  return summaries;
}
