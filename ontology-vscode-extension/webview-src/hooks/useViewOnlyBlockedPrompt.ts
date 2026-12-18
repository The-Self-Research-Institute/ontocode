import { useEffect } from 'react';

export const VIEW_ONLY_BLOCKED_EVENT = 'ontocode:view-only-blocked';

export function useViewOnlyBlockedPrompt(show: (type: 'edit' | 'viewer' | 'draftRequired') => void, isProjectViewer: boolean): void {
  useEffect(() => {
    const onBlocked = (event: Event) => {
      if ((event as CustomEvent).detail?.reason === 'draft') show('draftRequired');
      else show(isProjectViewer ? 'viewer' : 'edit');
    };
    window.addEventListener(VIEW_ONLY_BLOCKED_EVENT, onBlocked);
    return () => window.removeEventListener(VIEW_ONLY_BLOCKED_EVENT, onBlocked);
  }, [show, isProjectViewer]);
}
