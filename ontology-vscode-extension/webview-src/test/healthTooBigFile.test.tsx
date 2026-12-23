import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HealthCheckRows from "../components/healthReport/HealthCheckRows";
import type { HealthCheckResult } from "../services/healthReportTypes";
import { allTooBigToRead, canRetryCheck, checkStatusText } from "../utils/healthReportLabels";
import { pageToView } from "../utils/healthReportState";
import { healthMessage } from "../components/healthReport/HealthStatusMessage";
import { CHECK_CODES, page } from "./healthReportFixtures";

const check = (code: string, status: string, reason: string | null): HealthCheckResult => ({ code, status, reason });
const tooBig = CHECK_CODES.map((code) => check(code, "UNAVAILABLE", "SAVED_INPUT_LIMIT"));

it("explains incomplete checks and avoids retrying unchanged input", () => {
  for (const [reason, text] of [["STRUCTURE_LIMIT", "Scan limit"], ["SAVED_RDF_PARSE_ERROR", "Could not parse"]]) {
    const row = check("STRUCTURAL_INTEGRITY", "UNAVAILABLE", reason);
    expect(checkStatusText(row)).toContain(text);
    expect(canRetryCheck(row)).toBe(false);
  }
});

it("names the line of a broken character escape and does not offer Retry", () => {
  const row = check("STRUCTURAL_INTEGRITY", "UNAVAILABLE", "SAVED_BROKEN_ESCAPE:12");
  expect(checkStatusText(row)).toBe("Broken character escape (a wrong code after a backslash) on line 12 of the saved file");
  expect(canRetryCheck(row)).toBe(false);
  expect(checkStatusText(check("X", "UNAVAILABLE", "SAVED_BROKEN_ESCAPE:"))).toBe("Not available");
});

describe("a file too big to read", () => {
  it("is named in plain words on every check", () => {
    expect(checkStatusText(tooBig[0])).toBe("Too big to read on this computer");
    expect(checkStatusText(check("X", "UNAVAILABLE", "UNSUPPORTED_SAVED_FORMAT"))).toBe("Saved file format isn't supported by Health");
    expect(checkStatusText(check("X", "UNAVAILABLE", "SAVED_GRAPH_UNAVAILABLE"))).toBe("Couldn't read the saved file");
  });

  it("is never offered a Retry, because it would fail the same way", () => {
    for (const reason of ["SAVED_INPUT_LIMIT", "UNSUPPORTED_SAVED_FORMAT", "TOO_BIG", "SHAPES_LIMIT", "SHAPES_UNSUPPORTED", "SHAPES_INVALID", "SHACL_DATA_LIMIT", "SHACL_DATA_FORMAT"]) {
      expect(canRetryCheck(check("X", "UNAVAILABLE", reason)), reason).toBe(false);
    }
  });

  it("keeps Retry for failures where trying again can help", () => {
    for (const reason of ["TIME_LIMIT", "STOPPED", "CHECK_FAILED", "SAVED_GRAPH_UNAVAILABLE"]) {
      expect(canRetryCheck(check("X", "NOT_RUN", reason)), reason).toBe(true);
    }
    expect(canRetryCheck(check("X", "FAILED", null))).toBe(true);
  });

  it("does not offer Retry to a finished check or one that was not picked", () => {
    expect(canRetryCheck(check("X", "COMPLETE", null))).toBe(false);
    expect(canRetryCheck(check("X", "NOT_RUN", null))).toBe(false);
  });

  it("is recognised only when every picked check hit the limit", () => {
    expect(allTooBigToRead(tooBig)).toBe(true);
    expect(allTooBigToRead([...tooBig, check("Y", "NOT_RUN", null)])).toBe(true);
    expect(allTooBigToRead([...tooBig, check("Y", "COMPLETE", null)])).toBe(false);
    expect(allTooBigToRead([...tooBig, check("Y", "NOT_RUN", "TIME_LIMIT")])).toBe(false);
    expect(allTooBigToRead([])).toBe(false);
  });

  it("says Not checked instead of Partial", () => {
    const view = pageToView(page({ status: "INCOMPLETE", checks: tooBig }), null);
    const message = healthMessage(view, Date.now());
    expect(message?.title).toBe("Not checked: this file is too big for Health on this computer.");
    expect(message?.detail).toContain("Use the web app, or split the ontology");
    expect(message?.title).not.toContain("Partial");
  });

  it("still says Partial when only some checks ran out of time", () => {
    const mixed = [...CHECK_CODES.slice(0, 3).map((code) => check(code, "COMPLETE", null)), check(CHECK_CODES[3], "NOT_RUN", "TIME_LIMIT"), check(CHECK_CODES[4], "NOT_RUN", "TIME_LIMIT")];
    const message = healthMessage(pageToView(page({ status: "INCOMPLETE", checks: mixed }), null), Date.now());
    expect(message?.title).toContain("Time limit reached");
  });
});

describe("the check rows for a file too big to read", () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("shows the reason on each row and no Retry button", () => {
    act(() => root.render(
      <HealthCheckRows checks={tooBig} codes={CHECK_CODES} picked={CHECK_CODES} durations={{}} running={false} onPick={vi.fn()} onRetry={vi.fn()} />,
    ));
    expect(host.textContent?.match(/Too big to read on this computer/g)).toHaveLength(CHECK_CODES.length);
    expect(Array.from(host.querySelectorAll("button")).filter((b) => b.textContent === "Retry")).toHaveLength(0);
  });
});
