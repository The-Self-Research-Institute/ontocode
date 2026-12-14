import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHealthDraftReport } from "../hooks/useHealthDraftReport";
import { useHealthReport } from "../hooks/useHealthReport";
import { useHealthVersionRun } from "../hooks/useHealthVersionRun";
import { announceMutationApplied } from "../utils/committedChange";
import { flush, renderHook } from "./hookHarness";
import { page, running } from "./healthReportFixtures";
import type { HealthView } from "../utils/healthReportState";

const api = vi.hoisted(() => ({
  start: vi.fn(),
  latest: vi.fn(),
  read: vi.fn(),
  ids: vi.fn(),
  stop: vi.fn(),
}));

vi.mock("../services/healthReportService", async (original) => ({
  ...(await original<typeof import("../services/healthReportService")>()),
  startHealthReport: api.start,
  latestHealthReport: api.latest,
  readHealthReport: api.read,
  healthReportIds: api.ids,
  stopHealthReport: api.stop,
}));
const desktop = vi.hoisted(() => ({ on: false }));
vi.mock("../utils/desktop", () => ({ isDesktop: () => desktop.on, isRealVSCode: () => false }));
vi.mock("../services/healthReportTopic", () => ({ subscribeHealthProgress: () => () => undefined }));

const SAVED = page({ reportId: "saved-1", scope: "SAVED", revision: "7" });
const EDITS = page({ reportId: "edits-1", scope: "EDITS", revision: "9" });
const RULES = page({ reportId: "rules-1", scope: "SAVED_EDIT_RULES", revision: "7|rules:x" });
const IDLE: HealthView = { kind: "idle" };
const coded = (...entries: Array<[string, string]>) => ({
  ids: entries.map(([id, code]) => ({ id, code, severity: "WARNING" as const })),
  complete: true,
});

const mounted: Array<{ unmount: () => void }> = [];

function mountFlow(version: "SAVED" | "EDITS" | "BOTH") {
  const hook = renderHook(
    ({ v }: { v: "SAVED" | "EDITS" | "BOTH" }) => {
      const saved = useHealthReport("p", true);
      const edits = useHealthDraftReport("p", true, saved.view, "EDITS");
      const run = useHealthVersionRun({ projectId: "p", version: v, editsAvailable: true, saved, compareSaved: saved, edits, picked: ["MISSING_LABEL"], request: null });
      return { saved, edits, run };
    },
    { v: version },
  );
  mounted.push(hook);
  return hook;
}

function mountRulesFlow() {
  const hook = renderHook(
    () => {
      const saved = useHealthReport("p", true);
      const rules = useHealthDraftReport("p", true, IDLE, "SAVED_EDIT_RULES");
      const edits = useHealthDraftReport("p", true, rules.view, "EDITS", "SAVED_EDIT_RULES");
      const run = useHealthVersionRun({ projectId: "p", version: "BOTH", editsAvailable: true, saved, compareSaved: rules, edits, picked: ["MISSING_LABEL"], request: null });
      return { saved, rules, edits, run };
    },
    {},
  );
  mounted.push(hook);
  return hook;
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  api.latest.mockImplementation(async (_p: string, target: string) => {
    if (target === "SAVED") return SAVED;
    throw Object.assign(new Error("none"), { status: 404, data: { code: "REPORT_NOT_FOUND" } });
  });
  api.start.mockImplementation(async (_p: string, _r: boolean, target: string) =>
    (target === "EDITS" ? EDITS : target === "SAVED_EDIT_RULES" ? RULES : SAVED));
  api.read.mockImplementation(async (_p: string, reportId: string) => (reportId === "edits-1" ? EDITS : reportId === "rules-1" ? RULES : SAVED));
  api.ids.mockImplementation(async (_p: string, reportId: string) =>
    reportId === "edits-1" ? coded(["label-b", "MISSING_LABEL"]) : coded(["label-a", "MISSING_LABEL"], ["label-b", "MISSING_LABEL"]));
});

afterEach(() => {
  desktop.on = false;
  mounted.splice(0).forEach((hook) => hook.unmount());
});

const edit = () => announceMutationApplied("p", [{ type: "updateClassLabel", iri: "http://ex.org/a" }], undefined, false);

describe("Compare both versions with the real report machines", () => {
  it("compares after an unsaved edit has marked the saved report out of date", async () => {
    const hook = mountFlow("BOTH");
    await flush();
    expect(hook.result.current.saved.view.kind).toBe("report");

    act(() => announceMutationApplied("p", [{ type: "updateClassLabel", iri: "http://ex.org/a" }], undefined, false));
    await flush();
    expect(hook.result.current.saved.view.kind === "report" && hook.result.current.saved.view.stale).toBe(true);

    act(() => hook.result.current.run.run());
    await flush(30);

    expect(api.start.mock.calls.map((call) => call[2])).toEqual(["SAVED", "EDITS"]);
    const edits = hook.result.current.edits;
    expect(edits.view.kind).toBe("report");
    expect(edits.comparison).not.toBeNull();
    expect([...(edits.comparison?.fixedIds ?? [])]).toEqual(["label-a"]);
  });

  it("compares when the saved report was fresh all along", async () => {
    const hook = mountFlow("BOTH");
    await flush();

    act(() => hook.result.current.run.run());
    await flush(30);

    expect(api.start.mock.calls.map((call) => call[2])).toEqual(["EDITS"]);
    expect(hook.result.current.edits.comparison).not.toBeNull();
  });

  it("on desktop an unsaved edit does not mark the saved report out of date", async () => {
    desktop.on = true;
    const hook = mountFlow("BOTH");
    await flush();

    act(edit);
    await flush();
    const view = hook.result.current.saved.view;
    expect(view.kind === "report" && view.stale).toBe(false);

    act(() => hook.result.current.run.run());
    await flush(30);

    expect(api.start.mock.calls.map((call) => call[2])).toEqual(["EDITS"]);
    expect([...(hook.result.current.edits.comparison?.fixedIds ?? [])]).toEqual(["label-a"]);
  });

  it("pressing the button twice during the saved phase starts the saved check once", async () => {
    api.start.mockImplementation(async (_p: string, _r: boolean, target: string) =>
      (target === "EDITS" ? EDITS : running({ reportId: "saved-2", scope: "SAVED", revision: "7" })));
    const hook = mountFlow("BOTH");
    await flush();
    act(edit);
    await flush();

    act(() => hook.result.current.run.run());
    await flush();
    act(() => hook.result.current.run.run());
    await flush();

    expect(api.start.mock.calls.map((call) => call[2])).toEqual(["SAVED"]);
    expect(hook.result.current.run.checkingSaved).toBe(true);
  });

  it("restarts the saved check when the saved report goes out of date during the saved phase", async () => {
    api.start.mockImplementationOnce(async () => running({ reportId: "saved-2", scope: "SAVED", revision: "7" }));
    const hook = mountFlow("BOTH");
    await flush();
    act(edit);
    await flush();

    act(() => hook.result.current.run.run());
    await flush();
    act(edit);
    await flush(30);

    expect(api.start.mock.calls.map((call) => call[2])).toEqual(["SAVED", "SAVED", "EDITS"]);
    expect(hook.result.current.run.checkingSaved).toBe(false);
  });

  it("stopping during the saved phase never starts the edits check", async () => {
    api.stop.mockResolvedValue(SAVED);
    api.start.mockImplementation(async (_p: string, _r: boolean, target: string) =>
      (target === "EDITS" ? EDITS : running({ reportId: "saved-2", scope: "SAVED", revision: "7" })));
    const hook = mountFlow("BOTH");
    await flush();
    act(edit);
    await flush();

    act(() => hook.result.current.run.run());
    await flush();
    act(() => hook.result.current.run.stop());
    await flush(30);

    expect(api.stop).toHaveBeenCalledWith("p", "saved-2", "SAVED");
    expect(api.start.mock.calls.map((call) => call[2])).toEqual(["SAVED"]);
    expect(hook.result.current.run.checkingSaved).toBe(false);
  });
});

describe("Compare both versions when the shape rules are not saved yet", () => {
  it("checks the saved file with the current rules first, then the edits, and says the rules were shared", async () => {
    const hook = mountRulesFlow();
    await flush();

    act(() => hook.result.current.run.run());
    await flush(30);

    expect(api.start.mock.calls.map((call) => call[2])).toEqual(["SAVED_EDIT_RULES", "EDITS"]);
    const comparison = hook.result.current.edits.comparison;
    expect(comparison).not.toBeNull();
    expect(comparison?.sharedRules).toBe(true);
    expect(api.ids).toHaveBeenCalledWith("p", "rules-1", "SAVED_EDIT_RULES");
    expect(hook.result.current.run.checkingSaved).toBe(false);
  });

  it("never uses the normal saved report as the starting point", async () => {
    const hook = mountRulesFlow();
    await flush();

    act(() => hook.result.current.run.run());
    await flush(30);

    expect(api.start.mock.calls.map((call) => call[2])).not.toContain("SAVED");
    expect(api.ids).not.toHaveBeenCalledWith("p", "saved-1", "SAVED");
  });

  it("restarts the first check when the rules are edited during it", async () => {
    api.start.mockImplementationOnce(async () => running({ reportId: "rules-2", scope: "SAVED_EDIT_RULES", revision: "7|rules:y" }));
    const hook = mountRulesFlow();
    await flush();

    act(() => hook.result.current.run.run());
    await flush();
    act(edit);
    await flush(30);

    expect(api.start.mock.calls.map((call) => call[2])).toEqual(["SAVED_EDIT_RULES", "SAVED_EDIT_RULES", "EDITS"]);
  });
});
