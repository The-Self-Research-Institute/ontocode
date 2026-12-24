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

function positionToLineCol(content: string, position: number): { line: number; column: number } {
  let line = 1;
  let column = 1;
  const end = Math.max(0, Math.min(position, content.length));
  for (let i = 0; i < end; i++) {
    if (content[i] === "\n") {
      line++;
      column = 1;
    } else {
      column++;
    }
  }
  return { line, column };
}

export function validateJsonLdSyntax(content: string): string | null {
  const trimmed = content.trim();
  if (!trimmed) return null; // empty content is allowed, same as other formats

  try {
    JSON.parse(content);
    return null;
  } catch (e: any) {
    const message: string = e?.message || "Invalid JSON";
    const posMatch = message.match(/position (\d+)/i);
    if (posMatch) {
      const { line, column } = positionToLineCol(content, parseInt(posMatch[1], 10));
      return `${message} (line ${line}, column ${column})`;
    }

    if (/\bline\s+\d+/i.test(message)) return message;
    return `${message} (unable to determine exact line — check for a missing comma, quote, or bracket)`;
  }
}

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

export function insertCitationNodeIntoJsonLd(
  content: string,
  node: Record<string, any>,
  afterIndex?: number | null,
): string {
  const trimmed = content.trim();
  let parsed: any;

  if (!trimmed) {
    parsed = { "@context": DEFAULT_JSONLD_CONTEXT, "@graph": [] };
  } else {
    try {
      parsed = JSON.parse(trimmed);
    } catch {

      parsed = { "@context": DEFAULT_JSONLD_CONTEXT, "@graph": [] };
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
  } else {
    graphArray = [];
    parsed = { "@context": DEFAULT_JSONLD_CONTEXT, "@graph": graphArray };
  }

  parsed["@context"] = withCitationPrefixes(parsed["@context"]);

  if (typeof afterIndex === "number" && afterIndex >= 0 && afterIndex < graphArray.length) {
    graphArray.splice(afterIndex + 1, 0, node);
  } else {
    graphArray.push(node);
  }

  return JSON.stringify(parsed, null, 2);
}

function skipWhitespace(s: string, i: number): number {
  while (i < s.length && /\s/.test(s[i])) i++;
  return i;
}

function skipJsonValue(s: string, i: number): number {
  i = skipWhitespace(s, i);
  const ch = s[i];

  const skipString = (pos: number): number => {
    pos++; // opening quote
    while (pos < s.length) {
      if (s[pos] === "\\") { pos += 2; continue; }
      if (s[pos] === '"') { pos++; break; }
      pos++;
    }
    return pos;
  };

  if (ch === '"') return skipString(i);

  if (ch === "{" || ch === "[") {
    const open = ch;
    const close = ch === "{" ? "}" : "]";
    let depth = 1;
    i++;
    while (i < s.length && depth > 0) {
      const c = s[i];
      if (c === '"') { i = skipString(i); continue; }
      if (c === open) depth++;
      else if (c === close) depth--;
      i++;
    }
    return i;
  }

  while (i < s.length && !/[,\]\}\s]/.test(s[i])) i++;
  return i;
}

function lineAt(s: string, pos: number): number {
  let line = 0;
  const end = Math.max(0, Math.min(pos, s.length));
  for (let i = 0; i < end; i++) if (s[i] === "\n") line++;
  return line;
}

export function findGraphInsertionIndex(content: string, clickedLine: number): number | null {
  const graphKeyMatch = content.match(/"@graph"\s*:\s*\[/);
  let arrayOpen: number;
  if (graphKeyMatch && graphKeyMatch.index !== undefined) {
    arrayOpen = graphKeyMatch.index + graphKeyMatch[0].length - 1;
  } else {
    const firstNonWs = content.search(/\S/);
    if (firstNonWs === -1 || content[firstNonWs] !== "[") return null;
    arrayOpen = firstNonWs;
  }

  let i = arrayOpen + 1;
  let index = -1;
  let lastElementEndLine = -1;

  while (i < content.length) {
    i = skipWhitespace(content, i);
    if (content[i] === "]" || i >= content.length) break;

    const elemStartLine = lineAt(content, i);
    i = skipJsonValue(content, i);
    const elemEndLine = lineAt(content, i);
    index++;

    if (clickedLine >= elemStartLine && clickedLine <= elemEndLine) {
      return index; // clicked inside this element — insert right after it
    }
    lastElementEndLine = elemEndLine;

    i = skipWhitespace(content, i);
    if (content[i] === ",") { i++; continue; }
    break; // reached the array's closing ']' (or malformed content)
  }

  if (lastElementEndLine >= 0 && clickedLine > lastElementEndLine) return index;
  return null;
}
