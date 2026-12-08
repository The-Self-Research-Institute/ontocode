export const XSD_STRING = "http://www.w3.org/2001/XMLSchema#string";

export interface LiteralParts {
  lang?: string;
  datatype?: string;
}

export function literalKind(parts: LiteralParts): { language?: string; datatype?: string } {
  return parts.lang ? { language: parts.lang } : { datatype: parts.datatype ?? XSD_STRING };
}

export function literalTag(parts: LiteralParts): string {
  if (parts.lang) {
    return `@${parts.lang}`;
  }
  if (!parts.datatype || parts.datatype === XSD_STRING) {
    return "";
  }
  const cut = Math.max(parts.datatype.lastIndexOf("#"), parts.datatype.lastIndexOf("/"));
  return `^^${parts.datatype.slice(cut + 1)}`;
}

export function shortDatatype(datatype?: string): string | undefined {
  const xsd = "http://www.w3.org/2001/XMLSchema#";
  return datatype?.startsWith(xsd) ? `xsd:${datatype.slice(xsd.length)}` : datatype;
}
