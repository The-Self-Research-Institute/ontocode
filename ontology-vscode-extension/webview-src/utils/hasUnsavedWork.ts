import { healthWorkingCopy } from "../services/healthReportService";
import { isDesktop } from "./desktop";

export async function hasUnsavedWork(projectId: string, unappliedDrafts: number): Promise<boolean> {
  if (unappliedDrafts > 0) {
    return true;
  }
  if (!isDesktop()) {
    return false;
  }
  try {
    return (await healthWorkingCopy(projectId))?.unsavedEdits === true;
  } catch {
    return false;
  }
}
