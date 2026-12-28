const COPY_BIT = 128;

export interface OutlineShape {
  rows: number;
  depth: Uint8Array;
  below: Int32Array;
  nameLength: (row: number) => number;
  isCopy: (row: number) => boolean;
}

export function readShape(encoded: string): OutlineShape {
  const text = atob(encoded);
  const rows = text.length / 2;
  const depth = new Uint8Array(rows);
  const names = new Uint8Array(rows);
  for (let row = 0; row < rows; row++) {
    depth[row] = text.charCodeAt(2 * row);
    names[row] = text.charCodeAt(2 * row + 1);
  }
  return {
    rows,
    depth,
    below: belowEach(depth),
    nameLength: row => names[row] & (COPY_BIT - 1),
    isCopy: row => (names[row] & COPY_BIT) !== 0
  };
}

function belowEach(depth: Uint8Array): Int32Array {
  const below = new Int32Array(depth.length);
  const open: number[] = [];
  const closeFrom = (level: number, end: number) => {
    while (open.length > 0 && depth[open[open.length - 1]] >= level) {
      const row = open.pop()!;
      below[row] = end - row - 1;
    }
  };
  for (let row = 0; row < depth.length; row++) {
    closeFrom(depth[row], row);
    open.push(row);
  }
  closeFrom(0, depth.length);
  return below;
}
