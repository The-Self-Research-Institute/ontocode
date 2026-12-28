import type { GraphRequests } from '../services/graphRequests';

export const COPY = 1;
export const DEPRECATED = 2;
export const SHARED_NAME = 4;
export const LOOP = 8;
export const GONE = 16;
export const MOST_PLACES = 1000;

export interface OutlineRow {
  row: number;
  id: string;
  label: string;
  depth: number;
  parent: number;
  below: number;
  direct: number;
  ordinal: number;
  count: number;
  flags: number;
  elsewhere?: { row: number; under: string; places: number };
}

export interface OutlineTop { row: number; id: string; label: string; count: number; rows: number }

export interface OutlinePage {
  revision: string;
  total: number;
  classes: number;
  declared: number;
  maxDepth: number;
  rows: OutlineRow[];
  topCount: number;
  tops: OutlineTop[];
}

export interface OutlineWanted { id: string; under?: string }
export interface OutlinePlace { row: number; below: number }

export interface OutlineApi {
  page: (rows: string, tops: boolean, revision: string, signal: AbortSignal) => Promise<OutlinePage>;
  shape: (revision: string, signal: AbortSignal) => Promise<{ revision: string; shape: string }>;
  find: (text: string, revision: string, signal: AbortSignal) => Promise<{ revision: string; matches: number; rows: number[] }>;
  places: (classes: OutlineWanted[], revision: string, signal: AbortSignal) => Promise<{ revision: string; total: number; places: Array<OutlinePlace | null> }>;
}

const seenIn = (revision: string): Record<string, string> => (revision ? { revision } : {});

export const outlineApi = (requests: GraphRequests): OutlineApi => ({
  page: (rows, tops, revision, signal) => requests.get('outline', { rows, tops: String(tops), ...seenIn(revision) }, signal),
  shape: (revision, signal) => requests.get('outline/shape', seenIn(revision), signal),
  find: (text, revision, signal) => requests.get('outline/find', { text, ...seenIn(revision) }, signal),
  places: (classes, revision, signal) => requests.post('outline/places', { classes, ...seenIn(revision) }, signal)
});
