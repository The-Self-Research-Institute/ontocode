import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
const del = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: {
    get: (...args: unknown[]) => get(...args),
    post: (...args: unknown[]) => post(...args),
    delete: (...args: unknown[]) => del(...args),
  },
}));

import LibraryHealthCheckAll from "../components/healthReport/LibraryHealthCheckAll";
import { useLibraryHealthSummaries } from "../hooks/useLibraryHealthSummaries";
import { notifyHealthSummariesChanged, type HealthBatchProgress } from "../services/healthBatchService";
import { batchProgressText } from "../utils/healthBatchText";

const ROUTE = "/api/ontology/health-report/batch";
let root: Root;
let host: HTMLDivElement;
const flush = () => act(async () => {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
});

function batch(state: HealthBatchProgress["state"], items: Array<[string, string, string?]>, batchesAhead = 0): HealthBatchProgress {
  return {
    batchId: "b1",
    state,
    batchesAhead,
    items: items.map(([projectId, itemState, reason]) => ({ projectId, state: itemState as never, reason: reason ?? null })),
  };
}

const button = (label: string) => [...host.querySelectorAll("button")].find((item) => item.textContent?.includes(label)) as HTMLButtonElement | undefined;

async function render(fileIds: string[]) {
  await act(async () => root.render(<LibraryHealthCheckAll projectId="p" userId="u1" fileIds={fileIds} />));
  await flush();
}

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  get.mockReset();
  post.mockReset();
  del.mockReset();
  get.mockResolvedValue("");
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("batch progress wording", () => {
  it("says where the run stands", () => {
    expect(batchProgressText(batch("WAITING", [["a", "WAITING"]], 2))).toBe("Waiting for 2 other checks to finish");
    expect(batchProgressText(batch("WAITING", [["a", "WAITING"]]))).toBe("Starting…");
    expect(batchProgressText(batch("RUNNING", [["a", "DONE"], ["b", "SKIPPED", "UP_TO_DATE"], ["c", "CHECKING"], ["d", "WAITING"]])))
      .toBe("Checking 3 of 4");
    expect(batchProgressText(batch("STOPPING", [["a", "CHECKING"], ["b", "WAITING"]]))).toBe("Checking 1 of 2 · stopping after this file");
  });

  it("sums up a finished or stopped run", () => {
    expect(batchProgressText(batch("FINISHED", [["a", "DONE"], ["b", "DONE"], ["c", "SKIPPED", "UP_TO_DATE"],
      ["d", "SKIPPED", "NO_ACCESS"], ["e", "FAILED", "BUSY"]])))
      .toBe("Finished: 2 files checked · 1 file already up to date · 1 file you can't open · 1 file couldn't be checked");
    expect(batchProgressText(batch("STOPPED", [["a", "DONE"], ["b", "SKIPPED", "STOPPED"]])))
      .toBe("Stopped: 1 file checked · 1 file not started");
    expect(batchProgressText(batch("FINISHED", []))).toBe("Finished: nothing to check");
  });
});

describe("check all files on the project page", () => {
  it("shows nothing when the project has no files", async () => {
    await render([]);
    expect(host.textContent).toBe("");
  });

  it("starts with at most 50 files, follows progress and refreshes the badges", async () => {
    vi.useFakeTimers();
    const files = Array.from({ length: 52 }, (_, i) => `f${i}`);
    post.mockResolvedValue(batch("RUNNING", [["p--f0", "CHECKING"], ["p--f1", "WAITING"]]));
    const refreshed = vi.fn();
    const { subscribeHealthSummariesChanged } = await import("../services/healthBatchService");
    const unsubscribe = subscribeHealthSummariesChanged(refreshed);
    await render(files);
    expect(button("Check all files")!.title).toContain("first 50 files");

    await act(async () => button("Check all files")!.click());
    await flush();
    const sent = post.mock.calls[0][1].projectIds as string[];
    expect(post.mock.calls[0][0]).toBe(ROUTE);
    expect(sent).toHaveLength(50);
    expect(sent[0]).toBe("p--f0");
    expect(host.textContent).toContain("Checking 1 of 2");
    expect(button("Checking 1 of 2")!.disabled).toBe(true);

    get.mockResolvedValue(batch("RUNNING", [["p--f0", "DONE"], ["p--f1", "CHECKING"]]));
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    await flush();
    expect(host.textContent).toContain("Checking 2 of 2");
    expect((host.querySelector("[style*='width']") as HTMLElement).style.width).toBe("50%");
    expect(refreshed).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("stops after the current file and hides Stop while stopping", async () => {
    get.mockResolvedValue(batch("RUNNING", [["p--a", "CHECKING"], ["p--b", "WAITING"]]));
    del.mockResolvedValue(batch("STOPPING", [["p--a", "CHECKING"], ["p--b", "WAITING"]]));
    await render(["a", "b"]);
    await act(async () => button("Stop")!.click());
    await flush();
    expect(del).toHaveBeenCalledWith(ROUTE);
    expect(host.textContent).toContain("stopping after this file");
    expect(button("Stop")).toBeUndefined();
  });

  it("says when a run for another project is going and shows why a start failed", async () => {
    get.mockResolvedValue(batch("RUNNING", [["other--x", "CHECKING"]]));
    await render(["a"]);
    expect(host.textContent).toContain("A check is running for files in another project.");
    expect(button("Check all files")!.disabled).toBe(true);

    act(() => root.unmount());
    root = createRoot(host);
    get.mockResolvedValue("");
    post.mockRejectedValue({ status: 409, data: { code: "HEALTH_BATCH_RUNNING", message: "x" } });
    await render(["a"]);
    await act(async () => button("Check all files")!.click());
    await flush();
    expect(host.querySelector("[role='alert']")?.textContent).toBe("A check of all files is already running.");
  });
});

function SummariesProbe({ ids }: { ids: string[] }) {
  const summaries = useLibraryHealthSummaries(ids);
  return <span>{Object.keys(summaries).join(",")}</span>;
}

describe("library badges", () => {
  it("fetch the summaries again when a batch reports a finished file", async () => {
    get.mockResolvedValue({ summaries: [{ projectId: "p--a", warnings: 1, info: 0 }] });
    await act(async () => root.render(<SummariesProbe ids={["p--a"]} />));
    await flush();
    expect(get).toHaveBeenCalledTimes(1);
    await act(async () => notifyHealthSummariesChanged());
    await flush();
    expect(get).toHaveBeenCalledTimes(2);
    expect(host.textContent).toBe("p--a");
  });
});
