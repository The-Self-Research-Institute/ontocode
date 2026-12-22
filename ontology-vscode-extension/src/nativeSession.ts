import axios from 'axios';
import { Secrets, access, refresh, saveSession, sessionHeaders } from './nativeCredentials';

export { saveSession, sessionHeaders };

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
