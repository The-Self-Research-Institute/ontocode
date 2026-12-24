import { useEffect, useRef, useState } from 'react';
import type { BranchAccess } from './useBranchLoading';

export type UnloadedSearch = 'idle' | 'searching' | 'failed';

const PAUSE_MS = 400;
const SHORTEST = 2;

export function useUnloadedSearch(text: string, branches: BranchAccess | null): UnloadedSearch {
  const [state, setState] = useState<UnloadedSearch>('idle');
  const accessRef = useRef(branches);
  accessRef.current = branches;
  const wanted = branches ? text.trim() : '';

  useEffect(() => {
    if (wanted.length < SHORTEST) {
      setState('idle');
      return;
    }
    let current = true;
    setState('searching');
    const timer = setTimeout(async () => {
      const found = await accessRef.current?.search(wanted);
      if (current) setState(found ? 'idle' : 'failed');
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [wanted]);

  return state;
}

export const nothingFound = (state: UnloadedSearch, otherwise: string): string => {
  if (state === 'searching') return 'Searching the whole ontology…';
  if (state === 'failed') return 'The search failed. Change the text to try again.';
  return otherwise;
};
