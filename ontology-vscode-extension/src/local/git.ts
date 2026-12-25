import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { LARGEST_EDITABLE } from './documents';
import { pause } from './numbers';

export interface Commit {
    hash: string;
    message: string;
    authorDate?: Date;
    commitDate?: Date;
}

interface Repository {
    rootUri: vscode.Uri;
    state: { HEAD?: { commit?: string } };
    log(options: { maxEntries: number; path: string }): Promise<Commit[]>;
}

interface GitApi {
    git: { path: string };
    getRepository(uri: vscode.Uri): Repository | null;
}

export interface Baseline {
    reference: string;
    name: string;
}

export interface OlderVersion {
    content: Buffer;
    text: string | null;
}

const LAST_COMMIT = 'HEAD';
const REPOSITORY_TRIES = 20;

export async function gitApi(): Promise<GitApi | null> {
    try {
        const exports = await vscode.extensions.getExtension('vscode.git')?.activate();
        return exports?.getAPI(1) ?? null;
    } catch {
        return null;
    }
}

export async function olderVersion(file: string, baseline: Baseline | null): Promise<OlderVersion | null> {
    if (!insideGit(path.dirname(file))) { return null; }
    const api = await gitApi();
    const repository = api ? await repositoryOf(api, vscode.Uri.file(file)) : null;
    if (!api || !repository) { return null; }
    const root = repository.rootUri.fsPath;
    const relative = path.relative(root, file).replace(/\\/g, '/');
    try {
        const content = await readAt(api.git.path, root, (baseline?.reference ?? LAST_COMMIT) + ':' + relative);
        return { content, text: content.length > LARGEST_EDITABLE ? null : content.toString('utf8') };
    } catch {
        return null;
    }
}

function insideGit(folder: string): boolean {
    for (let current = folder; ; current = path.dirname(current)) {
        if (fs.existsSync(path.join(current, '.git'))) { return true; }
        if (path.dirname(current) === current) { return false; }
    }
}

async function repositoryOf(api: GitApi, uri: vscode.Uri): Promise<Repository | null> {
    for (let i = 0; i < REPOSITORY_TRIES; i++) {
        const repository = api.getRepository(uri);
        if (repository?.state.HEAD) { return repository.state.HEAD.commit ? repository : null; }
        await pause(200);
    }
    return null;
}

function readAt(git: string, root: string, object: string): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const options = { encoding: 'buffer' as const, maxBuffer: 1 << 30, windowsHide: true };
        execFile(git, ['-C', root, 'show', object], options, (error, output) => (error ? reject(error) : resolve(output)));
    });
}
