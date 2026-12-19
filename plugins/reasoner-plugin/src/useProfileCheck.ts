import { useCallback, useEffect, useReducer, useRef } from 'react';
import { isJobCancelled, pollJobUntilDone } from './reasoningJobPolling';
import { cancelProfileJob, runProfileCheck, type ProfileReport } from './profileCheck';
import { initialPanelState, panelReducer, type PanelState } from './profileCheckState';

interface ActiveRun {
  id: number;
  controller: AbortController;
  jobUrl: string | null;
}

export interface ProfileCheckHandle {
  state: PanelState;
  report: ProfileReport | null;
  running: boolean;
  start: () => void;
  stop: () => void;
}

type AuthFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export function useProfileCheck(apiBase: string, projectId: string, draftUserId: string | undefined, authFetch: AuthFetch): ProfileCheckHandle {
  const [state, dispatch] = useReducer(panelReducer, initialPanelState);
  const activeRef = useRef<ActiveRun | null>(null);
  const counterRef = useRef(0);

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

  return { state, report: state.report, running: state.phase === 'running', start: () => { void start(); }, stop };
}
