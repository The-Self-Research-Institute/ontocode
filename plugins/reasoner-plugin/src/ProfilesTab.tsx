import React, { useEffect, useState } from 'react';
import { coverageNote, finishedLine, fixHint, groupViolations, incompleteNote, reasonerHint, resultTitle, scopeLine, shortName, sizeLine, truncationLine } from './profileCheck';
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
            className={`text-left rounded-sm border px-3 py-2 ${active?.profile === result.profile ? 'border-purple-500' : isDark ? 'border-gray-700' : 'border-gray-300'}`}
          >
            <div className={`text-sm font-semibold ${isDark ? 'text-gray-100' : 'text-gray-900'}`}>{result.profile}</div>
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-sm ${PROFILE_BADGE[result.state]}`}>{resultTitle(result, report)}</span>
          </button>
        ))}
      </div>
      {active?.reason && <div className={`text-xs ${muted}`}>{active.reason}</div>}
      {active && active.violations.length > 0 ? (
        <div className="space-y-2">
          {groupViolations(active.violations).map((group) => (
            <details key={group.key} className={`rounded-sm border ${line}`} open={active.violations.length <= 12}>
              <summary className="cursor-pointer px-3 py-2 text-xs">
                <span className="font-semibold">{group.items.length} {group.axiomType ?? 'items'}</span>
                <span className={muted}>{': '}{group.message}</span>
              </summary>
              {fixHint(group.message) && <div className={`px-3 pb-2 text-xs ${muted}`}>{fixHint(group.message)}</div>}
              <ul className={`divide-y ${isDark ? 'divide-gray-700' : 'divide-gray-200'}`}>
                {group.items.map((v, i) => (
                  <li key={i} className="px-3 py-1.5 text-xs">
                    <div className="font-medium break-all" title={v.entityIri ?? undefined}>{v.label ?? (v.entityIri ? shortName(v.entityIri) : 'Whole ontology')}</div>
                    {v.detail && <div className={`font-mono text-[11px] break-all ${muted}`}>{v.detail}</div>}
                    {v.axiom && (
                      <details>
                        <summary className={`cursor-pointer text-[11px] ${muted}`}>Show full axiom</summary>
                        {v.source && <div className={`text-[11px] break-all mt-1 ${muted}`}>From ontology {v.source}</div>}
                        <div className="font-mono text-[11px] break-all mt-1">{v.axiom}</div>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      ) : (
        active && <div className={`text-xs ${muted}`}>Nothing breaks {active.profile}.</div>
      )}
      {truncation && <div className={`text-xs ${muted}`}>{truncation}</div>}
    </div>
  );
};
