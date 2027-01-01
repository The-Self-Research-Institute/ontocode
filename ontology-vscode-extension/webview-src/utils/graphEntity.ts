import { extractLocalName } from "./draftChangeHelpers";

export interface EntityPool<T extends { id: string }> {
  tab: string;
  items: T[];
}

export function plainAddress(value: string): string {
  const trimmed = String(value || "").trim();
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

const isFullAddress = (address: string): boolean => address.includes("://");

export function findGraphEntity<T extends { id: string }>(pools: Array<EntityPool<T>>, nodeId: string): { tab: string; item: T } | null {
  const wanted = plainAddress(nodeId);
  const name = extractLocalName(wanted);
  const isSame = (address: string) => address === wanted;
  const isShortFormOfIt = (address: string) =>
    name.length > 0 && extractLocalName(address) === name && !(isFullAddress(address) && isFullAddress(wanted));
  for (const matches of [isSame, isShortFormOfIt]) {
    for (const { tab, items } of pools) {
      const item = items.find(({ id }) => matches(plainAddress(id)));
      if (item) return { tab, item };
    }
  }
  return null;
}
