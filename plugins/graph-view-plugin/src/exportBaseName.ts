export function exportBaseName(title: string | undefined, iri: string | undefined, projectId: string): string {
  const fromIri = (iri || '').split(/[#/]/).filter(Boolean).pop();
  const raw = (title || fromIri || projectId).slice(0, 500);
  const dashed = raw.replace(/[^A-Za-z0-9_]+/g, '-');
  let start = 0;
  let end = dashed.length;
  while (start < end && dashed[start] === '-') start++;
  while (end > start && dashed[end - 1] === '-') end--;
  return dashed.slice(start, end) || 'ontology-graph';
}
