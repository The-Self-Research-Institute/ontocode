export type ImportCheckTone = "ok" | "warn" | "error" | "neutral";

export interface ImportCheckAnswer {
  status: string;
  tone: ImportCheckTone;
  message: string;
  tripleCount?: number;
  importCount?: number;
  ontologyIri?: string;
}

export interface ImportAddResolution {
  status?: string;
  tripleCount?: number;
  reason?: string;
}

export interface ImportBadge {
  label: string;
  tone: "success" | "warning" | "error" | "neutral";
  detail: string;
}

export interface ClassifiedImport {
  isUrl: boolean;
  isLocalFile: boolean;
  hasActualPath: boolean;
  backendIri: string;
}

export function classifyImportInput(iri: string): ClassifiedImport {
  const trimmed = iri.trim();
  const isUrl = /^(https?|ftp):\/\//i.test(trimmed);
  const isLocalFile =
    !isUrl &&
    (/^[A-Za-z]:[\\/]/.test(trimmed) ||
      trimmed.startsWith("/") ||
      trimmed.startsWith("./") ||
      trimmed.startsWith("../") ||
      trimmed.startsWith("file://") ||
      /^[^:/]+\.(?:owl|rdf|ttl|n3|nt|xml)$/i.test(trimmed));
  const hasActualPath = trimmed.startsWith("file://") || /^[A-Za-z]:[\\/]/.test(trimmed) || trimmed.startsWith("/");
  let backendIri = trimmed;
  if (isLocalFile && !trimmed.startsWith("file://")) {
    const normalized = trimmed.replace(/\\/g, "/");
    if (/^[A-Za-z]:\//.test(normalized)) {
      backendIri = "file:///" + normalized;
    } else if (normalized.startsWith("/")) {
      backendIri = "file://" + normalized;
    } else {
      backendIri = normalized.replace(/^\.\//, "").replace(/^\.\.\//, "");
    }
  }
  return { isUrl, isLocalFile, hasActualPath, backendIri };
}

export function isAlreadyImported(iri: string, existing: string[], originalIri?: string): boolean {
  const candidate = classifyImportInput(iri).backendIri;
  if (!candidate || (originalIri && candidate === originalIri)) {
    return false;
  }
  return existing.some((value) => value === candidate);
}

export function looksCheckable(iri: string): boolean {
  const trimmed = iri.trim();
  if (!trimmed) {
    return false;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return /^https?:\/\/[^\s/?#]{3,}/i.test(trimmed);
  }
  return !classifyImportInput(trimmed).isLocalFile;
}

export const ALREADY_IMPORTED: ImportCheckAnswer = { status: "duplicate", tone: "error", message: "Already imported." };

export function answerFromCheckError(error: unknown): ImportCheckAnswer | null {
  const failure = error as { status?: number; data?: { message?: unknown } } | null;
  if (failure?.status === 429 && failure.data?.message) {
    return { status: "rate_limited", tone: "warn", message: String(failure.data.message) };
  }
  if (failure?.status === 403) {
    return { status: "forbidden", tone: "error", message: "You can't add imports to this project." };
  }
  return null;
}

export function quickImportAnswer(
  value: string,
  { ready, existing, originalIri }: { ready: boolean; existing: string[]; originalIri?: string },
): { settled: boolean; answer: ImportCheckAnswer | null } {
  if (!ready || !value.trim()) {
    return { settled: true, answer: null };
  }
  if (isAlreadyImported(value, existing, originalIri)) {
    return { settled: true, answer: ALREADY_IMPORTED };
  }
  return { settled: !looksCheckable(value), answer: null };
}

export function addButtonLabel(answer: ImportCheckAnswer | null, isEdit: boolean, saving: boolean): string {
  if (saving) {
    return "Saving import…";
  }
  if (answer && answer.tone === "warn") {
    return "Add anyway";
  }
  return isEdit ? "Update Import" : "Add Import";
}

export function blocksAdding(answer: ImportCheckAnswer | null): boolean {
  return !!answer && answer.tone === "error";
}

export const TONE_COLORS: Record<ImportCheckTone, { color: string; background: string }> = {
  ok: { color: "rgb(34,197,94)", background: "rgba(34,197,94,0.12)" },
  warn: { color: "rgb(245,158,11)", background: "rgba(245,158,11,0.12)" },
  error: { color: "var(--error)", background: "var(--error-tint)" },
  neutral: { color: "var(--text-secondary)", background: "var(--surface-2)" },
};

export function badgeFromAddResult(resolution: ImportAddResolution | null | undefined): ImportBadge | null {
  if (!resolution?.status) {
    return null;
  }
  if (resolution.status === "loaded") {
    const count = resolution.tripleCount ?? 0;
    return { label: "Loaded", tone: "success", detail: `Loaded ${count.toLocaleString()} triples into this project.` };
  }
  if (resolution.status === "failed") {
    return { label: "Failed", tone: "error", detail: resolution.reason || "The import could not be loaded." };
  }
  return {
    label: "Declaration only",
    tone: "warning",
    detail: resolution.reason || "The import is declared, but its content wasn't copied into this project.",
  };
}
