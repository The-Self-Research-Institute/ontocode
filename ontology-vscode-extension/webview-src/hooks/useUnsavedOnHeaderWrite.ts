import type { CommittedChange } from '../utils/committedChange';
import { useCommittedChangeRefresh } from './useCommittedChangeRefresh';

export function isHeaderWrite(change: CommittedChange): boolean {
  return change.direction === 'APPLY' && change.opTypes.includes('ontologyHeader');
}

export function useUnsavedOnHeaderWrite(projectId: string | undefined, markAsUnsaved: () => void): void {
  useCommittedChangeRefresh(
    projectId,
    (change) => {
      if (isHeaderWrite(change)) {
        markAsUnsaved();
      }
    },
    ['APPLY'],
  );
}
