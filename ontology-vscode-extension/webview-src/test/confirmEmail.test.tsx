import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ConfirmEmail } from "../components/ConfirmEmail";
import { useRouter } from "../hooks/useRouter";

function Page({ verify, token }: { verify: (token: string) => Promise<string>; token: string | null }) {
  useRouter({ view: "login", isLoginView: true }, () => {}, !!token);
  return token ? <ConfirmEmail emailVerifyToken={token} verifyEmailAndLogin={verify} resendVerification={vi.fn()}
    handleGoToLogin={vi.fn()} /> : null;
}

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = "";
});

it("keeps the emailed link reloadable until the user confirms, then removes the token", async () => {
  window.history.replaceState({}, "", "/verify-email?token=abc");
  const verify = vi.fn().mockResolvedValue("ann@example.org");
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(<Page verify={verify} token="abc" />));
  expect(verify).not.toHaveBeenCalled();
  expect(window.location.search).toBe("?token=abc");

  await act(async () => host.querySelector("button")!.click());
  expect(window.location.search).toBe("");
  expect(host.textContent).toContain("ann@example.org");
  expect(verify).toHaveBeenCalledExactlyOnceWith("abc");

  act(() => root.render(<Page verify={verify} token={null} />));
  expect(window.history.state).toMatchObject({ view: "login" });
});
