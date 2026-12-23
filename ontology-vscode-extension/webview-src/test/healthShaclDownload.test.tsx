import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("../services/apiClient", () => ({ default: { get: (...args: unknown[]) => get(...args) } }));

import HealthShaclDownload, { canDownloadShacl } from "../components/healthReport/HealthShaclDownload";
import type { HealthTarget } from "../services/healthReportTypes";
import type { HealthView } from "../utils/healthReportState";
import { page } from "./healthReportFixtures";

const view = (status = "COMPLETE", stale = false) =>
  ({ kind: "report", stale, report: page({ reportId: "report-1", checks: [{ code: "SHACL_SHAPES", status, reason: null }] as any }) }) as unknown as HealthView;

let host: HTMLDivElement;
let root: Root;
const postMessage = vi.fn();
const previous = window.vscode;
const buttons = () => host.querySelectorAll("button");
const button = (index = 0) => buttons()[index] as HTMLButtonElement;
const show = (target: HealthTarget = "SAVED", shown = view()) =>
  act(async () => root.render(<HealthShaclDownload projectId="p 1" target={target} view={shown} />));
const press = (index = 0) => act(async () => { button(index).click(); });

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  get.mockReset();
  postMessage.mockReset();
  (window as any).vscode = { postMessage };
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  (window as any).vscode = previous;
});

describe("SHACL report download", () => {
  it("is offered only for a finished, current shape check", () => {
    expect(canDownloadShacl(view())).toBe(true);
    expect(canDownloadShacl(view("COMPLETE", true))).toBe(false);
    expect(canDownloadShacl(view("SKIPPED"))).toBe(false);
    expect(canDownloadShacl(view("FAILED"))).toBe(false);
    expect(canDownloadShacl({ kind: "idle" })).toBe(false);
  });

  it("offers the spreadsheet first and the SHACL file second", async () => {
    await show();
    expect(Array.from(buttons()).map((item) => item.textContent)).toEqual(["Save as spreadsheet (.csv)", "Also save as SHACL file (.ttl)"]);
  });

  it("saves a spreadsheet of the report on screen", async () => {
    get.mockResolvedValue({ filename: "health-report-report-1.csv", csv: "\uFEFFSeverity,Item\r\n" });
    await show({ scope: "PR", prId: "pr1" });
    await press(0);
    expect(get).toHaveBeenCalledWith("/api/ontology/p%201/health-report/report-1/shacl?scope=PR&prId=pr1&format=csv");
    expect(postMessage).toHaveBeenCalledWith({ type: "downloadFile", content: "\uFEFFSeverity,Item\r\n", filename: "health-report-report-1.csv", format: "csv" });
  });

  it("saves the report of the version on screen", async () => {
    get.mockResolvedValue({ filename: "shacl-report-report-1.ttl", turtle: "[] a <urn:r> ." });
    await show({ scope: "PR", prId: "pr1" });
    await press(1);
    expect(get).toHaveBeenCalledWith("/api/ontology/p%201/health-report/report-1/shacl?scope=PR&prId=pr1");
    expect(postMessage).toHaveBeenCalledWith({ type: "downloadFile", content: "[] a <urn:r> .", filename: "shacl-report-report-1.ttl", format: "turtle" });
  });

  it.each(["DRAFT", "EDITS", "SAVED_EDIT_RULES"] as const)("binds %s downloads to the displayed report", async (scope) => {
    get.mockResolvedValue({ filename: "shacl-report-report-1.ttl", turtle: "[] a <urn:r> ." });
    await show(scope);
    await press(1);
    expect(get).toHaveBeenCalledWith(`/api/ontology/p%201/health-report/report-1/shacl?scope=${scope}`);
  });

  it("explains a refusal and keeps unexpected errors short", async () => {
    get.mockRejectedValueOnce({ status: 422, data: { message: "There are too many findings for one report." } });
    await show();
    await press();
    expect(host.querySelector("[role=alert]")?.textContent).toBe("There are too many findings for one report.");
    get.mockRejectedValueOnce({ status: 500, data: { message: "stack trace" } });
    await press();
    expect(host.querySelector("[role=alert]")?.textContent).toBe("Couldn't make the report. Try again.");
    expect(postMessage).not.toHaveBeenCalled();
    expect(button(0).disabled).toBe(false);
    expect(button(1).disabled).toBe(false);
  });
});
