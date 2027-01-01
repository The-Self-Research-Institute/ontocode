import type { EdgeType, GraphFilters, NodeType } from './types';

export interface SavedFilters {
  nodeTypes: NodeType[];
  edgeTypes: EdgeType[];
  restrictionsInVowl?: boolean;
  searchQuery?: string;
  namespaceFilter?: string[];
  contextFilter?: string[];
}

const withRestriction = (types: ReadonlySet<EdgeType>, included: boolean): Set<EdgeType> => {
  const next = new Set(types);
  if (included) next.add('restriction');
  else next.delete('restriction');
  return next;
};

export const isRelationShown = (filters: GraphFilters, type: EdgeType, inVowl: boolean): boolean =>
  inVowl && type === 'restriction' ? filters.restrictionsInVowl !== false : filters.edgeTypes.has(type);

export const filtersForPanel = (filters: GraphFilters, inVowl: boolean): GraphFilters =>
  inVowl ? { ...filters, edgeTypes: withRestriction(filters.edgeTypes, isRelationShown(filters, 'restriction', true)) } : filters;

export const filtersFromPanel = (before: GraphFilters, chosen: GraphFilters, inVowl: boolean): GraphFilters =>
  inVowl
    ? {
        ...chosen,
        edgeTypes: withRestriction(chosen.edgeTypes, before.edgeTypes.has('restriction')),
        restrictionsInVowl: chosen.edgeTypes.has('restriction')
      }
    : chosen;

export const filtersToSave = (filters: GraphFilters): SavedFilters => ({
  nodeTypes: Array.from(filters.nodeTypes),
  edgeTypes: Array.from(filters.edgeTypes),
  restrictionsInVowl: filters.restrictionsInVowl,
  searchQuery: filters.searchQuery,
  namespaceFilter: filters.namespaceFilter,
  contextFilter: filters.contextFilter
});

export const filtersFromSaved = (before: GraphFilters, saved: SavedFilters): GraphFilters => ({
  ...before,
  nodeTypes: new Set(saved.nodeTypes),
  edgeTypes: new Set(saved.edgeTypes),
  restrictionsInVowl: saved.restrictionsInVowl,
  searchQuery: saved.searchQuery,
  namespaceFilter: saved.namespaceFilter,
  contextFilter: saved.contextFilter
});
