import { useContext, useEffect, useState } from 'react';
import type { Ref } from '../components/classFacts';
import { GraphRequests } from '../services/graphRequests';
import { BranchContext } from '../services/useBranchLoading';
import { graphApiBaseUrl, localStorage } from '../utils/hostStorage';

interface Classes { classes?: Array<{ id: string; label?: string }>; total?: number }
interface Unloaded { names: Map<string, string>; children: Ref[] | null; total: number }

const MOST_CHILDREN = 30;
const NOTHING: Unloaded = { names: new Map(), children: null, total: 0 };

export function useUnloadedClasses(projectId: string, draft: boolean, iri: string | null, childrenLoaded: number, unnamed: string[]): Unloaded {
  const branches = useContext(BranchContext);
  const [answer, setAnswer] = useState({ ...NOTHING, asked: '' });
  const total = (iri && branches?.state(iri)?.total) || 0;
  const parent = iri && total > childrenLoaded ? iri : '';
  const names = branches ? unnamed.join('\n') : '';
  const refreshed = branches?.refreshed ?? 0;
  const asked = [projectId, draft, parent, names].join('\n');

  useEffect(() => {
    if (!parent && !names) return;
    const controller = new AbortController();
    const requests = new GraphRequests(graphApiBaseUrl(), projectId, localStorage.getItem('authToken'), draft, controller.signal);
    const named = ({ classes = [] }: Classes): Ref[] => classes.flatMap(({ id, label }) => (label ? [{ iri: id, label }] : []));
    const note = (change: Partial<Unloaded>) => {
      if (!controller.signal.aborted) setAnswer(before => ({ ...(before.asked === asked ? before : NOTHING), ...change, asked }));
    };
    if (parent) {
      requests.get<Classes>('branch', { classIri: parent, limit: String(MOST_CHILDREN) })
        .then(reply => note({ children: named(reply), total: reply.total ?? 0 })).catch(() => undefined);
    }
    if (names) {
      requests.post<Classes>('nodes', { iris: names.split('\n'), withPaths: false })
        .then(reply => note({ names: new Map(named(reply).map(({ iri: id, label }) => [id, label])) })).catch(() => undefined);
    }
    return () => controller.abort();
  }, [projectId, draft, parent, names, asked, refreshed]);

  const known = answer.asked === asked ? answer : NOTHING;
  return parent && known.children === null ? { ...known, total } : known;
}
