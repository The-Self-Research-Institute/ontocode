import type { MouseEvent } from "react";
import { notificationService } from "../services/notificationService";

const MARK = "\u0000";

const LINK_STYLE =
  "color:#00d4ff !important;background-color:rgba(0,212,255,0.15);padding:2px 6px;border-radius:3px;" +
  "text-decoration:underline !important;cursor:pointer !important;font-weight:700;" +
  "border:1px solid rgba(0,212,255,0.3);pointer-events:auto;user-select:text";

const openTitle = (address: string) => `Click to open. Right click to copy the link. ${address}`;

export function doiLink(escapedDoi: string, before = "", after = before): string {
  if (escapedDoi.includes(MARK)) {
    return `<span style="color:#ce9178">${before}${escapedDoi}${after}</span>`;
  }
  const address = /^https?:\/\//i.test(escapedDoi)
    ? escapedDoi
    : `https://doi.org/${escapedDoi.replace(/^doi:/i, "")}`;
  return (
    `<a href="${address}" class="doi-link" target="_blank" rel="noopener noreferrer" ` +
    `style="${LINK_STYLE}" title="${openTitle(address)}">${before}${address}${after}</a>`
  );
}

export function restoreMarked(text: string, replacements: string[]): string {
  return replacements.reduceRight((result, html, i) => result.replace(`${MARK}${i}${MARK}`, () => html), text);
}

function selectionReachesOutside(link: Element): boolean {
  const selection = window.getSelection();
  return !!selection && !selection.isCollapsed && selection.containsNode(link, true)
    && !(link.contains(selection.anchorNode) && link.contains(selection.focusNode));
}

export function copyDoiLink(event: MouseEvent<HTMLElement>): void {
  const link = (event.target as Element).closest<HTMLAnchorElement>("a.doi-link");
  const address = link?.getAttribute("href");
  if (!link || !address || !navigator.clipboard || selectionReachesOutside(link)) {
    return;
  }
  event.preventDefault();
  void navigator.clipboard
    .writeText(address)
    .then(
      () => notificationService.info("Link copied", address),
      () => notificationService.error("Couldn't copy the link", "Click it to open the page instead."),
    );
}
