import apiClient from "./apiClient";
import { draftBodyFields } from "../utils/draftScope";

export const SHAPES_PROPERTY = "urn:ontocode:health:shacl-shapes";
export const SHAPES_MAX_CHARS = 32768;

export type ShapesErrorKind = "NO_ACCESS" | "BUSY" | "LOADING" | "STALE" | "INVALID" | "FAILED";

export class ShapesError extends Error {
  constructor(public kind: ShapesErrorKind, public detail?: string) {
    super(kind);
  }
}

const route = (projectId: string, draft: boolean) =>
  `/api/ontology/metadata/${encodeURIComponent(projectId)}/annotations${draft ? "?draft=true" : ""}`;

const toShapesError = (error: unknown): ShapesError => {
  if (error instanceof ShapesError) {
    return error;
  }
  const status = (error as { status?: number })?.status;
  if (status === 401 || status === 403) {
    return new ShapesError("NO_ACCESS");
  }
  if (status === 429) {
    return new ShapesError("BUSY");
  }
  if (status === 422) {
    const message = (error as { data?: { message?: unknown } })?.data?.message;
    return new ShapesError("INVALID", typeof message === "string" ? message : undefined);
  }
  return new ShapesError(status === 409 ? "STALE" : "FAILED");
};

function annotationList(raw: any): Array<{ propertyIri?: unknown; value?: unknown }> {
  if (Array.isArray(raw)) {
    return raw;
  }
  if (raw && raw.success === false) {
    throw new ShapesError("FAILED");
  }
  if (raw && (raw.warming === true || raw.data?.warming === true)) {
    throw new ShapesError("LOADING");
  }
  const inner = raw?.data;
  if (Array.isArray(inner)) {
    return inner;
  }
  return Array.isArray(inner?.data) ? inner.data : [];
}

export async function readShapes(projectId: string, draft: boolean): Promise<string[]> {
  try {
    const list = annotationList(await apiClient.get(route(projectId, draft)));
    return list
      .filter((item) => item && item.propertyIri === SHAPES_PROPERTY && typeof item.value === "string")
      .map((item) => item.value as string);
  } catch (error) {
    throw toShapesError(error);
  }
}

const sameSet = (values: string[], expected: string | null) =>
  expected === null ? values.length === 0 : values.length === 1 && values[0] === expected;

export async function saveShapes(projectId: string, draft: boolean, previous: string | null, next: string): Promise<void> {
  try {
    if (!sameSet(await readShapes(projectId, draft), previous)) {
      throw new ShapesError("STALE");
    }
    const body = previous === null
      ? { propertyIri: SHAPES_PROPERTY, value: next }
      : { propertyIri: SHAPES_PROPERTY, oldValue: previous, newValue: next };
    const extra = draft ? draftBodyFields() : {};
    const raw: any = previous === null
      ? await apiClient.post(route(projectId, draft), { ...body, ...extra })
      : await apiClient.put(route(projectId, draft), { ...body, ...extra });
    if (raw && typeof raw === "object" && raw.success === false) {
      throw new ShapesError("FAILED");
    }
    if (!sameSet(await readShapes(projectId, draft), next)) {
      throw new ShapesError("STALE");
    }
  } catch (error) {
    throw toShapesError(error);
  }
}

export interface ShapeRuleSummary {
  shape: string | null;
  appliesTo: string | null;
  path: string | null;
  sentences: string[];
  unsummarized: string[];
  severity: "error" | "warning" | "info";
  deactivated: boolean;
  message: string | null;
}

export interface ShapeSummary {
  status: "COMPLETE" | "FAILED" | "EMPTY" | "DISABLED";
  reason: string | null;
  rules: ShapeRuleSummary[];
  warnings?: string[];
}

export async function fetchShapeSummary(projectId: string, text: string): Promise<ShapeSummary> {
  const response: any = await apiClient.post(`/api/ontology/${encodeURIComponent(projectId)}/health-shapes/summary`, { text });
  const body = response?.data ?? response;
  if (!body || typeof body.status !== "string" || !Array.isArray(body.rules)) {
    throw new ShapesError("FAILED");
  }
  return body as ShapeSummary;
}

export interface SavedShapes {
  known: boolean;
  text: string | null;
}

export async function fetchSavedShapes(projectId: string): Promise<SavedShapes | null> {
  try {
    const response: any = await apiClient.get(`/api/ontology/${encodeURIComponent(projectId)}/health-shapes/saved`);
    const body = response?.data ?? response;
    if (!body || typeof body.known !== "boolean") {
      return null;
    }
    return { known: body.known, text: typeof body.text === "string" ? body.text : null };
  } catch {
    return null;
  }
}
