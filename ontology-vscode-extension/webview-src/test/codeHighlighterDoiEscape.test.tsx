import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CodeHighlighter } from "../components/CodeHighlighter";
import { notificationService } from "../services/notificationService";
import { escapeHtml } from "../utils/escapeHtml";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("escapeHtml", () => {
  it("escapes markup and quotes", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});

type Format = React.ComponentProps<typeof CodeHighlighter>["format"];

const BIBO_DOI = "http://purl.org/ontology/bibo/doi";
const DC_IDENTIFIER = "http://purl.org/dc/terms/identifier";

const DOI_LINES: Array<[string, Format, (doi: string) => string]> = [
  ["Turtle bibo:doi", "turtle", (doi) => `ex:a bibo:doi "${doi}" .`],
  ["Turtle dc:identifier", "turtle", (doi) => `ex:a dc:identifier "doi:${doi}" .`],
  ["RDF/XML bibo:doi", "rdfxml", (doi) => `<bibo:doi>${doi}</bibo:doi>`],
  ["RDF/XML dc:identifier", "rdfxml", (doi) => `<dc:identifier>doi:${doi}</dc:identifier>`],
  ["RDF/XML attribute", "rdfxml", (doi) => `<rdf:Description bibo:doi="${doi}"/>`],
  ["OWL/XML literal", "owlxml", (doi) => `<Literal>doi:${doi}</Literal>`],
  ["N-Triples bibo:doi", "ntriples", (doi) => `ex:a bibo:doi "${doi}" .`],
  ["N-Triples dc:identifier", "ntriples", (doi) => `ex:a dc:identifier "doi:${doi}" .`],
  ["N-Triples full bibo:doi", "ntriples", (doi) => `<http://x/a> <${BIBO_DOI}> "${doi}" .`],
  ["N-Triples full identifier", "ntriples", (doi) => `<http://x/a> <${DC_IDENTIFIER}> "doi:${doi}" .`],
  ["Functional bibo:doi", "functional", (doi) => `AnnotationAssertion(<${BIBO_DOI}> <http://x/a> "${doi}")`],
  ["Functional identifier", "functional", (doi) => `AnnotationAssertion(<${DC_IDENTIFIER}> <http://x/a> "doi:${doi}")`],
  ["Manchester bibo:doi", "manchester", (doi) => `bibo:doi "${doi}"`],
  ["Manchester dc:identifier", "manchester", (doi) => `dc:identifier "doi:${doi}"`],
];

function show(format: Format, content: string): HTMLAnchorElement | null {
  act(() => root.render(<CodeHighlighter content={content} format={format} readOnly />));
  return container.querySelector<HTMLAnchorElement>(".line-content a");
}

async function rightClick(link: HTMLAnchorElement) {
  await act(async () => {
    link.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  });
}

function scriptAttributes(): string[] {
  return [...container.querySelectorAll("*")].flatMap((element) =>
    element.getAttributeNames().filter((name) => name.startsWith("on")),
  );
}

describe("DOI links in Code View", () => {
  const writeText = vi.fn();

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    delete document.body.dataset.ran;
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "clipboard");
  });

  it.each(DOI_LINES)("%s: a crafted DOI can't run a script", async (_name, format, line) => {
    const link = show(format, line("10.1/x');document.body.dataset.ran='yes';('"));

    await rightClick(link!);

    expect(document.body.dataset.ran).toBeUndefined();
    expect(scriptAttributes()).toEqual([]);
  });

  it.each(DOI_LINES)("%s: an ordinary DOI still opens and can be copied", async (_name, format, line) => {
    const info = vi.spyOn(notificationService, "info").mockImplementation(() => {});
    const address = "https://doi.org/10.1234/abc-5";
    const link = show(format, line("10.1234/abc-5"))!;

    expect(link.getAttribute("href")).toBe(address);
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noopener");
    expect(link.title).toBe(`Click to open. Right click to copy the link. ${address}`);

    await rightClick(link);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(address);
    expect(info).toHaveBeenCalledExactlyOnceWith("Link copied", address);
  });

  it.each([
    ["http://dx.doi.org/10.1/x", "http://dx.doi.org/10.1/x"],
    ["https://doi.org/10.1/x", "https://doi.org/10.1/x"],
    ["doi:10.1/x", "https://doi.org/10.1/x"],
    ["javascript:alert(1)", "https://doi.org/javascript:alert(1)"],
    ["httpx://evil/", "https://doi.org/httpx://evil/"],
    ["10.1/a$&b$`c$$d", "https://doi.org/10.1/a$&b$`c$$d"],
  ])("the DOI %s links to %s", (doi, address) => {
    expect(show("turtle", `ex:a bibo:doi "${doi}" .`)!.getAttribute("href")).toBe(address);
    expect(container.querySelector(".line-content")!.textContent).toBe(`ex:a bibo:doi "${address}" .`);
  });

  it("shows an old DOI with angle brackets exactly as written", () => {
    const line = 'ex:a bibo:doi "10.1002/(SICI)1097-0258(19980815)17:15/16<1661::AID-SIM968>3.0.CO;2-2" .';

    expect(show("turtle", line)).toBeNull();
    expect(container.querySelector(".line-content")!.textContent).toBe(line);
  });

  it("says so when the browser refuses to copy", async () => {
    writeText.mockRejectedValue(new Error("not allowed"));
    const error = vi.spyOn(notificationService, "error").mockImplementation(() => {});
    const link = show("turtle", 'ex:a bibo:doi "10.1/x" .')!;

    await rightClick(link);

    expect(error).toHaveBeenCalledExactlyOnceWith("Couldn't copy the link", "Click it to open the page instead.");
  });

  it("leaves the normal menu alone when more than the link is selected", async () => {
    const link = show("turtle", 'ex:a bibo:doi "10.1/x" .')!;
    window.getSelection()!.selectAllChildren(container.querySelector(".line-content")!);

    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    await act(async () => { link.dispatchEvent(event); });

    expect(event.defaultPrevented).toBe(false);
    expect(writeText).not.toHaveBeenCalled();

    window.getSelection()!.selectAllChildren(link);
    await rightClick(link);
    expect(writeText).toHaveBeenCalledTimes(1);
    window.getSelection()!.removeAllRanges();
  });
});

describe("CodeHighlighter DOI rendering", () => {
  it("does not let a crafted DOI break out of attributes", () => {
    const content = `<bibo:doi>x" data-injected="1" title="y</bibo:doi>`;
    act(() => root.render(<CodeHighlighter content={content} format="rdfxml" readOnly />));
    expect(container.querySelector("[data-injected]")).toBeNull();
    const line = container.querySelector(".doi-line") as HTMLElement | null;
    expect(line).not.toBeNull();
    expect(line!.getAttribute("data-doi")).toBe(`x" data-injected="1" title="y`);
  });
});
