import { checkName } from "./healthReportLabels";

export interface LibraryChecksLine {
  kind: "none" | "all" | "some";
  text: string;
}

const SKIPPED_SHOWN = 3;

const filesPhrase = (count: number, max: number): string => {
  if (count > max) {
    return `the first ${max} of ${count} files`;
  }
  return count === 1 ? "1 file" : `${count} files`;
};

const skippedPhrase = (names: string[]): string =>
  names.length <= SKIPPED_SHOWN
    ? names.join(", ")
    : `${names.slice(0, SKIPPED_SHOWN).join(", ")} and ${names.length - SKIPPED_SHOWN} more`;

export function libraryChecksLine(codes: string[], picked: string[], fileCount: number, max: number): LibraryChecksLine {
  if (picked.length === 0) {
    return { kind: "none", text: "No checks selected, so there is nothing to run." };
  }
  const files = filesPhrase(fileCount, max);
  if (picked.length === codes.length) {
    const what = codes.length === 1 ? "the health check" : `all ${codes.length} health checks`;
    return { kind: "all", text: `Runs ${what} on ${files}, one after another.` };
  }
  const skipped = codes.filter((code) => !picked.includes(code)).map(checkName);
  return {
    kind: "some",
    text: `Runs ${picked.length} of ${codes.length} health checks (not: ${skippedPhrase(skipped)}) on ${files}, one after another.`,
  };
}
