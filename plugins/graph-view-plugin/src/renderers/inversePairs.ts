interface Relation { from: string; to: string; type: string; label?: string; metadata?: Record<string, any> }
interface Property { id: string; type: string; metadata?: Record<string, any> }

const unplaced = (edge: Relation): boolean => edge.from === edge.to && /owl#Thing(__|$)/.test(edge.from);

export function inversesOf(properties: Property[]): Map<string, string> {
  const inverseOf = new Map<string, string>();
  for (const property of properties) {
    const other = property.type === 'objectProperty' ? property.metadata?.inverseOf : null;
    if (typeof other !== 'string' || !other) continue;
    inverseOf.set(property.id, other);
    if (!inverseOf.has(other)) inverseOf.set(other, property.id);
  }
  return inverseOf;
}

export function stackInverses<T extends Relation>(edges: T[], properties: Property[]): T[] {
  const inverseOf = inversesOf(properties);
  if (inverseOf.size === 0) return edges;

  const spot = (from: string, to: string, property: string) => `${from} ${to} ${property}`;
  const propertyOf = (edge: T) => (edge.type === 'propertyRelation' ? edge.metadata?.propertyIri as string | undefined : undefined);
  const waiting = new Map<string, number>();
  const drawn: Array<T | null> = [...edges];
  const carry = (at: number, from: number) => {
    const kept = drawn[at]!;
    drawn[at] = { ...kept, metadata: { ...kept.metadata, inverseLabel: edges[from].label ?? '' } };
    drawn[from] = null;
  };
  const placed = new Map<string, number>();
  edges.forEach((edge, index) => {
    const property = propertyOf(edge);
    if (property && !unplaced(edge)) placed.set(property, index);
  });
  edges.forEach((edge, index) => {
    const property = propertyOf(edge);
    const inverse = property ? inverseOf.get(property) : undefined;
    const host = inverse && unplaced(edge) ? placed.get(inverse) : undefined;
    if (host !== undefined && !drawn[host]?.metadata?.inverseLabel) carry(host, index);
  });
  edges.forEach((edge, index) => {
    const property = propertyOf(edge);
    const inverse = property ? inverseOf.get(property) : undefined;
    if (!drawn[index] || !property || !inverse) return;
    const partner = waiting.get(spot(edge.to, edge.from, inverse));
    if (partner === undefined) {
      waiting.set(spot(edge.from, edge.to, property), index);
      return;
    }
    carry(partner, index);
    waiting.delete(spot(edge.to, edge.from, inverse));
  });
  return drawn.filter((edge): edge is T => edge !== null);
}

export function writeSecondName(text: SVGTextElement, inverseLabel: string | undefined): void {
  if (!inverseLabel || !text.textContent) return;
  const names = [text.textContent, inverseLabel];
  text.textContent = '';
  names.forEach((name, line) => {
    const span = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
    span.setAttribute('dy', line === 0 ? '-0.6em' : '1.2em');
    span.textContent = name;
    text.appendChild(span);
  });
}

export function alignSecondName(text: SVGTextElement): void {
  if (text.childElementCount === 0) return;
  const x = text.getAttribute('x') ?? '0';
  for (const line of Array.from(text.children)) line.setAttribute('x', x);
}
