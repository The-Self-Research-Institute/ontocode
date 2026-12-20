import React from 'react';
import { Loader2 } from 'lucide-react';
import { ProfilesTab } from './ProfilesTab';
import type { ProfileCheckHandle } from './useProfileCheck';

interface ProfilesPageProps {
  check: ProfileCheckHandle;
  isDark: boolean;
}

export const ProfilesPage: React.FC<ProfilesPageProps> = ({ check, isDark }) => {
  const { state, report, running } = check;
  const muted = isDark ? 'text-gray-400' : 'text-gray-600';
  return (
    <div className={`flex-1 overflow-y-auto p-4 space-y-3 ${isDark ? 'bg-gray-900 text-gray-200' : 'bg-white text-gray-900'}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex-1 min-w-[200px]">
          <div className="text-sm font-semibold">OWL 2 profiles</div>
          <div className={`text-xs mt-1 max-w-2xl ${muted}`}>
            Shows which OWL 2 profiles (DL, EL, QL, RL) this ontology fits. A profile is a smaller set of OWL features that reasoners can handle faster, for example ELK needs EL. This works without starting a reasoner and does not change your ontology.
          </div>
          <p className={`text-xs mt-1 ${muted}`}>SWRL rules extend OWL 2. A DL result does not check rule safety, such as whether each result variable appears in the conditions.</p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button type="button" onClick={check.start} disabled={running} className="text-xs px-3 py-1.5 rounded-sm bg-purple-600 text-white disabled:opacity-60">
            {state.phase === 'failed' ? 'Try again' : report ? 'Check again' : 'Check profiles'}
          </button>
          {running && (
            <button type="button" onClick={check.stop} className={`text-xs px-3 py-1.5 rounded-sm border ${isDark ? 'border-gray-600 text-gray-200' : 'border-gray-300 text-gray-700'}`}>
              Stop
            </button>
          )}
        </div>
      </div>
      <div role="status" aria-live="polite">
        {running && (
          <div className={`flex items-center gap-2 text-xs ${muted}`}>
            <Loader2 size={12} className="animate-spin" /> Checking the four profiles...
          </div>
        )}
        {state.phase === 'failed' && <div className="text-xs text-red-600">{state.message}</div>}
        {state.phase === 'stopped' && <div className={`text-xs ${muted}`}>{state.message} {report && <strong>Showing the previous result. It may be out of date.</strong>}</div>}
      </div>
      <ProfilesTab check={check} isDark={isDark} />
    </div>
  );
};
