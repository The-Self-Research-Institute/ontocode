import { isScopedDemo } from '../config/demoPrefix';
import apiClient from '../services/apiClient';
import { localStorage } from './appStorage';
import { remember, renew, subject } from './clientSession';

const ACTIVE_WINDOW_MS = 900000;
const RENEW_BEFORE_MS = 120000;

export function restoreSession(done: () => void): () => void {
    const host = window.vscode && !(window as any).__ONTOCODE_BROWSER_BRIDGE__ && !(window as any).__ONTOCODE_CONFIG__?.IS_WEB_EXTENSION;
    let disposed = false;
    const finish = () => { if (!disposed) done(); };
    if (!host && !isScopedDemo() && !localStorage.getItem('authToken') && window.sessionStorage.getItem('ontocode.session')) {
        void renew(() => apiClient.post('/api/auth/refresh')).then(result => {
            if (!disposed && result?.jwt && window.sessionStorage.getItem('ontocode.session')) {
                localStorage.setItem('authToken', result.jwt);
            }
        }).catch(() => undefined).finally(finish);
    } else if (isScopedDemo() && subject(localStorage.getItem('authToken') || '')) {
        const jwt = localStorage.getItem('authToken');
        void apiClient.get('/api/auth/session').then(profile => {
            if (!disposed && jwt === localStorage.getItem('authToken')) remember({ jwt, profile });
        }).catch(() => undefined).finally(finish);
    } else done();
    return () => { disposed = true; };
}

export function watchActivity(token: string, refresh: () => void, expire: () => void, expired: (token: string) => boolean) {
    let lastActivity = Date.now();
    const check = () => {
        if (!isScopedDemo() && subject(token) && Date.now() - lastActivity < ACTIVE_WINDOW_MS) {
            const expiry = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp;
            if (expiry * 1000 - Date.now() < RENEW_BEFORE_MS) refresh();
        } else if (expired(token) && !subject(token)) expire();
    };
    const active = () => { lastActivity = Date.now(); check(); };
    const events = ['pointerdown', 'keydown', 'focus'];
    events.forEach(name => window.addEventListener(name, active));
    return { check, stop: () => events.forEach(name => window.removeEventListener(name, active)) };
}

export function signOut() {
    const token = localStorage.getItem('authToken') || '';
    void apiClient.post('/api/auth/logout', undefined, { headers: { 'X-Session-Subject': subject(token) } }).catch(() => undefined);
}
