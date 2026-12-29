import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { MOST_AROUND } from "../../../plugins/graph-view-plugin/src/services/graphBranches";
import { useBranchLoading, type Reveal } from "../../../plugins/graph-view-plugin/src/services/useBranchLoading";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const THING = "http://www.w3.org/2002/07/owl#Thing";
const iri = (name: string) => `http://x/${name}`;
const kinds = Array.from({ length: MOST_AROUND + 15 }, (_, i) => iri(`kind ${String(i).padStart(2, "0")}`));
const parents: Record<string, string[]> = {
  [iri("organ")]: [], [iri("gland")]: [], [iri("paired part")]: [iri("organ")],
  [iri("kidney")]: [iri("organ"), iri("gland"), iri("paired part")],
  ...Object.fromEntries(kinds.map((id) => [id, [iri("kidney")]])),
};
const row = (id: string) => ({ id, label: id.slice(9), childCount: Object.values(parents).filter((above) => above.includes(id)).length, subClassOf: parents[id] });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("brings in every group and the first kinds of a focused class, and leaves the picture alone when they are all there", async () => {
  const reply = (address: string, init?: RequestInit) => {
    const url = new URL(address, window.location.origin);
    if (url.pathname.endsWith("/start")) { return { total: 50_000, revision: "1", classes: [row(iri("organ"))], branches: [{ parent: THING, shown: 1, total: 2 }] }; }
    if (url.pathname.endsWith("/branch")) {
      const all = Object.keys(parents).filter((id) => parents[id].includes(url.searchParams.get("classIri")!));
      return { revision: "1", total: all.length, classes: all.slice(0, Number(url.searchParams.get("limit"))).map(row) };
    }
    if (url.pathname.endsWith("/nodes")) { return { revision: "1", classes: (JSON.parse(String(init!.body)) as { iris: string[] }).iris.map(row), missing: [] }; }
    return { success: true, data: [], total: 0 };
  };
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", vi.fn(async (address: string, init?: RequestInit) => ({ ok: true, status: 200, headers: new Headers(), json: async () => reply(address, init), text: async () => "[]" })));
  const published: Reveal[] = [];
  let loading!: ReturnType<typeof useBranchLoading>;
  const Page = () => {
    loading = useBranchLoading({ publish: (_, reveal) => published.push(reveal), onSummary: () => undefined, onMessage: () => undefined, onTooLarge: () => undefined });
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await act(async () => { root.render(<Page />); });
  await act(async () => { await loading.open("", "p", null, false, new AbortController().signal); });

  const shown = new Set([iri("organ")]);
  await act(async () => { await loading.around(iri("kidney"), (id) => shown.has(id)); });
  const { visible, expanded } = published.at(-1)!;
  expect([...visible!].sort()).toEqual([iri("kidney"), ...parents[iri("kidney")], ...kinds.slice(0, MOST_AROUND)].sort());
  expect(expanded).toEqual([iri("kidney")]);

  const before = published.length;
  for (const id of visible!) { shown.add(id); }
  await act(async () => { await loading.around(iri("kidney"), (id) => shown.has(id)); });
  expect(published).toHaveLength(before);
  await act(async () => root.unmount());
});
