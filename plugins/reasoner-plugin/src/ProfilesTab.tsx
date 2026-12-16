import React, { useEffect, useState } from 'react';
import { coverageNote, finishedLine, incompleteNote, reasonerHint, resultTitle, scopeLine, shortName, sizeLine, truncationLine } from './profileCheck';
import { PROFILE_BADGE } from './profileBadge';
import type { ProfileCheckHandle } from './useProfileCheck';

interface ProfilesTabProps {
  check: ProfileCheckHandle;
  isDark: boolean;
}

export const ProfilesTab: React.FC<ProfilesTabProps> = ({ check, isDark }) => {
  const { report, running } = check;
  const [selected, setSelected] = useState<string | null>(null);
  const muted = isDark ? 'text-gray-400' : 'text-gray-600';
  const line = isDark ? 'border-gray-700' : 'border-gray-200';
  const firstProblem = report?.profiles.find((p) => p.violations.length > 0)?.profile ?? null;
  useEffect(() => { setSelected(null); }, [report]);

  if (!report || running) {
    return (
      <div className={`text-sm ${muted}`}>
        {running ? '' : 'No profile check yet. Press Check profiles to see which OWL 2 profiles this ontology fits.'}
      </div>
    );
  }
  const active = report.profiles.find((p) => p.profile === (selected ?? firstProblem)) ?? null;
  const notes = [scopeLine(report), sizeLine(report), finishedLine(report), coverageNote(report), incompleteNote(report), reasonerHint(report)].filter(Boolean);
  const truncation = active ? truncationLine(active) : null;
  return (
    <div className="space-y-3">
      <div className={`text-xs ${muted}`}>{notes.join(' ')}</div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2" role="tablist" aria-label="OWL 2 profiles">
        {report.profiles.map((result) => (
          <button
            key={result.profile}
            type="button"
            role="tab"
            aria-selected={active?.profile === result.profile}
            onClick={() => setSelected(result.profile)}
            className={`text-left rounded border px-3 py-2 ${active?.profile === result.profile ? 'border-purple-500' : isDark ? 'border-gray-700' : 'border-gray-300'}`}
          >
            <div className={`text-sm font-semibold ${isDark ? 'text-gray-100' : 'text-gray-900'}`}>{result.profile}</div>
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${PROFILE_BADGE[result.state]}`}>{resultTitle(result, report)}</span>
          </button>
        ))}
      </div>
      {active?.reason && <div className={`text-xs ${muted}`}>{active.reason}</div>}
      {active && active.violations.length > 0 ? (
        <table className="w-full text-xs table-fixed">
          <caption className="sr-only">What breaks {active.name}</caption>
          <thead>
            <tr className={`text-left ${muted}`}>
              <th className="w-1/4 py-1 pr-2 font-normal">Entity</th>
              <th className="w-5/12 py-1 pr-2 font-normal">Why it breaks {active.profile}</th>
              <th className="py-1 font-normal">Axiom</th>
            </tr>
          </thead>
          <tbody>
            {active.violations.map((v, i) => (
              <tr key={i} className={`border-t align-top ${line}`}>
                <td className={`py-1.5 pr-2 break-all ${v.entityIri ? '' : muted}`} title={v.entityIri ?? undefined}>{v.entityIri ? shortName(v.entityIri) : 'Whole ontology'}</td>
                <td className="py-1.5 pr-2 break-words">{v.message}</td>
                <td className={`py-1.5 break-all font-mono text-[11px] ${v.axiom ? '' : muted}`}>{v.axiom ?? 'No axiom'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        active && <div className={`text-xs ${muted}`}>Nothing breaks {active.profile}.</div>
      )}
      {truncation && <div className={`text-xs ${muted}`}>{truncation}</div>}
    </div>
  );
};
