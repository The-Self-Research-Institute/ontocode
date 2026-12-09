export function throwIfNothingChanged(ops: { type: string }[], reply?: { changed?: boolean }): void {
  if (reply?.changed === false && ops.length === 1 && ops[0].type === 'updateAnnotation') {
    throw Object.assign(new Error('Nothing was changed'), { reason: 'nothingChanged' });
  }
}
