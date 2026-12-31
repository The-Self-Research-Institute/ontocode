import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { get, post, session } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  session: { user: null as any },
}));
vi.mock("../services/apiClient", () => ({ default: { get, post } }));
vi.mock("../custom-hook/useAuth", () => ({ useAuth: () => session }));

import InviteAcceptPage from "../components/InviteAcceptPage";
import InviteMemberModal from "../components/InviteMemberModal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const button = (label: string) =>
  [...container.querySelectorAll("button")].find((candidate) => candidate.textContent?.includes(label))!;

describe("accepting an invitation", () => {
  it("keeps the reason on screen until the person continues", async () => {
    session.user = { email: "invitee@example.com" };
    get.mockResolvedValue({ inviteeEmail: "invitee@example.com", workspaceId: "w1", workspaceName: "Team", role: "OWNER" });
    post.mockRejectedValue({ data: { error: "Ask for a new invitation." } });
    const onError = vi.fn();
    await act(async () => root.render(<InviteAcceptPage token="t" onError={onError} />));

    await act(async () => button("Accept").click());

    expect(container.textContent).toContain("Invitation not accepted");
    expect(container.textContent).toContain("Ask for a new invitation.");
    expect(onError).not.toHaveBeenCalled();

    await act(async () => button("Continue").click());
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("sends someone who isn't signed in to the login", async () => {
    session.user = null;
    get.mockRejectedValue(new Error("Invitation not found"));
    await act(async () => root.render(<InviteAcceptPage token="t" />));
    expect(button("Go to Login")).toBeTruthy();
  });
});

describe("inviting someone again", () => {
  async function invite(email: string) {
    const onInvite = vi.fn().mockResolvedValue(undefined);
    await act(async () => root.render(
      <InviteMemberModal isOpen onClose={() => {}} workspaceId="w1" workspaceName="Team" onInvite={onInvite}
        existingMembers={[{ email: "waiting@example.com", status: "PENDING" }, { email: "joined@example.com", status: "ACTIVE" }]} />));
    const input = container.querySelector<HTMLInputElement>('input[type="email"], input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, email);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    return onInvite;
  }

  it("says what to do about a waiting invitation", async () => {
    expect(await invite("Waiting@example.com")).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Cancel it in the member list, then invite them again.");
  });

  it("still names a joined member and lets a new address through", async () => {
    expect(await invite("joined@example.com")).not.toHaveBeenCalled();
    expect(container.textContent).toContain("This user is already a member of the workspace");
    expect(await invite("new@example.com")).toHaveBeenCalledExactlyOnceWith("new@example.com", "MEMBER");
  });
});
