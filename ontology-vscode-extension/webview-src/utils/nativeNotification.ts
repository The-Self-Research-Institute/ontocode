import { isRealVSCode } from "./desktop";

export interface NativeNotification {
  type: string;
  title: string;
  message: string;
  actions?: string[];
}

export function sendNativeNotification(notification: NativeNotification, shownInApp: boolean): boolean {
  if (!isRealVSCode()) {
    return false;
  }
  if (shownInApp && typeof document !== "undefined" && document.visibilityState !== "hidden") {
    return false;
  }
  window.vscode?.postMessage({ type: "showNotification", notification });
  return true;
}
