'use strict';

const EXIT = { SAVE: 0, DISCARD: 1, CANCEL: 2 };

function withTimeout(promise, ms, what) {
    let timer;
    const late = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${what} did not answer in time`)), ms);
    });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

function unsavedQuestion(saveError) {
    return {
        type: 'question',
        buttons: ['Save and Exit', 'Exit Without Saving', 'Cancel'],
        message: 'You have unsaved changes',
        detail: saveError
            ? `Your latest changes could not be written to disk yet (${saveError}). If you exit without saving, they may be lost.`
            : 'Exit Without Saving keeps your changes as a draft — they will be recovered next time you open this project.',
    };
}

function saveFailedQuestion(reason) {
    return {
        type: 'warning',
        buttons: ['Try Again', 'Exit Without Saving', 'Cancel'],
        message: 'Your changes could not be saved',
        detail: `${reason}\n\nChoose Cancel to go back to your project.`,
    };
}

function createCloseGuard({ baseUrl, key, openProject, ask, log, statusTimeoutMs = 10000 }) {
    let confirmed = false;
    let running = null;

    async function call(action, projectId, options) {
        const res = await fetch(`${baseUrl()}/api/desktop/${action}/${encodeURIComponent(projectId)}`, {
            ...options, headers: { 'X-Ontocode-Desktop-Key': key },
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || `The local service answered ${res.status}`);
        return body;
    }

    async function unsavedWork() {
        try {
            const projectId = await withTimeout(openProject(), statusTimeoutMs, 'The window');
            if (!projectId) return null;
            const status = await call('draft-status', projectId, { signal: AbortSignal.timeout(statusTimeoutMs) });
            return status.hasDraft ? { projectId, saveError: status.saveError } : null;
        } catch (err) {
            log(`Could not check for unsaved work before closing: ${err.message}`);
            return null;
        }
    }

    async function saveProblem(projectId) {
        try {
            const result = await call('save', projectId, { method: 'POST' });
            return result.saved || !result.hasDraft ? null : 'The project was not saved.';
        } catch (err) {
            log(`Saving before closing failed: ${err.message}`);
            return err.message;
        }
    }

    async function decide() {
        const work = await unsavedWork();
        if (!work) return true;
        let choice = await ask(unsavedQuestion(work.saveError));
        while (choice === EXIT.SAVE) {
            const problem = await saveProblem(work.projectId);
            if (!problem) return true;
            choice = await ask(saveFailedQuestion(problem));
        }
        return choice === EXIT.DISCARD;
    }

    return {
        isConfirmed: () => confirmed,
        reset() { confirmed = false; },
        mayClose() {
            if (confirmed) return Promise.resolve(true);
            running ||= decide()
                .then((yes) => { confirmed = yes; return yes; })
                .finally(() => { running = null; });
            return running;
        },
    };
}

module.exports = { createCloseGuard, EXIT };
