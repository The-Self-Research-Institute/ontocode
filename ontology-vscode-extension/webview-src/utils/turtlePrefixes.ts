export const KNOWN: Readonly<Record<string, string>> = {
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  owl: "http://www.w3.org/2002/07/owl#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
  dc: "http://purl.org/dc/elements/1.1/",
  dcterms: "http://purl.org/dc/terms/",
  bibo: "http://purl.org/ontology/bibo/",
  prov: "http://www.w3.org/ns/prov#",
  foaf: "http://xmlns.com/foaf/0.1/",
};

const DECLARED = /^\s*(?:@prefix|prefix)\s+([A-Za-z][\w.-]*)?:/i;
const PREFIX_LINE = /^\s*(?:@prefix|prefix)\s/i;

function declaredPrefixes(lines: string[]): Set<string> {
  const found = new Set<string>();
  for (const line of lines) {
    const match = DECLARED.exec(line);
    if (match) {
      found.add(match[1] ?? "");
    }
  }
  return found;
}

function usedPrefixes(text: string): string[] {
  const used = new Set<string>();
  for (const name of Object.keys(KNOWN)) {
    if (new RegExp(`(^|[\\s,;(\\[^])${name}:[A-Za-z_]`).test(text)) {
      used.add(name);
    }
  }
  return [...used];
}

export function withTurtlePrefixes(document: string, addedLines: string[]): string {
  const lines = document.split("\n");
  const declared = declaredPrefixes(lines);
  const missing = usedPrefixes(addedLines.join("\n")).filter((name) => !declared.has(name));
  if (missing.length === 0) {
    return document;
  }
  const declarations = missing.map((name) => `@prefix ${name}: <${KNOWN[name]}> .`);
  let after = -1;
  lines.forEach((line, index) => {
    if (PREFIX_LINE.test(line)) {
      after = index;
    }
  });
  lines.splice(after + 1, 0, ...declarations);
  return lines.join("\n");
}
