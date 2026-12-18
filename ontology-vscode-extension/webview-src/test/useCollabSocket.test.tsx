import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const mock = vi.hoisted(() => ({ created: [] as any[], handlers: null as any, baseUrl: "http://localhost:8083" }));

vi.mock("../services/apiClient", () => ({ getBaseUrl: () => mock.baseUrl }));
vi.mock("../utils/collabSocketClient", () => ({
  createCollabClient: (url: string, handlers: () => any) => {
    const entry = { url, handlers, activate: vi.fn(), stop: vi.fn(), client: { activate: vi.fn(), publish: vi.fn(), connected: false } };
    entry.client.activate = entry.activate;
    mock.created.push(entry);
    return { client: entry.client, stop: entry.stop };
  },
}));

import { useCollabSocket } from "../hooks/useCollabSocket";

const noopHandlers: any = {
  getToken: () => "t",
  refreshToken: async () => "t",
  onConnected: vi.fn(),
  onClosing: vi.fn(),
  onDown: vi.fn(),
  onGiveUp: vi.fn(),
};

describe("useCollabSocket", () => {
  let root: Root;

  function Probe({ token }: { token: string }) {
    useCollabSocket(true, "user-1", token, noopHandlers);
    return null;
  }

  beforeEach(() => {
    mock.created.length = 0;
    mock.baseUrl = "http://localhost:8083";
    root = createRoot(document.createElement("div"));
  });

  afterEach(() => act(() => root.unmount()));

  const render = (token: string) => act(() => root.render(<Probe token={token} />));

  it("preserves the demo prefix in the websocket URL", () => {
    mock.baseUrl = "https://example.test/try/editor";
    render("guest");
    expect(mock.created[0].url).toBe("https://example.test/try/editor/ws");
  });

  it("keeps one connection across ordinary token refreshes", () => {
    render("t1");
    render("t2");
    expect(mock.created).toHaveLength(1);
    expect(mock.created[0].client.publish).not.toHaveBeenCalled();
  });

  it("hands a refreshed token to the open connection instead of reconnecting", () => {
    render("t1");
    mock.created[0].client.connected = true;
    render("t2");
    expect(mock.created).toHaveLength(1);
    expect(mock.created[0].stop).not.toHaveBeenCalled();
    expect(mock.created[0].client.publish).toHaveBeenCalledWith({
      destination: "/app/session/token",
      headers: { Authorization: "Bearer t2" },
    });
  });

  it("reconnects with a new token after the client gave up", () => {
    render("t1");
    act(() => mock.created[0].handlers().onGiveUp("AUTH_EXPIRED"));
    expect(mock.created).toHaveLength(1);
    render("t2");
    expect(mock.created).toHaveLength(2);
    expect(mock.created[0].stop).toHaveBeenCalled();
    expect(mock.created[1].activate).toHaveBeenCalled();
  });

  it("still reports the give-up to the caller", () => {
    render("t1");
    mock.created[0].handlers().onGiveUp("AUTH_MISSING");
    expect(noopHandlers.onGiveUp).toHaveBeenCalledWith("AUTH_MISSING");
  });
});
