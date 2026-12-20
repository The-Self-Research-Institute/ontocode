export async function loadSwrlEditor(baseUrl: string, local: Storage) {
    const [{ default: SWRLEditor }, { default: api }] = await Promise.all([
      import('../../../plugins/swrl-editor-plugin/src/SWRLEditor'),
      import('../../../plugins/swrl-editor-plugin/src/apiClient'),
    ]);
    api.configureScopedHost(baseUrl, local);
    return SWRLEditor;
}
