import { KNOWN, withTurtlePrefixes } from "./turtlePrefixes";

const MANCHESTER_BUILT_IN = new Set(["owl", "rdf", "rdfs", "xsd"]);
const MANCHESTER_DECLARED = /^\s*Prefix:\s*([A-Za-z][\w.-]*)?:/i;
const MANCHESTER_PREFIX_LINE = /^\s*Prefix:/i;
const MANCHESTER_ONTOLOGY_LINE = /^\s*Ontology:/i;

function withManchesterPrefixes(document: string, addedLines: string[]): string {
  const lines = document.split("\n");
  const declared = new Set<string>();
  lines.forEach((line) => {
    const match = MANCHESTER_DECLARED.exec(line);
    if (match) {
      declared.add(match[1] ?? "");
    }
  });
  const text = addedLines.join("\n");
  const missing = Object.keys(KNOWN).filter(
    (name) =>
      !MANCHESTER_BUILT_IN.has(name) &&
      !declared.has(name) &&
      new RegExp(`(^|[\\s,;(\\[^])${name}:[A-Za-z_]`).test(text),
  );
  if (missing.length === 0) {
    return document;
  }
  let after = -1;
  lines.forEach((line, index) => {
    if (MANCHESTER_PREFIX_LINE.test(line)) {
      after = index;
    }
  });
  if (after < 0) {
    const ontologyAt = lines.findIndex((line) => MANCHESTER_ONTOLOGY_LINE.test(line));
    after = ontologyAt < 0 ? -1 : ontologyAt - 1;
  }
  lines.splice(after + 1, 0, ...missing.map((name) => `Prefix: ${name}: <${KNOWN[name]}>`));
  return lines.join("\n");
}

export function withCitationPrefixes(format: string, document: string, addedLines: string[]): string {
  if (format === "turtle") {
    return withTurtlePrefixes(document, addedLines);
  }
  if (format === "manchester") {
    return withManchesterPrefixes(document, addedLines);
  }
  return document;
}
