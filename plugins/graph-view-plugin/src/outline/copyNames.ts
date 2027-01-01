import { count } from '../services/graphLoad';
import type { OutlineNames, OutlineRow } from './outlineApi';

const OBO_CODE = /\/obo\/([A-Za-z][A-Za-z0-9]*)_([A-Za-z0-9]+)$/;

export const codeOf = (id: string): string => id.replace(new RegExp(`^.*${OBO_CODE.source}`), '$1:$2');

export function namesAsText({ id, label }: OutlineRow, { ids, labels }: OutlineNames): string {
  const lines = [[label, id], ...ids.map((below, i) => [labels[i], below])];
  return lines.map(([name, address]) => `${name.replace(/\s+/g, ' ')}\t${codeOf(address)}`).join('\n');
}

export async function toClipboard(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}

export function saidAfterCopying({ ids, classes }: OutlineNames): string {
  const copied = `${count(ids.length + 1)} names copied`;
  return ids.length < classes ? `${copied}. This branch has ${count(classes + 1)}, which is too many to copy at once.` : `${copied}. Paste them into a spreadsheet or a text.`;
}
