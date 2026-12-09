export const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";

export function localName(iri: string): string {
  const cut = Math.max(iri.lastIndexOf("#"), iri.lastIndexOf("/"), iri.lastIndexOf(":"));
  return cut >= 0 && cut < iri.length - 1 ? iri.slice(cut + 1) : iri;
}

export function suggestLabel(iri: string): string {
  let name = localName(iri);
  try {
    name = decodeURIComponent(name);
  } catch {
    name = localName(iri);
  }
  return name
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

export function isValidLanguageTag(tag: string): boolean {
  return tag === "" || /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/.test(tag);
}
