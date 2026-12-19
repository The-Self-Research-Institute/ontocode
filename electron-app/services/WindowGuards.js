const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function isLocalApiUrl(url) {
    try {
        const parsed = new URL(url);
        return ['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol) && LOCAL_HOSTS.has(parsed.hostname);
    } catch {
        return false;
    }
}

function withLaunchKey(details, windowContentsId, key) {
    if (!key || details.webContentsId !== windowContentsId || !isLocalApiUrl(details.url)) {
        return details.requestHeaders;
    }
    return { ...details.requestHeaders, 'X-Ontocode-Desktop-Key': key };
}

function isAppUrl(url, devServerUrl) {
    try {
        const parsed = new URL(url);
        if (parsed.protocol === 'file:') return true;
        return Boolean(devServerUrl) && parsed.origin === new URL(devServerUrl).origin;
    } catch {
        return false;
    }
}

function isExternalLinkUrl(url) {
    try {
        return ['http:', 'https:', 'mailto:'].includes(new URL(url).protocol);
    } catch {
        return false;
    }
}

function installWindowGuards(win, { shell, key, devServerUrl }) {
    const contents = win.webContents;
    contents.session.webRequest.onBeforeSendHeaders((details, callback) => {
        callback({ requestHeaders: withLaunchKey(details, contents.id, key) });
    });
    contents.on('will-navigate', (event, url) => {
        if (isAppUrl(url, devServerUrl)) return;
        event.preventDefault();
        if (isExternalLinkUrl(url)) shell.openExternal(url);
    });
    contents.setWindowOpenHandler(({ url }) => {
        if (isExternalLinkUrl(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
}

module.exports = { isLocalApiUrl, withLaunchKey, isAppUrl, isExternalLinkUrl, installWindowGuards };
