import type { HealthNavigationTarget } from "../services/healthReportTypes";
import { searchEntities, type EntitySearchAncestor, type FlatHit, type SearchEntityType } from "../services/searchApi";

const SEARCH_TYPES: SearchEntityType[] = [
  "CLASS",
  "OBJECT_PROPERTY",
  "DATA_PROPERTY",
  "ANNOTATION_PROPERTY",
  "DATATYPE",
  "INDIVIDUAL",
];

export interface ResolvedHealthEntity {
  hit: FlatHit;
  ancestors: EntitySearchAncestor[];
}

export async function resolveHealthEntity(
  projectId: string,
  target: Extract<HealthNavigationTarget, { type: "ENTITY" }>,
  options: { userId: string; draft: boolean },
): Promise<ResolvedHealthEntity | null> {
  const type = SEARCH_TYPES.find((candidate) => candidate === target.entityType);
  if (!type) {
    return null;
  }
  try {
    const response = await searchEntities(projectId, {
      query: target.entityIri,
      types: [type],
      scope: "closure",
      searchIris: true,
      limit: 20,
      userId: options.userId,
      draft: options.draft,
    });
    const hit = (response.groups[type] ?? []).find((candidate) => candidate.id === target.entityIri);
    if (!hit) {
      return null;
    }
    return { hit: { ...hit, type }, ancestors: type === "CLASS" ? response.classAncestors : [] };
  } catch {
    return null;
  }
}
