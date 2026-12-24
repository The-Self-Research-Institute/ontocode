export type CitationFormat = "turtle" | "rdfxml" | "ntriples" | "owlxml" | "manchester" | "functional";

export interface CitationMeta {
  key: string;
  title: string;
  authors: string[];
  year: string;
  doi: string;
  url: string;
  abstractNote: string;
  publicationTitle: string;
  volume: string;
  issue: string;
  pages: string;
  publisher: string;
  itemType: string;
  tags: string[];
  isbn: string;
  issn: string;
  language: string;
  rights: string;
}

const CITATION_TYPE = "bibo:Document";

const NS = {
  dcterms: "http://purl.org/dc/terms/",
  bibo: "http://purl.org/ontology/bibo/",
  foaf: "http://xmlns.com/foaf/0.1/",
  xsd: "http://www.w3.org/2001/XMLSchema#",
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  owl: "http://www.w3.org/2002/07/owl#",
} as const;

type Namespace = keyof typeof NS;
type Value = { text: string } | { year: string } | { iri: string };
interface Statement {
  prefix: Namespace;
  name: string;
  value: Value;
}

function citationIri(key: string): string {
  return `urn:citation:${key.replace(/[^a-zA-Z0-9]/g, "")}`;
}

function usableUrl(url: string): string | null {
  return /^https?:\/\/[^\s<>"{}|\\^`]+$/i.test(url) ? url : null;
}

function statements(meta: CitationMeta): Statement[] {
  const out: Statement[] = [];
  const text = (prefix: Namespace, name: string, value: string) => {
    if (value) out.push({ prefix, name, value: { text: value } });
  };
  text("dcterms", "title", meta.title || "Untitled");
  meta.authors.filter(Boolean).forEach((author) => text("dcterms", "creator", author));
  if (meta.year) out.push({ prefix: "dcterms", name: "issued", value: { year: meta.year } });
  text("dcterms", "source", meta.publicationTitle);
  text("dcterms", "publisher", meta.publisher);
  if (meta.doi) {
    text("dcterms", "identifier", `doi:${meta.doi}`);
    text("bibo", "doi", meta.doi);
  }
  text("bibo", "isbn", meta.isbn);
  text("bibo", "issn", meta.issn);
  const url = usableUrl(meta.url);
  if (url) out.push({ prefix: "foaf", name: "homepage", value: { iri: url } });
  text("bibo", "volume", meta.volume);
  text("bibo", "issue", meta.issue);
  text("bibo", "pages", meta.pages);
  text("dcterms", "language", meta.language);
  text("dcterms", "rights", meta.rights);
  text("dcterms", "type", meta.itemType);
  meta.tags.forEach((tag) => text("dcterms", "subject", tag));
  text("dcterms", "description", meta.abstractNote);
  return out;
}

const escapeText = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t");

const xmlComment = (value: string) => value.replace(/--+/g, "-");

const escapeXml = (value: string) =>
  value
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const escapeLine = (value: string) => escapeText(value.replace(/[\n\r\t]/g, " "));

const commentTitle = (title: string) => (title || "Untitled").replace(/[\r\n]+/g, " ");

function literal(value: Value, escape: (text: string) => string, datatype: (prefixed: string) => string): string {
  if ("iri" in value) return `<${value.iri}>`;
  if ("year" in value) return `"${value.year}"^^${datatype("xsd:gYear")}`;
  return `"${escape(value.text)}"`;
}

function turtle(meta: CitationMeta): string[] {
  const lines = ["", `###  Citation: ${commentTitle(meta.title)}`];
  lines.push(`<${citationIri(meta.key)}> rdf:type owl:NamedIndividual ,`, `         ${CITATION_TYPE} ;`);
  statements(meta).forEach((s) => lines.push(`    ${s.prefix}:${s.name} ${literal(s.value, escapeText, (p) => p)} ;`));
  lines[lines.length - 1] = lines[lines.length - 1].replace(/ ;$/, " .");
  lines.push("");
  return lines;
}

function ntriples(meta: CitationMeta): string[] {
  const subject = `<${citationIri(meta.key)}>`;
  const full = (s: Statement) => `<${NS[s.prefix]}${s.name}>`;
  const lines = ["", `# Citation: ${commentTitle(meta.title)}`];
  lines.push(`${subject} <${NS.rdf}type> <${NS.owl}NamedIndividual> .`);
  lines.push(`${subject} <${NS.rdf}type> <${NS.bibo}Document> .`);
  statements(meta).forEach((s) =>
    lines.push(`${subject} ${full(s)} ${literal(s.value, escapeText, () => `<${NS.xsd}gYear>`)} .`));
  lines.push("");
  return lines;
}

function rdfXml(meta: CitationMeta): string[] {
  const lines = ["", `    <!-- Citation: ${xmlComment(commentTitle(meta.title))} -->`];
  const declared = (["dcterms", "bibo", "foaf"] as Namespace[]).map((p) => ` xmlns:${p}="${NS[p]}"`).join("");
  lines.push(`    <owl:NamedIndividual rdf:about="${citationIri(meta.key)}"${declared}>`);
  lines.push(`        <rdf:type rdf:resource="${NS.bibo}Document"/>`);
  statements(meta).forEach((s) => {
    const tag = `${s.prefix}:${s.name}`;
    if ("iri" in s.value) lines.push(`        <${tag} rdf:resource="${escapeXml(s.value.iri)}"/>`);
    else if ("year" in s.value) lines.push(`        <${tag} rdf:datatype="${NS.xsd}gYear">${s.value.year}</${tag}>`);
    else lines.push(`        <${tag}>${escapeXml(s.value.text)}</${tag}>`);
  });
  lines.push("    </owl:NamedIndividual>", "");
  return lines;
}

function manchester(meta: CitationMeta): string[] {
  const lines = ["", `# Citation: ${commentTitle(meta.title)}`];
  lines.push(`Individual: <${citationIri(meta.key)}>`, `    Types: ${CITATION_TYPE}`, "    Annotations:");
  const all = statements(meta);
  all.forEach((s, index) =>
    lines.push(`        ${s.prefix}:${s.name} ${literal(s.value, escapeLine, (p) => p)}${index < all.length - 1 ? "," : ""}`));
  lines.push("");
  return lines;
}

function functional(meta: CitationMeta): string[] {
  const subject = `<${citationIri(meta.key)}>`;
  const lines = ["", `# Citation: ${commentTitle(meta.title)}`];
  lines.push(`Declaration(NamedIndividual(${subject}))`, `ClassAssertion(<${NS.bibo}Document> ${subject})`);
  statements(meta).forEach((s) =>
    lines.push(`AnnotationAssertion(<${NS[s.prefix]}${s.name}> ${subject} ${literal(s.value, escapeLine, (p) => p)})`));
  lines.push("");
  return lines;
}

function owlXml(meta: CitationMeta): string[] {
  const iri = citationIri(meta.key);
  const lines = ["", `    <!-- Citation: ${xmlComment(commentTitle(meta.title))} -->`];
  lines.push("    <Declaration>", `        <NamedIndividual IRI="${iri}"/>`, "    </Declaration>");
  lines.push("    <ClassAssertion>", `        <Class IRI="${NS.bibo}Document"/>`, `        <NamedIndividual IRI="${iri}"/>`, "    </ClassAssertion>");
  statements(meta).forEach((s) => {
    lines.push("    <AnnotationAssertion>", `        <AnnotationProperty IRI="${NS[s.prefix]}${s.name}"/>`, `        <IRI>${iri}</IRI>`);
    if ("iri" in s.value) lines.push(`        <IRI>${escapeXml(s.value.iri)}</IRI>`);
    else if ("year" in s.value) lines.push(`        <Literal datatypeIRI="${NS.xsd}gYear">${s.value.year}</Literal>`);
    else lines.push(`        <Literal>${escapeXml(s.value.text)}</Literal>`);
    lines.push("    </AnnotationAssertion>");
  });
  lines.push("");
  return lines;
}

const BUILDERS: Record<CitationFormat, (meta: CitationMeta) => string[]> = {
  turtle,
  rdfxml: rdfXml,
  ntriples,
  manchester,
  functional,
  owlxml: owlXml,
};

export function citationBlock(format: CitationFormat, meta: CitationMeta): string[] {
  return BUILDERS[format](meta);
}

export function citationJsonLd(meta: CitationMeta): Record<string, unknown> {
  const node: Record<string, unknown> = { "@id": citationIri(meta.key), "@type": ["owl:NamedIndividual", CITATION_TYPE] };
  statements(meta).forEach((s) => {
    const name = `${s.prefix}:${s.name}`;
    const value = "iri" in s.value ? { "@id": s.value.iri } : "year" in s.value ? { "@value": s.value.year, "@type": "xsd:gYear" } : s.value.text;
    const existing = node[name];
    node[name] = existing === undefined ? value : Array.isArray(existing) ? [...existing, value] : [existing, value];
  });
  return node;
}
