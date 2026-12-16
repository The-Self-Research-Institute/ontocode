import React, { useCallback, useEffect, useReducer, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { isJobCancelled, pollJobUntilDone } from './reasoningJobPolling';
import {
  cancelProfileJob, coverageNote, finishedLine, incompleteNote, resultTitle, runProfileCheck, scopeLine, shortName, sizeLine, truncationLine,
  type ProfileReport, type ProfileResult,
} from './profileCheck';
import { initialPanelState, panelReducer } from './profileCheckState';

interface ProfileCheckPanelProps {
  apiBase: string;
  projectId: string;
  draftUserId?: string;
  isDark: boolean;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const BADGE: Record<ProfileResult['state'], string> = {
  conforms: 'bg-green-100 text-green-800',
  violates: 'bg-red-100 text-red-800',
  indeterminate: 'bg-amber-100 text-amber-800',
};

const ProfileRow: React.FC<{ result: ProfileResult; report: ProfileReport; isDark: boolean }> = ({ result, report, isDark }) => {
  const muted = isDark ? 'text-gray-400' : 'text-gray-600';
  const truncation = truncationLine(result);
  return (
    <li className="py-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs font-medium ${isDark ? 'text-gray-200' : 'text-gray-900'}`}>{result.name}</span>
        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${BADGE[result.state]}`}>{resultTitle(result, report)}</span>
      </div>
      {result.reason && <div className={`text-[11px] mt-0.5 ${muted}`}>{result.reason}</div>}
      {result.violations.length > 0 && (
        <details className="mt-1">
          <summary className={`text-[11px] cursor-pointer ${muted}`}>Show what breaks it</summary>
          <ul className="mt-1 space-y-1">
            {result.violations.map((v, i) => (
              <li key={i} className={`text-[11px] break-words ${muted}`} title={v.axiom ?? undefined}>
                <span className={`font-semibold ${isDark ? 'text-gray-200' : 'text-gray-800'}`}>{shortName(v.entityIri)}</span>
                {': '}{v.message}
              </li>
            ))}
          </ul>
          {truncation && <div className={`text-[11px] mt-1 ${muted}`}>{truncation}</div>}
        </details>
      )}
    </li>
  );
};

interface ActiveRun {
  id: number;
  controller: AbortController;
  jobUrl: string | null;
}

export const ProfileCheckPanel: React.FC<ProfileCheckPanelProps> = ({ apiBase, projectId, draftUserId, isDark, authFetch }) => {
  const [state, dispatch] = useReducer(panelReducer, initialPanelState);
  const activeRef = useRef<ActiveRun | null>(null);
  const counterRef = useRef(0);
  const muted = isDark ? 'text-gray-400' : 'text-gray-600';
  const running = state.phase === 'running';
  const report = state.report;

  const cancelActive = useCallback(() => {
    const active = activeRef.current;
    activeRef.current = null;
    if (!active) return null;
    active.controller.abort();
    const confirmed = active.jobUrl ? cancelProfileJob(authFetch, active.jobUrl) : Promise.resolve(true);
    return { id: active.id, confirmed };
  }, [authFetch]);

  const stop = useCallback(() => {
    const cancelled = cancelActive();
    if (!cancelled) return;
    dispatch({ type: 'stop', runId: cancelled.id });
    void cancelled.confirmed.then((ok) => {
      if (!ok) dispatch({ type: 'stopUnconfirmed', runId: cancelled.id });
    });
  }, [cancelActive]);

  useEffect(() => {
    dispatch({ type: 'reset' });
    return () => {
      cancelActive();
    };
  }, [projectId, draftUserId, cancelActive]);

  const start = useCallback(async () => {
    cancelActive();
    const run: ActiveRun = { id: ++counterRef.current, controller: new AbortController(), jobUrl: null };
    activeRef.current = run;
    dispatch({ type: 'start', runId: run.id });
    try {
      const result = await runProfileCheck(
        { fetch: authFetch, poll: pollJobUntilDone, signal: run.controller.signal, onJob: (url) => { run.jobUrl = url; } },
        apiBase, projectId, draftUserId,
      );
      dispatch({ type: 'done', runId: run.id, report: result });
    } catch (e) {
      if (!isJobCancelled(e) && !run.controller.signal.aborted) {
        dispatch({ type: 'failed', runId: run.id, message: e instanceof Error ? e.message : 'The profile check failed.' });
      }
    } finally {
      if (activeRef.current === run) activeRef.current = null;
    }
  }, [apiBase, projectId, draftUserId, authFetch, cancelActive]);

  const note = report ? incompleteNote(report) : null;
  const coverage = report ? coverageNote(report) : null;
  return (
    <div className={`px-4 py-3 border-b ${isDark ? 'border-gray-700' : 'border-gray-300'}`}>
      <div className={`text-xs font-semibold mb-1 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>OWL 2 profiles</div>
      <div className={`text-[11px] mb-2 ${muted}`}>
        Checks whether the ontology stays inside the DL, EL, QL and RL rule sets, and lists what breaks each one.
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={start}
          disabled={running}
          className="text-xs px-3 py-1.5 rounded bg-purple-600 text-white disabled:opacity-60"
        >
          {state.phase === 'failed' ? 'Try again' : report ? 'Check again' : 'Check profiles'}
        </button>
        {running && (
          <button type="button" onClick={stop} className={`text-xs px-3 py-1.5 rounded border ${isDark ? 'border-gray-600 text-gray-200' : 'border-gray-300 text-gray-700'}`}>
            Stop
          </button>
        )}
      </div>
      <div role="status" aria-live="polite" className="mt-2">
        {running && (
          <div className={`flex items-center gap-2 text-[11px] ${muted}`}>
            <Loader2 size={12} className="animate-spin" /> Checking the four profiles...
          </div>
        )}
        {state.phase === 'failed' && <div className="text-[11px] text-red-600">{state.message}</div>}
        {state.phase === 'stopped' && <div className={`text-[11px] ${muted}`}>{state.message}</div>}
      </div>
      {report && !running && (
        <div className="mt-2">
          <div className={`text-[11px] ${muted}`}>{[scopeLine(report), sizeLine(report), finishedLine(report)].filter(Boolean).join(' ')}</div>
          {coverage && <div className={`text-[11px] mt-1 ${muted}`}>{coverage}</div>}
          {note && <div className="text-[11px] mt-1 text-amber-700">{note}</div>}
          {report.incompleteReasons.length > 0 && (
            <ul className={`text-[11px] mt-1 list-disc pl-4 ${muted}`}>
              {report.incompleteReasons.map((reason, i) => <li key={i}>{reason}</li>)}
            </ul>
          )}
          <ul className={`mt-1 divide-y ${isDark ? 'divide-gray-700' : 'divide-gray-200'}`}>
            {report.profiles.map((result) => <ProfileRow key={result.profile} result={result} report={report} isDark={isDark} />)}
          </ul>
        </div>
      )}
    </div>
  );
};
