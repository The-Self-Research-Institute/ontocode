import { beforeEach, expect, it, vi } from "vitest";

const sent: any[] = [];

beforeEach(() => {
  vi.resetModules();
  sent.length = 0;
  (window as any).vscode = { postMessage: (message: any) => sent.push(message) };
  (window as any).__ONTOCODE_CONFIG__ = { IS_VSCODE: true };
  vi.spyOn(console, "log").mockImplementation(() => {});
});

async function refusedWith(data: unknown): Promise<any> {
  const { default: apiClient } = await import("../services/apiClient");
  const answer = apiClient.post("/api/invitations/accept/t", {}).catch((error) => error);
  await vi.waitFor(() => expect(sent.some((message) => message.requestId)).toBe(true));
  const { requestId } = sent.find((message) => message.requestId);
  window.dispatchEvent(new MessageEvent("message", {
    data: { type: "apiResponse", requestId, error: { status: 400, message: "Request failed with status code 400", data } },
    origin: window.location.origin,
    source: window,
  }));
  return answer;
}

it("shows the server's reason in VS Code", async () => {
  expect(await refusedWith({ error: "This invitation can't be used." }))
    .toMatchObject({ message: "This invitation can't be used.", status: 400 });
});

it("falls back to the status text when the server gave no reason", async () => {
  expect((await refusedWith("<html>")).message).toBe("Request failed with status code 400");
});
