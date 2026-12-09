import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: { get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args) },
}));

import { createHealthMachine, HEALTH_LIMITS } from "../utils/healthReportMachine";
import type { HealthView } from "../utils/healthReportState";
import { apiError, issue, notFound, page, problems, running } from "./healthReportFixtures";

const BASE = "/api/ontology/p1/health-report";
let views: HealthView[];
const last = () => views[views.length - 1];
const flush = async () => {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
};
const advance = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
};
const machineFor = (projectId = "p1") => {
  const machine = createHealthMachine((view) => views.push(view));
  machine.setProject(projectId);
  return machine;
};

beforeEach(() => {
  vi.useFakeTimers();
  views = [];
  get.mockReset();
  post.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("health report lookup on an ordinary open", () => {
  it("shows Not checked yet on 404 and never sends a POST", async () => {
    get.mockRejectedValue(notFound());
    const machine = machineFor();
    machine.lookup();
    await flush();
    expect(get).toHaveBeenCalledWith(`${BASE}/latest`);
    expect(last()).toEqual({ kind: "notChecked" });
    await advance(60000);
    expect(post).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("polls an in-progress report by its id", async () => {
    get.mockResolvedValueOnce(running()).mockResolvedValueOnce(running()).mockResolvedValueOnce(problems(1, 0));
    const machine = machineFor();
    machine.lookup();
    await flush();
    expect(last()).toMatchObject({ kind: "report", report: { status: "RUNNING" } });
    await advance(3000);
    await advance(3000);
    expect(get.mock.calls.map((call) => call[0])).toEqual([`${BASE}/latest`, `${BASE}/r1`, `${BASE}/r1`]);
    expect(last()).toMatchObject({ kind: "report", report: { status: "COMPLETE" }, issues: [{ id: "w0" }] });
    await advance(30000);
    expect(get).toHaveBeenCalledTimes(3);
    expect(post).not.toHaveBeenCalled();
  });

  it("stops polling after the budget and offers Check again", async () => {
    get.mockResolvedValue(running());
    const machine = machineFor();
    machine.lookup();
    await flush();
    for (let i = 0; i <= HEALTH_LIMITS.polls; i++) {
      await advance(3000);
    }
    expect(last().kind).toBe("error");
    const calls = get.mock.calls.length;
    await advance(60000);
    expect(get.mock.calls.length).toBe(calls);
  });

  it("clears findings on lost access", async () => {
    get.mockRejectedValue(apiError(403, {}));
    const machine = machineFor();
    machine.lookup();
    await flush();
    expect(last()).toEqual({ kind: "noAccess" });
  });
});

describe("starting a check", () => {
  it("retries a busy or not-ready server a bounded number of times", async () => {
    post.mockRejectedValue(apiError(429, { code: "HEALTH_REPORT_BUSY", status: "BUSY", retryAfterSeconds: 4 }));
    const machine = machineFor();
    machine.start(false);
    await flush();
    expect(last()).toMatchObject({ kind: "busy" });
    expect((last() as { retryAt: number | null }).retryAt).not.toBeNull();
    for (let i = 0; i < HEALTH_LIMITS.startRetries + 2; i++) {
      await advance(4000);
    }
    expect(post).toHaveBeenCalledTimes(HEALTH_LIMITS.startRetries + 1);
    expect(last()).toEqual({ kind: "busy", retryAt: null });
  });

  it("waits for the import, then joins the check once it is ready", async () => {
    post
      .mockRejectedValueOnce(apiError(409, { code: "IMPORT_NOT_READY", status: "NOT_READY", retryAfterSeconds: 3 }))
      .mockResolvedValueOnce(running());
    get.mockResolvedValueOnce(page());
    const machine = machineFor();
    machine.start(false);
    await flush();
    expect(last()).toMatchObject({ kind: "waiting", reason: "IMPORT" });
    await advance(3000);
    expect(last()).toMatchObject({ kind: "report", report: { status: "RUNNING" } });
    await advance(3000);
    expect(last()).toMatchObject({ kind: "report", report: { status: "COMPLETE" } });
  });

  it("reports an unchanged saved version as already up to date", async () => {
    post.mockResolvedValue(problems(2, 0));
    const machine = machineFor();
    machine.start(false);
    await flush();
    expect(last()).toMatchObject({ upToDate: false });
    machine.start(true);
    await flush();
    expect(last()).toMatchObject({ kind: "report", upToDate: true });
  });

  it("asks the server to rerun a failed report on Check again", async () => {
    post.mockResolvedValueOnce(page({ status: "FAILED" })).mockResolvedValueOnce(page());
    const machine = machineFor();
    machine.start(false);
    await flush();
    expect(last().kind).toBe("error");
    machine.start(true);
    await flush();
    expect(post.mock.calls[0]).toEqual([BASE, undefined]);
    expect(post.mock.calls[1]).toEqual([BASE, { retryFailed: true }]);
    expect(last()).toMatchObject({ kind: "report", report: { status: "COMPLETE" } });
  });

  it("ignores a late answer after switching projects", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    post.mockReturnValue(new Promise((r) => { resolve = r; }));
    const machine = machineFor();
    machine.start(false);
    machine.setProject("p2");
    resolve(problems(3, 0));
    await flush();
    expect(last()).toEqual({ kind: "idle" });
  });
});

describe("paging and filters", () => {
  const loaded = async () => {
    post.mockResolvedValue(problems(60, 5));
    const machine = machineFor();
    machine.start(false);
    await flush();
    return machine;
  };

  it("appends the next page once without duplicates", async () => {
    const machine = await loaded();
    get.mockResolvedValue(page({ issues: [issue("w49"), issue("w50")], nextCursor: null, totalIssues: 65 }));
    machine.showMore();
    machine.showMore();
    await flush();
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(`${BASE}/r1`, { limit: "50", cursor: "c50" });
    const view = last();
    expect(view.kind === "report" && view.issues.length).toBe(51);
    expect(view.kind === "report" && view.nextCursor).toBeNull();
  });

  it("reloads page one from the server when the problem type changes and keeps it while paging", async () => {
    const machine = await loaded();
    get.mockResolvedValue(page({ issues: [issue("i0", { code: "ISOLATED_CLASS", severity: "INFO" })], nextCursor: "k1" }));
    machine.setCode("ISOLATED_CLASS");
    expect(last()).toMatchObject({ kind: "report", code: "ISOLATED_CLASS", issues: [], loadingRows: true });
    await flush();
    expect(get).toHaveBeenCalledWith(`${BASE}/r1`, { limit: "50", code: "ISOLATED_CLASS" });
    expect(last()).toMatchObject({ code: "ISOLATED_CLASS", issues: [{ id: "i0" }], loadingRows: false });
    get.mockResolvedValue(page({ issues: [issue("i1", { code: "ISOLATED_CLASS", severity: "INFO" })], nextCursor: null }));
    machine.showMore();
    await flush();
    expect(get).toHaveBeenLastCalledWith(`${BASE}/r1`, { limit: "50", code: "ISOLATED_CLASS", cursor: "k1" });
    machine.setCode("ISOLATED_CLASS");
    await flush();
    expect(get).toHaveBeenCalledTimes(2);
    get.mockResolvedValue(page({ nextCursor: null }));
    machine.setCode(null);
    await flush();
    expect(get).toHaveBeenLastCalledWith(`${BASE}/r1`, { limit: "50" });
    expect(last()).toMatchObject({ code: null });
  });

  it("drops paging and marks the report expired when it is gone", async () => {
    const machine = await loaded();
    get.mockRejectedValue(notFound());
    machine.showMore();
    await flush();
    expect(last()).toEqual({ kind: "expired" });
  });
});

describe("out-of-date detection", () => {
  it("marks the report out of date on an own saved edit without any request", async () => {
    post.mockResolvedValue(problems(2, 0));
    const machine = machineFor();
    machine.start(false);
    await flush();
    machine.markStale();
    expect(last()).toMatchObject({ kind: "report", stale: true, nextCursor: null });
    expect(get).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("checks ambiguous changes at most once per 15 seconds and marks STALE_REPORT", async () => {
    post.mockResolvedValue(problems(2, 0));
    const machine = machineFor();
    machine.start(false);
    await flush();
    get.mockResolvedValueOnce(problems(2, 0));
    machine.verify();
    machine.verify();
    machine.verify();
    await flush();
    expect(get).toHaveBeenCalledTimes(1);
    get.mockRejectedValueOnce(apiError(409, { code: "STALE_REPORT", status: "STALE" }));
    await advance(HEALTH_LIMITS.verifyGapMs);
    expect(get).toHaveBeenCalledTimes(2);
    expect(last()).toMatchObject({ kind: "report", stale: true });
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("never sends a POST because of edits", async () => {
    get.mockRejectedValue(notFound());
    const machine = machineFor();
    machine.lookup();
    await flush();
    machine.markStale();
    machine.verify();
    await advance(60000);
    expect(post).not.toHaveBeenCalled();
    expect(last()).toEqual({ kind: "notChecked" });
  });
});
