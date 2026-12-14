import { useEffect } from 'react';
import { hasUnsavedWork } from '../utils/hasUnsavedWork';

export function useUnsavedFromWorkingCopy(projectId: string | undefined, setUnsaved: (value: boolean) => void): void {
  useEffect(() => {
    if (!projectId) {
      return undefined;
    }
    let cancelled = false;
    void hasUnsavedWork(projectId, 0).then((unsaved) => {
      if (!cancelled && unsaved) {
        setUnsaved(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [projectId, setUnsaved]);
}
