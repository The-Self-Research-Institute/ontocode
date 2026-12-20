import React, { useState } from "react";
import { isDesktop } from "../utils/desktop";
import { graphShareVsCodeUri, parseGraphShareLink } from "../utils/graphShareLink";

function readBrowserGraphLink() {
  if (typeof window === "undefined" || isDesktop() || !/^https?:$/.test(window.location.protocol)) return null;
  return parseGraphShareLink(window.location.search);
}

export default function GraphLinkGate({ children }: { children: React.ReactNode }) {
  const [link] = useState(readBrowserGraphLink);
  const [choice, setChoice] = useState<"ask" | "vscode" | "browser">(link ? "ask" : "browser");

  if (!link || choice === "browser") return <>{children}</>;

  const openInVsCode = () => {
    setChoice("vscode");
    window.location.href = graphShareVsCodeUri(link);
  };

  return (
    <div data-testid="graph-link-gate" className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 p-6">
      <div className="w-full max-w-md rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6 shadow-xs">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Open shared graph view</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          {choice === "vscode"
            ? "Opening in VS Code. If nothing happens, check that VS Code and the OntoCode extension are installed, or open the view here."
            : "Choose where to open this graph view. You will see it with your own access to the project."}
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button
            data-testid="graph-link-open-browser"
            className="w-full rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            onClick={() => setChoice("browser")}
          >
            Open in browser
          </button>
          <button
            data-testid="graph-link-open-vscode"
            className="w-full rounded-md border border-gray-300 dark:border-gray-600 px-4 py-2 text-sm font-medium text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700"
            onClick={openInVsCode}
          >
            Open in VS Code
          </button>
          <p className="text-xs text-gray-500 dark:text-gray-400">Open in VS Code needs VS Code with the OntoCode extension installed.</p>
        </div>
      </div>
    </div>
  );
}
