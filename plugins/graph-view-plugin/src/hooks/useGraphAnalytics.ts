import { useMemo, useRef } from 'react';
import type { OntologyEdge, OntologyNode } from '../types';
import { computeGraphAnalytics, type GraphAnalytics } from '../services/GraphAnalyticsService';

const NOTHING = computeGraphAnalytics([], []);

export function useGraphAnalytics(nodes: OntologyNode[], edges: OntologyEdge[], needed: boolean): GraphAnalytics {
  const lastRef = useRef<{ nodes: OntologyNode[]; edges: OntologyEdge[]; result: GraphAnalytics } | null>(null);
  return useMemo(() => {
    const last = lastRef.current;
    if (last?.nodes === nodes && last.edges === edges) return last.result;
    if (!needed) return NOTHING;
    const result = computeGraphAnalytics(nodes, edges);
    lastRef.current = { nodes, edges, result };
    return result;
  }, [nodes, edges, needed]);
}
