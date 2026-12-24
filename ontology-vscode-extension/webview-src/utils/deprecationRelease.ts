export function releaseFromVersionIri(versionIri?: string | null): string | null {
  if (!versionIri) return null;
  const path = versionIri.replace(/^[a-z]+:\/\/[^/]+/i, '');
  const found = path.match(/\d+(?:\.\d+)+/g);
  if (!found) return null;
  return found[found.length - 1];
}

export function deprecationNote(versionIri?: string | null): string {
  const release = releaseFromVersionIri(versionIri);
  return release ? `Deprecated in release ${release}` : 'Deprecated';
}

export const DEFAULT_REPLACED_BY = 'http://purl.org/dc/terms/isReplacedBy';

export const deprecationSettingsUrl = (projectId: string) =>
  `/api/ontology/projects/${encodeURIComponent(projectId)}/deprecation-settings`;
