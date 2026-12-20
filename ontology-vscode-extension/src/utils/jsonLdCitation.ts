/**
 * JSON-LD citation node helpers for the extension-host citation insertion
 * command (Ctrl+Shift+C / "Insert Citation (Sci2Code)").
 *
 * Ported from webview-src/utils/jsonLdCitation.ts (kept as a separate copy —
 * extension host and webview are different build targets). JSON-LD is not
 * line-oriented like Turtle/RDF-XML, so a citation can't be spliced in as
 * raw text at a cursor position without risking invalid JSON (wrong commas,
 * unbalanced brackets). insertCitationNodeIntoJsonLd instead parses the
 * document, mutates it as a JS object, and re-serializes it, so the result
 * is always syntactically valid JSON.
 *
 * Deliberate divergence from the webview original: insertCitationNodeIntoJsonLd
 * here also merges any missing DEFAULT_JSONLD_CONTEXT entries into an
 * *existing* `@context` (the webview version only supplies defaults when
 * `@context` is absent entirely). The extension host has no separate
 * "ensure prefixes are declared" pass for JSON-LD the way ensurePrefixes()
 * has for Turtle/RDF-XML — since any fix has to happen inside the same
 * parse/mutate/reserialize step anyway, this is where it belongs.
 */

/** Default context used when a new JSON-LD document/skeleton is created for citation storage, and to fill in any prefixes missing from an existing @context. */
export const DEFAULT_JSONLD_CONTEXT: Record<string, string> = {
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  owl: "http://www.w3.org/2002/07/owl#",
  dc: "http://purl.org/dc/elements/1.1/",
  dcterms: "http://purl.org/dc/terms/",
  bibo: "http://purl.org/ontology/bibo/",
  foaf: "http://xmlns.com/foaf/0.1/",
  prov: "http://www.w3.org/ns/prov#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
};

function withCitationPrefixes(context: unknown): unknown {
  if (!context) return { ...DEFAULT_JSONLD_CONTEXT };
  if (typeof context === "string") return [context, { ...DEFAULT_JSONLD_CONTEXT }];
  if (Array.isArray(context)) {
    const index = context.findIndex((entry) => entry && typeof entry === "object" && !Array.isArray(entry));
    if (index < 0) return [...context, { ...DEFAULT_JSONLD_CONTEXT }];
    const copy = [...context];
    copy[index] = { ...DEFAULT_JSONLD_CONTEXT, ...(context[index] as object) };
    return copy;
  }
  if (typeof context === "object") return { ...DEFAULT_JSONLD_CONTEXT, ...(context as object) };
  return context;
}

export function insertCitationNodeIntoJsonLd(content: string, node: Record<string, any>): string {
  const trimmed = content.trim();
  let parsed: any;

  if (!trimmed) {
    parsed = { "@context": { ...DEFAULT_JSONLD_CONTEXT }, "@graph": [] };
  } else {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      // Existing content isn't valid JSON — don't try to guess where to splice; start fresh
      // rather than producing something that's also invalid.
      parsed = { "@context": { ...DEFAULT_JSONLD_CONTEXT }, "@graph": [] };
    }
  }

  let graphArray: any[];
  if (Array.isArray(parsed)) {
    parsed = { "@context": { ...DEFAULT_JSONLD_CONTEXT }, "@graph": parsed };
    graphArray = parsed["@graph"];
  } else if (parsed && typeof parsed === "object") {
    if (Array.isArray(parsed["@graph"])) {
      graphArray = parsed["@graph"];
    } else {
      const { "@context": context, ...rest } = parsed;
      const hasExistingNode = Object.keys(rest).length > 0;
      graphArray = hasExistingNode ? [rest] : [];
      parsed = { ...(context ? { "@context": context } : {}), "@graph": graphArray };
    }

    parsed["@context"] = withCitationPrefixes(parsed["@context"]);
  } else {
    graphArray = [];
    parsed = { "@context": { ...DEFAULT_JSONLD_CONTEXT }, "@graph": graphArray };
  }

  graphArray.push(node);

  return JSON.stringify(parsed, null, 2);
}
