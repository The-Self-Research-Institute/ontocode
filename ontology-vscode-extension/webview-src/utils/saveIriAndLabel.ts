import { ontologyMutationService } from '../services/ontologyMutationService';

const RDFS_LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';

type Named = { id: string; label: string; annotations?: object };

const localName = (iri: string) => iri.split(/[#/]/).pop() || iri;

interface Rename<T extends Named> {
  projectId: string;
  item: T;
  newIRI: string;
  newLabel: string;
  userId?: string;
  username?: string;
  onUpdate: (item: T, markUnsaved?: boolean, previousId?: string) => void;
}

export async function saveIriAndLabel<T extends Named>({ projectId, item, newIRI, newLabel, userId, username, onUpdate }: Rename<T>): Promise<void> {
  const iriChanged = newIRI !== item.id;
  const unnamed = item.annotations !== undefined && !(RDFS_LABEL in item.annotations) && item.label === localName(item.id);
  let label = unnamed ? localName(newIRI) : item.label;
  if (iriChanged) {
    await ontologyMutationService.renameEntity(projectId, item.id, newIRI, userId || 'anonymous', username || 'Anonymous');
  }
  try {
    if (newLabel.trim() !== item.label.trim()) {
      await ontologyMutationService.updateClassLabel(projectId, newIRI, newLabel, userId, username, item.label);
      label = newLabel;
    }
  } finally {
    if (iriChanged || label !== item.label) {
      onUpdate({ ...item, id: newIRI, iri: newIRI, label }, true, iriChanged ? item.id : undefined);
    }
  }
}
