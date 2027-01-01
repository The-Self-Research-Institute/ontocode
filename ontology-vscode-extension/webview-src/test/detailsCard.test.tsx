import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SelectionDetailsCard } from "../../../plugins/graph-view-plugin/src/components/SelectionDetailsCard";
import { clearEntityDetailsCache } from "../../../plugins/graph-view-plugin/src/hooks/useEntityDetails";
import { BranchContext } from "../../../plugins/graph-view-plugin/src/services/useBranchLoading";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const go = (code: string) => `http://purl.obolibrary.org/obo/${code}`;
const obo = "http://www.geneontology.org/formats/oboInOwl#";
const details: Record<string, unknown> = {
  [go("GO_0006915")]: {
    annotations: { [`${obo}hasNarrowSynonym`]: ["apoptosis"], [`${obo}hasExactSynonym`]: ["apoptotic cell death"], [go("IAO_0000115")]: ["A programmed cell death process."] },
    subClassOfAxioms: [
      { id: go("GO_0012501"), type: "SubClassOf", definition: "'programmed cell death'" },
      { id: "_:b0", type: "SubClassOf", fillerIri: go("GO_0097194"), definition: "'has part' some 'execution phase of apoptosis'", propertyIri: go("BFO_0000051"), isRestriction: "true", restrictionType: "some" },
    ],
  },
  [go("GO_0006917")]: {
    annotations: { "http://www.w3.org/2002/07/owl#deprecated": ["true"], [go("IAO_0100001")]: [go("GO_0006915")] },
    subClassOfAxioms: [],
  },
};

describe("what the details card says about a class", () => {
  let container: HTMLDivElement;
  let root: Root;
  let kinds = 0;
  let listHoldsAll = true;
  let refreshed = 0;
  const opened = vi.fn();
  const show = async (code: string, label: string) => {
    const node = { id: go(code), label, type: "class" } as any;
    await act(async () => {
      root.render(
        <BranchContext.Provider value={{ state: () => ({ total: kinds }), listHoldsAll, refreshed } as any}>
          <SelectionDetailsCard node={node} nodes={[node]} edges={[]} projectId="p" onSelectNode={() => undefined} onOpenClass={opened} />
        </BranchContext.Provider>,
      );
    });
  };
  const button = (text: string) => [...container.querySelectorAll("button")].find((one) => one.textContent === text);

  beforeEach(() => {
    kinds = 0;
    listHoldsAll = true;
    refreshed = 0;
    opened.mockClear();
    clearEntityDetailsCache();
    vi.stubGlobal("fetch", vi.fn(async (address: string, init?: RequestInit) => {
      const url = new URL(address, window.location.origin);
      const reply = () => {
        if (url.pathname.includes("/classes/details/")) { return { success: true, data: details[url.searchParams.get("classIri")!] }; }
        if (url.pathname.endsWith("/branch")) { return { total: kinds, classes: Array.from({ length: Math.min(kinds, Number(url.searchParams.get("limit"))) }, (_, i) => ({ id: go(`K${i}`), label: `kind ${i}` })) }; }
        const { iris } = JSON.parse(String(init!.body)) as { iris: string[] };
        return { classes: iris.map((id) => ({ id, label: id === go("GO_0006915") ? "apoptotic process" : id })) };
      };
      return { ok: true, status: 200, headers: new Headers(), json: async () => reply(), text: async () => "" };
    }));
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("names groups, relations and other names in words, not as addresses", async () => {
    await show("GO_0006915", "apoptotic process");

    expect(button("programmed cell death")).toBeTruthy();
    expect(button("execution phase of apoptosis")).toBeTruthy();
    expect(container.textContent).toContain("has part");
    expect(container.textContent).toContain("apoptosis");
    expect(container.textContent).not.toContain("GO_0012501");
    await act(async () => { button("programmed cell death")!.click(); });
    expect(opened).toHaveBeenCalledWith({ iri: go("GO_0012501"), label: "programmed cell death" });
  });

  it("says that a class is retired and leads to the one to use instead", async () => {
    await show("GO_0006917", "GO_0006917");

    expect(container.textContent).toContain("Retired (deprecated)");
    expect(container.textContent).toContain("Use instead");
    await act(async () => { button("apoptotic process")!.click(); });
    expect(opened).toHaveBeenCalledWith({ iri: go("GO_0006915"), label: "apoptotic process" });
  });

  it("lists the kinds that are not in the picture yet and counts the rest", async () => {
    kinds = 1240;
    await show("GO_0006915", "apoptotic process");

    expect(button("kind 0")).toBeTruthy();
    expect(button("kind 29")).toBeTruthy();
    expect(container.textContent).toContain("and 1,210 more. The List shows them all.");
  });

  it("asks again for the subclasses after somebody else changed the ontology", async () => {
    kinds = 3;
    await show("GO_0006915", "apoptotic process");
    expect(button("kind 2")).toBeTruthy();
    kinds = 2;
    refreshed = 1;
    await show("GO_0006915", "apoptotic process");

    expect(button("kind 1")).toBeTruthy();
    expect(button("kind 2")).toBeUndefined();
  });

  it("does not send anybody to a list that lacks them", async () => {
    kinds = 1240;
    listHoldsAll = false;
    await show("GO_0006915", "apoptotic process");

    expect(container.textContent).toContain("and 1,210 more.");
    expect(container.textContent).not.toContain("The List");
  });
});
