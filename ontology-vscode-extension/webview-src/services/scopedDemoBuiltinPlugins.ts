import type React from 'react';
import { configureGraphHost } from '../../../plugins/graph-view-plugin/src/utils/hostStorage';

export const demoBuiltinIds = ['sparql-query-plugin', 'swrl-editor-plugin', 'graph-view-plugin'];

export async function loadDemoBuiltin(
  id: string, baseUrl: string, local: Storage, session: Storage,
): Promise<React.ComponentType<any> | null> {
  if (id === 'sparql-query-plugin') {
    const { SparqlQueryEditor } = await import('../../../plugins/sparql-query-plugin/src/SparqlQueryEditor');
    return SparqlQueryEditor;
  }
  if (id === 'swrl-editor-plugin') {
    const [{ default: SWRLEditor }, { default: api }] = await Promise.all([
      import('../../../plugins/swrl-editor-plugin/src/SWRLEditor'),
      import('../../../plugins/swrl-editor-plugin/src/apiClient'),
    ]);
    api.configureScopedHost(baseUrl, local);
    return SWRLEditor;
  }
  if (id === 'graph-view-plugin') {
    configureGraphHost({ baseUrl, local, session });
    const { AdvancedGraphView } = await import('../../../plugins/graph-view-plugin/src/AdvancedGraphView');
    return AdvancedGraphView;
  }
  return null;
}
