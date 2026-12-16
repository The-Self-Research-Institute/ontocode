export const GRAPH_SHARE_LINK_KEY = "ontocode_pendingGraphLink";
export const GRAPH_SHARE_LINK_EVENT = "ontocode:graphShareLink";

export type GraphShareLink = {
  ontologyProjectId: string;
  projectId: string;
  fileId: string;
  shareCode: string;
};

export function parseGraphShareLink(search: string): GraphShareLink | null {
  const params = new URLSearchParams(search);
  const ontologyProjectId = params.get("graphProject");
  const shareCode = params.get("graphCode");
  if (!ontologyProjectId || !shareCode) return null;
  const split = ontologyProjectId.lastIndexOf("--");
  if (split <= 0 || split + 2 >= ontologyProjectId.length) return null;
  return {
    ontologyProjectId,
    projectId: ontologyProjectId.slice(0, split),
    fileId: ontologyProjectId.slice(split + 2),
    shareCode,
  };
}

export const VSCODE_EXTENSION_ID = "SelfResearchInstitute.ontocode-studio";

export function graphShareVsCodeUri(link: GraphShareLink): string {
  const params = new URLSearchParams({ graphProject: link.ontologyProjectId, graphCode: link.shareCode });
  return `vscode://${VSCODE_EXTENSION_ID}/graph-view?${params.toString()}`;
}

export function peekGraphShareLink(): GraphShareLink | null {
  try {
    const raw = sessionStorage.getItem(GRAPH_SHARE_LINK_KEY);
    return raw ? (JSON.parse(raw) as GraphShareLink) : null;
  } catch {
    return null;
  }
}

export function captureGraphShareLink(search: string = window.location.search): GraphShareLink | null {
  const link = parseGraphShareLink(search);
  if (!link) return peekGraphShareLink();
  try {
    sessionStorage.setItem(GRAPH_SHARE_LINK_KEY, JSON.stringify(link));
  } catch {
    return link;
  }
  return link;
}

export function clearGraphShareLink(): void {
  try {
    sessionStorage.removeItem(GRAPH_SHARE_LINK_KEY);
  } catch {
    return;
  }
}
