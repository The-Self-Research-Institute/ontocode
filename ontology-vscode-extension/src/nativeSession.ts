import axios from 'axios';

type Secrets = {
    get(key: string): PromiseLike<string | undefined>;
    store(key: string, value: string): PromiseLike<void>;
    delete(key: string): PromiseLike<void>;
};

const access = (base: string) => 'ontocode.access:' + base;
const refresh = (base: string) => 'ontocode.refresh:' + base;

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

export async function nativeProfile(base: string, token: string) {
    try {
        return (await axios.get(base + '/api/auth/session', {
            headers: { Authorization: 'Bearer ' + token }, timeout: 10000, maxRedirects: 0
        })).data;
    } catch { return null; }
}

export async function restoredSession(store: Secrets, base: string) {
    await store.delete('ontocode.authToken');
    const jwt = await store.get(access(base));
    if (jwt) {
        const profile = await nativeProfile(base, jwt);
        if (profile) return { jwt, profile };
    }
    const path = '/api/auth/refresh';
    const headers = await sessionHeaders(store, base, path);
    if (!headers['X-Session-Refresh']) return null;
    try {
        const response = await axios.post(base + path, undefined, { headers, timeout: 10000, maxRedirects: 0 });
        await saveSession(store, base, path, response);
        return response.data;
    } catch { return null; }
}

export async function endSession(store: Secrets, base: string) {
    const headers = await sessionHeaders(store, base, '/api/auth/logout');
    const jwt = await store.get(access(base));
    if (jwt) headers.Authorization = 'Bearer ' + jwt;
    await store.delete(refresh(base));
    await store.delete(access(base));
    if (jwt || headers['X-Session-Refresh']) {
        await axios.post(base + '/api/auth/logout', undefined, { headers, timeout: 10000, maxRedirects: 0 }).catch(() => undefined);
    }
}
