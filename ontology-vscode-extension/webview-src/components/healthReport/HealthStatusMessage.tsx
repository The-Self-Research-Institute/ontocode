import React from "react";
import type { HealthScope } from "../../services/healthReportTypes";
import { allTooBigToRead, isNotPicked, unfinishedSummary } from "../../utils/healthReportLabels";
import {
  finishedChecks,
  formatCheckedAgo,
  isClean,
  isRunning,
  secondsUntil,
  totalFound,
  type HealthView,
} from "../../utils/healthReportState";

type Tone = "neutral" | "warn" | "ok" | "err" | "info";

const TONE_STYLES: Record<Tone, React.CSSProperties> = {
  neutral: { background: "var(--surface-2)", color: "var(--text-primary)" },
  warn: { background: "var(--hr-warn-bg)", color: "var(--text-primary)" },
  ok: { background: "var(--hr-ok-bg)", color: "var(--text-primary)" },
  err: { background: "var(--hr-err-bg)", color: "var(--text-primary)" },
  info: { background: "var(--hr-info-bg)", color: "var(--text-primary)" },
};

const STRONG_COLORS: Record<Tone, string> = {
  neutral: "var(--text-primary)",
  warn: "var(--hr-warn-text)",
  ok: "var(--hr-ok-text)",
  err: "var(--hr-err-text)",
  info: "var(--hr-info-text)",
};

const WAITING_TITLES = {
  IMPORT: "Waiting for the import to finish.",
  SAVED_COPY: "The saved copy of this ontology is not ready yet.",
  DRAFT: "Your draft is not ready to check yet.",
  EDITS: "Your latest edit is still being saved.",
};

interface Message {
  tone: Tone;
  title: string;
  detail?: string;
}

const nextAttempt = (retryAt: number | null, now: number): string | undefined => {
  const seconds = secondsUntil(retryAt, now);
  return seconds === null ? undefined : `Next attempt in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
};

export function healthMessage(view: HealthView, now: number, scope: HealthScope = "SAVED"): Message | null {
  const target = scope === "PR" ? "this pull request" : scope === "DRAFT" ? "your draft" : scope === "EDITS" ? "your current edits" : scope === "SAVED_EDIT_RULES" ? "the saved file with your current rules" : "the saved version";
  switch (view.kind) {
    case "idle":
      return { tone: "neutral", title: "Looking for the latest report…" };
    case "notChecked":
      return { tone: "neutral", title: "Not checked yet.", detail: `Check now runs the checks on ${target}.` };
    case "starting":
      return { tone: "info", title: `Checking ${target}…` };
    case "waiting":
      return {
        tone: "neutral",
        title: WAITING_TITLES[view.reason],
        detail: nextAttempt(view.retryAt, now) ?? "Use Check again when it is ready.",
      };
    case "busy":
      return { tone: "neutral", title: "The server is busy.", detail: nextAttempt(view.retryAt, now) ?? "Use Check again in a moment." };
    case "error":
      return { tone: "err", title: "Couldn't check this ontology.", detail: "Your ontology is not affected." };
    case "expired":
      return { tone: "neutral", title: "This report is no longer available.", detail: `Check again to run the checks on ${target}.` };
    case "unavailable":
      if (scope === "SAVED_EDIT_RULES") {
        return { tone: "neutral", title: "Your shape rules could not be read from your unsaved edits.", detail: "Check the saved file on its own, or fix the shape rules and try again." };
      }
      return scope === "EDITS"
        ? { tone: "neutral", title: "Your unsaved edits are not available to check.", detail: "Make an edit and try again, or check the saved file." }
        : { tone: "neutral", title: "This pull request's snapshot is no longer available." };
    case "noAccess":
      return { tone: "err", title: "You no longer have access to this project's report." };
    case "report": {
      const page = view.report;
      if (view.stale) {
        return { tone: "warn", title: `${scope === "PR" ? "This pull request" : scope === "DRAFT" ? "Your draft" : scope === "EDITS" ? "Your edits" : "The saved ontology"} changed after this check.`, detail: "The findings below are from the earlier check. Check again to update them." };
      }
      if (isRunning(page)) {
        return { tone: "info", title: `Checking ${target}…` };
      }
      if (page.status === "INCOMPLETE" && allTooBigToRead(page.checks)) {
        return {
          tone: "warn",
          title: "Not checked: this file is too big for Health on this computer.",
          detail: "Health reads the saved file in memory. Use the web app, or split the ontology into smaller files.",
        };
      }
      if (page.status === "INCOMPLETE") {
        const unfinished = unfinishedSummary(page.checks);
        const notPicked = page.checks.filter(isNotPicked).length;
        const timeLimit = page.checks.some((check) => check.reason === "TIME_LIMIT");
        return {
          tone: "warn",
          title: `${timeLimit ? "Time limit reached: " : "Partial: "}${finishedChecks(page)} of ${page.checks.length} checks finished.`,
          detail: [
            "Each finished check lists everything it found.",
            unfinished ? `Not finished: ${unfinished}.` : "",
            notPicked ? `${notPicked} not picked.` : "",
            timeLimit ? "Use Retry on a check to run it on its own." : "",
          ].filter(Boolean).join(" "),
        };
      }
      if (view.upToDate) {
        const ago = formatCheckedAgo(page.checkedAt, now);
        return { tone: "neutral", title: ago ? `Already up to date · ${ago}` : "Already up to date" };
      }
      if (isClean(page)) {
        return { tone: "ok", title: "No problems found.", detail: `All ${page.checks.length} checks finished on ${target}.` };
      }
      const total = totalFound(page);
      return total > 0 ? { tone: "neutral", title: `${total} ${total === 1 ? "problem" : "problems"} found on ${target}.` } : null;
    }
    default:
      return null;
  }
}

export interface ChecksLink {
  label: string;
  selected: string;
  onClick: () => void;
  linkRef?: React.Ref<HTMLButtonElement>;
}

interface HealthStatusMessageProps {
  view: HealthView;
  now: number;
  scope?: HealthScope;
  checksLink?: ChecksLink;
}

function ChecksButton({ link }: { link: ChecksLink }) {
  return (
    <button
      ref={link.linkRef}
      type="button"
      onClick={link.onClick}
      aria-label={`Choose checks, ${link.selected}`}
      className="health-report-action shrink-0 whitespace-nowrap rounded-md px-1.5 text-[13px] font-semibold min-h-[44px] sm:min-h-[32px]"
      style={{ color: "var(--hr-link)" }}
    >
      {link.label} ›
    </button>
  );
}

export default function HealthStatusMessage({ view, now, scope, checksLink }: HealthStatusMessageProps) {
  const message = healthMessage(view, now, scope);
  if (!message) {
    return checksLink ? <div className="flex justify-end"><ChecksButton link={checksLink} /></div> : null;
  }
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-[13px]" style={TONE_STYLES[message.tone]}>
      <div role="status" className="min-w-0">
        <strong style={{ color: STRONG_COLORS[message.tone] }}>{message.title}</strong>
        {message.detail && <div className="mt-0.5">{message.detail}</div>}
      </div>
      {checksLink && <ChecksButton link={checksLink} />}
    </div>
  );
}
