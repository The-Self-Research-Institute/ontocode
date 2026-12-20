import type { ProfileReport } from './profileCheck';

export type PanelPhase = 'idle' | 'running' | 'done' | 'failed' | 'stopped';

export interface PanelState {
  phase: PanelPhase;
  runId: number;
  report: ProfileReport | null;
  previous?: ProfileReport | null;
  message: string | null;
}

export type PanelAction =
  | { type: 'start'; runId: number }
  | { type: 'done'; runId: number; report: ProfileReport }
  | { type: 'failed'; runId: number; message: string }
  | { type: 'stop'; runId: number }
  | { type: 'stopUnconfirmed'; runId: number }
  | { type: 'reset' };

export const STOPPED_MESSAGE =
  'Stopped. No result will be shown for this run. The server may finish the profile it is on before it frees up.';

export const STOP_UNCONFIRMED_MESSAGE =
  'Stopped here, but the server did not confirm it, so the check may still finish in the background. No result will be shown for this run.';

export const NO_RUN = -1;

export const initialPanelState: PanelState = { phase: 'idle', runId: NO_RUN, report: null, message: null };

export function panelReducer(state: PanelState, action: PanelAction): PanelState {
  switch (action.type) {
    case 'start':
      return { phase: 'running', runId: action.runId, previous: state.report ?? state.previous, report: null, message: null };
    case 'done':
      if (state.phase !== 'running' || state.runId !== action.runId) return state;
      return { phase: 'done', runId: action.runId, report: action.report, message: null };
    case 'failed':
      if (state.phase !== 'running' || state.runId !== action.runId) return state;
      return { phase: 'failed', runId: action.runId, report: null, message: action.message };
    case 'stop':
      if (state.phase !== 'running' || state.runId !== action.runId) return state;
      return { phase: 'stopped', runId: action.runId, report: state.previous ?? null, message: STOPPED_MESSAGE };
    case 'stopUnconfirmed':
      if (state.phase !== 'stopped' || state.runId !== action.runId) return state;
      return { ...state, message: STOP_UNCONFIRMED_MESSAGE };
    case 'reset':
      return initialPanelState;
    default:
      return state;
  }
}
