import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const real = vi.hoisted(() => ({ value: true }));
vi.mock("../utils/desktop", () => ({ isRealVSCode: () => real.value, isDesktop: () => false }));

import { sendNativeNotification } from "../utils/nativeNotification";

describe("VS Code pop-ups", () => {
  const post = vi.fn();
  const original = window.vscode;
  const setVisibility = (state: "visible" | "hidden") =>
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });

  beforeEach(() => {
    post.mockReset();
    real.value = true;
    window.vscode = { postMessage: post };
  });

  afterEach(() => {
    window.vscode = original;
    setVisibility("visible");
  });

  it("sends no VS Code pop-up when the message already shows inside the open editor", () => {
    setVisibility("visible");
    expect(sendNativeNotification({ type: "success", title: "OntoCode Studio", message: "Created class Bird" }, true)).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });

  it("sends a VS Code pop-up when the editor tab is hidden or nothing shows it inside", () => {
    setVisibility("hidden");
    expect(sendNativeNotification({ type: "info", title: "OntoCode Studio", message: "Import finished" }, true)).toBe(true);
    setVisibility("visible");
    expect(sendNativeNotification({ type: "error", title: "Export", message: "Failed" }, false)).toBe(true);
    expect(post).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenLastCalledWith({ type: "showNotification", notification: { type: "error", title: "Export", message: "Failed" } });
  });

  it("never posts outside real VS Code", () => {
    real.value = false;
    setVisibility("hidden");
    expect(sendNativeNotification({ type: "info", title: "t", message: "m" }, false)).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });
});
