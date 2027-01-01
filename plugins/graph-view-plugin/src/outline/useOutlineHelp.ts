import { useCallback, useState } from 'react';
import { localStorage } from '../utils/hostStorage';

const TIP_SEEN_KEY = 'ontocode:graphView:outlineTipSeen';

function wasSeen(): boolean {
  try {
    return localStorage.getItem(TIP_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

export function useOutlineHelp() {
  const [tip, setTip] = useState(() => !wasSeen());
  const [open, setOpen] = useState(false);

  const closeTip = useCallback(() => {
    setTip(false);
    try {
      localStorage.setItem(TIP_SEEN_KEY, '1');
    } catch {
      return;
    }
  }, []);
  const toggle = useCallback(() => {
    closeTip();
    setOpen(isOpen => !isOpen);
  }, [closeTip]);
  const close = useCallback(() => setOpen(false), []);

  return { tip, open, closeTip, toggle, close };
}
