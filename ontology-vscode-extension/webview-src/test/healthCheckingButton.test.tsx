import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import HealthReportHeader from "../components/healthReport/HealthReportHeader";
import type { HealthView } from "../utils/healthReportState";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function show(view: HealthView) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      <HealthReportHeader
        view={view}
        draftMode={false}
        scope="SAVED"
        checkedAgo={null}
        headingRef={React.createRef<HTMLHeadingElement>()}
        onScope={vi.fn()}
        onCheck={vi.fn()}
        onStop={vi.fn()}
        canCheck
        onClose={vi.fn()}
      />,
    );
  });
  return Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Check"));
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe("health check button while a check starts", () => {
  it("shows a disabled Checking… button instead of nothing", () => {
    const button = show({ kind: "starting" });
    expect(button?.textContent).toBe("Checking…");
    expect(button?.disabled).toBe(true);
  });

  it("shows a disabled Checking… button while waiting to retry", () => {
    const button = show({ kind: "busy", retryAt: 1000 } as HealthView);
    expect(button?.textContent).toBe("Checking…");
    expect(button?.disabled).toBe(true);
  });

  it("still offers Check now before anything has run", () => {
    const button = show({ kind: "notChecked" } as HealthView);
    expect(button?.textContent).toBe("Check now");
    expect(button?.disabled).toBe(false);
  });
});
