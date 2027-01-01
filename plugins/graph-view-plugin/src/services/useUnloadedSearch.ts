import { useEffect, useRef, useState } from 'react';
import type { BranchAccess } from './useBranchLoading';

export type UnloadedSearch = 'idle' | 'searching' | 'failed';

const PAUSE_MS = 400;
const SHORTEST = 2;

const NONE: ReadonlySet<string> = new Set();

export function useUnloadedSearch(text: string, branches: BranchAccess | null): { state: UnloadedSearch; found: ReadonlySet<string> } {
  const [state, setState] = useState<UnloadedSearch>('idle');
  const [found, setFound] = useState(NONE);
  const accessRef = useRef(branches);
  accessRef.current = branches;
  const wanted = branches ? text.trim() : '';

  useEffect(() => {
    setFound(NONE);
    if (wanted.length < SHORTEST) {
      setState('idle');
      return;
    }
    let current = true;
    setState('searching');
    const timer = setTimeout(async () => {
      const matches = await accessRef.current?.search(wanted);
      if (!current) return;
      setFound(new Set(matches));
      setState(matches ? 'idle' : 'failed');
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [wanted]);

  return { state, found };
}

export const nothingFound = (state: UnloadedSearch, otherwise: string): string => {
  if (state === 'searching') return 'Searching the whole ontology…';
  if (state === 'failed') return 'The search failed. Change the text to try again.';
  return otherwise;
};
