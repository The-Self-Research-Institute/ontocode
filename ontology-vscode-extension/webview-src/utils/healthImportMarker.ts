import { isTrustedMessage } from "./trustedMessage";

const completed = new Set<string>();
const listeners = new Set<(projectId: string) => void>();
let installed = false;

export function markHealthImportCompleted(projectId: string | null | undefined): void {
  if (!projectId) {
    return;
  }
  completed.add(projectId);
  listeners.forEach((listener) => listener(projectId));
}

export function takeHealthImportCompleted(projectId: string): boolean {
  return completed.delete(projectId);
}

const fromStatus = (status: any) => {
  if (status?.type === "IMPORT_COMPLETED" && typeof status.projectId === "string") {
    markHealthImportCompleted(status.projectId);
  }
};

function install(): void {
  if (installed || typeof window === "undefined") {
    return;
  }
  installed = true;
  window.addEventListener("message", (event: MessageEvent) => {
    if (event.data?.type !== "importStatusUpdate" || !isTrustedMessage(event)) {
      return;
    }
    fromStatus(event.data.status);
  });
  window.addEventListener("importStatusUpdate", (event: Event) => fromStatus((event as CustomEvent).detail));
}

export function subscribeHealthImportCompleted(listener: (projectId: string) => void): () => void {
  install();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

install();
