export type Secrets = {
    get(key: string): PromiseLike<string | undefined>;
    store(key: string, value: string): PromiseLike<void>;
    delete(key: string): PromiseLike<void>;
};

export const access = (base: string) => 'ontocode.access:' + base;
export const refresh = (base: string) => 'ontocode.refresh:' + base;

export async function sessionHeaders(store: Secrets, base: string, path: string) {
    const headers: Record<string, string> = {};
    if (/^\/api\/auth\/(login|verify-email|verify|signup|refresh|logout)$/.test(path)) {
        headers['X-Session-Client'] = 'vscode';
        if (path === '/api/auth/refresh' || path === '/api/auth/logout') {
            const value = await store.get(refresh(base));
            if (value) headers['X-Session-Refresh'] = value;
        }
    }
    return headers;
}

export async function saveSession(store: Secrets, base: string, path: string, response: any) {
    if (!/^\/api\/(auth\/(login|verify-email|verify|signup|refresh|update-role)|workspaces\/[^/]+\/select)$/.test(path)) return;
    const data = response.data?.data || response.data;
    if (!data?.jwt || !data.profile?.userId) return;
    const next = response.headers['x-session-refresh'];
    if (next) await store.store(refresh(base), next);
    await store.store(access(base), data.jwt);
}
