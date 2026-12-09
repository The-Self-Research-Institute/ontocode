const DEMO_TABS = ["Graph", "SWRL", "Entities", "CodeView", "Reasoner"];

export function pickDemoTab(search: string, stored: string | null): string | null {
  const wanted = new URLSearchParams(search).get("demoTab") ?? stored;
  return wanted !== null && DEMO_TABS.includes(wanted) ? wanted : null;
}
