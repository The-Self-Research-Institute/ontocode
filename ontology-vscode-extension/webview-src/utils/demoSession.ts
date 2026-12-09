import { isScopedDemo } from '../config/demoPrefix';
import { localStorage } from './appStorage';
import { clearLastOpenedProjectState, clearSessionCache } from './sessionCleanup';

export function ownsStoredSession(token: string | null): boolean {
  return !isScopedDemo() || localStorage.getItem('authToken') === token;
}

export function clearOwnedSession(token: string | null): void {
  if (!ownsStoredSession(token)) {
    return;
  }
  clearSessionCache();
  clearLastOpenedProjectState();
  try {
    localStorage.removeItem('enterpriseDomainBypass');
  } catch (error) {
    console.warn('[AuthContext] Unable to clear enterprise bypass:', error);
  }
  if (!isScopedDemo()) {
    try {
      indexedDB.deleteDatabase('ontocode-spreadsheet-import');
    } catch (error) {
      console.warn('[AuthContext] Unable to clear spreadsheet database:', error);
    }
  }
}
