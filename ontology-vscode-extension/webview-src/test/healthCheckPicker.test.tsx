import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: {
    get: (...args: unknown[]) => get(...args),
    post: (...args: unknown[]) => post(...args),
    delete: vi.fn(),
  },
}));

import HealthCheckRows from "../components/healthReport/HealthCheckRows";
import LibraryHealthCheckAll from "../components/healthReport/LibraryHealthCheckAll";
import { attachHealthSocket, detachHealthSocket, resetHealthTopicState, subscribeHealthProgress } from "../services/healthReportTopic";
import { HEALTH_CHECK_ORDER, loadCheckChoice, pickedOf, saveCheckChoice } from "../utils/healthCheckChoice";
import { createHealthMachine } from "../utils/healthReportMachine";
import type { HealthView } from "../utils/healthReportState";
import { page, running } from "./healthReportFixtures";

const BASE = "/api/ontology/p1/health-report";
let root: Root;
let host: HTMLDivElement;
const flush = () => act(async () => {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
});
const button = (label: string) => [...host.querySelectorAll("button")].find((item) => item.textContent?.trim() === label) as HTMLButtonElement;
const boxes = () => [...host.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  get.mockReset();
  post.mockReset();
  localStorage.clear();
  resetHealthTopicState();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("check picker", () => {
  it("ticks checks, picks quick ones by last time, and offers Retry only for checks that did not finish", () => {
    const onPick = vi.fn();
    const onRetry = vi.fn();
    const checks = [
      { code: "SUBCLASS_CYCLE", status: "COMPLETE", reason: null, durationMs: 400 },
      { code: "ISOLATED_CLASS", status: "NOT_RUN", reason: "TIME_LIMIT", durationMs: 90_000 },
      { code: "MISSING_LABEL", status: "NOT_RUN", reason: null },
    ];
    act(() => root.render(
      <HealthCheckRows checks={checks} codes={checks.map((c) => c.code)} picked={["SUBCLASS_CYCLE", "ISOLATED_CLASS"]}
        durations={{ SUBCLASS_CYCLE: 400, ISOLATED_CLASS: 90_000 }} running={false} onPick={onPick} onRetry={onRetry} />,
    ));
    expect(boxes().filter((box) => box.checked)).toHaveLength(2);
    expect(host.textContent).toContain("under 1 s");
    expect(host.textContent).toContain("Time limit reached");
    expect(host.textContent).toContain("Not picked");
    act(() => boxes()[2].click());
    expect(onPick).toHaveBeenLastCalledWith(["SUBCLASS_CYCLE", "ISOLATED_CLASS", "MISSING_LABEL"]);
    act(() => button("Quick only").click());
    expect(onPick).toHaveBeenLastCalledWith(["SUBCLASS_CYCLE"]);
    const retries = [...host.querySelectorAll("button")].filter((item) => item.textContent === "Retry");
    expect(retries).toHaveLength(1);
    act(() => retries[0].click());
    expect(onRetry).toHaveBeenCalledWith("ISOLATED_CLASS");
  });

  it("locks the boxes while a run is going", () => {
    act(() => root.render(
      <HealthCheckRows checks={[]} codes={HEALTH_CHECK_ORDER} picked={[]} durations={{}} running
        onPick={vi.fn()} onRetry={vi.fn()} />,
    ));
    expect(boxes().every((box) => box.disabled)).toBe(true);
    expect(host.textContent).toContain("Pick at least one check.");
  });

  it("remembers the last choice per user and means every check before the first choice", () => {
    expect(loadCheckChoice("u1")).toBeNull();
    expect(pickedOf(null, HEALTH_CHECK_ORDER)).toEqual(HEALTH_CHECK_ORDER);
    saveCheckChoice("u1", ["MISSING_LABEL"]);
    expect(loadCheckChoice("u1")).toEqual(["MISSING_LABEL"]);
    expect(loadCheckChoice("u2")).toBeNull();
  });

  it("Check all files sends only the picked checks", async () => {
    saveCheckChoice("u1", ["MISSING_LABEL", "SUBCLASS_CYCLE"]);
    get.mockResolvedValue("");
    post.mockResolvedValue({ batchId: "b1", state: "WAITING", batchesAhead: 0, items: [] });
    act(() => root.render(<LibraryHealthCheckAll projectId="proj" userId="u1" fileIds={["f1"]} />));
    await flush();
    act(() => button("Check all files").click());
    await flush();
    expect(post).toHaveBeenCalledWith("/api/ontology/health-report/batch",
      { projectIds: ["proj--f1"], checks: ["SUBCLASS_CYCLE", "MISSING_LABEL"] });
  });
});

describe("running a report with picked checks", () => {
  it("coalesces bursts of progress without overlapping report reads", async () => {
    vi.useFakeTimers();
    const machine = createHealthMachine(() => undefined);
    machine.setProject("p1");
    post.mockResolvedValueOnce(running());
    let finish!: (result: ReturnType<typeof running>) => void;
    get.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })).mockResolvedValueOnce(page());
    machine.start(false);
    await flush();
    machine.refresh("r1");
    await vi.advanceTimersByTimeAsync(0);
    machine.refresh("r1");
    await vi.advanceTimersByTimeAsync(25);
    expect(get).toHaveBeenCalledTimes(1);
    finish(running());
    await flush();
    for (let i = 0; i < 18; i++) {
      machine.refresh("r1");
      await vi.advanceTimersByTimeAsync(20);
    }
    expect(get).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(115);
    expect(get).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(get).toHaveBeenCalledTimes(2);
    machine.dispose();
  });

  it("sends the picked checks, stops on request, and reads at once when the socket says a check finished", async () => {
    vi.useFakeTimers();
    const views: HealthView[] = [];
    const machine = createHealthMachine((view) => views.push(view));
    machine.setProject("p1");
    post.mockResolvedValueOnce(running()).mockResolvedValueOnce(running());
    get.mockResolvedValue(running());
    machine.start(true, ["MISSING_LABEL"]);
    await flush();
    expect(post).toHaveBeenCalledWith(BASE, { retryFailed: true, checks: ["MISSING_LABEL"] });

    machine.refresh("r1");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(get).toHaveBeenCalledTimes(1);
    machine.refresh("other");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(get).toHaveBeenCalledTimes(1);

    machine.stop();
    await flush();
    expect(post).toHaveBeenLastCalledWith(`${BASE}/r1/stop`);
    get.mockResolvedValue(page());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(views.at(-1)).toMatchObject({ kind: "report", report: { status: "COMPLETE" } });
    machine.dispose();
  });

  it("delivers health progress for the subscribed project only and closes the socket subscription", () => {
    const unsubscribe = vi.fn();
    const handlers = new Map<string, (payload: any) => void>();
    attachHealthSocket((projectId, onMessage) => {
      handlers.set(projectId, onMessage);
      return unsubscribe;
    });
    const heard = vi.fn();
    const off = subscribeHealthProgress("p1", heard);
    handlers.get("p1")?.({ reportId: "r1", check: "MISSING_LABEL", status: "COMPLETE" });
    handlers.get("p1")?.({ nothing: true });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith({ reportId: "r1", check: "MISSING_LABEL", status: "COMPLETE" });
    off();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    detachHealthSocket();
  });
});
