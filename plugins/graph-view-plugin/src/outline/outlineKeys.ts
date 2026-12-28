import type { OutlineStore } from './outlineStore';

export function pressKey(store: OutlineStore, key: string): 'moved' | 'pick' | 'done' | null {
  const { cursor, map, rows, visible, height } = store;
  const row = rows.get(cursor);
  const at = cursor >= 0 ? map.toVisible(cursor) : Math.ceil(store.top) - 1;
  const page = Math.max(1, Math.floor(height) - 1);
  const targets: Record<string, number> = {
    ArrowDown: at + 1, ArrowUp: at - 1, PageDown: at + page, PageUp: at - page, Home: 0, End: visible - 1
  };
  if (key in targets) {
    store.moveTo(targets[key]);
    return 'moved';
  }
  if (!row) return null;
  if (key === 'Enter') return 'pick';
  if (key === ' ') {
    store.toggle(row);
    return 'done';
  }
  if (key !== 'ArrowRight' && key !== 'ArrowLeft') return null;
  const isClosed = store.isClosed(row);
  if (row.below > 0 && row.row > 0 && isClosed === (key === 'ArrowRight')) {
    store.toggle(row);
    return 'done';
  }
  const next = key === 'ArrowLeft' ? row.parent : row.below > 0 ? map.toRow(at + 1) : -1;
  if (next < 0) return 'done';
  store.moveTo(map.toVisible(next));
  return 'moved';
}
