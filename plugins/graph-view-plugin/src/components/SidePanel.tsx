import React from 'react';
import { ChevronRight } from 'lucide-react';

const CSS = `
  .gv-side { position: relative; display: flex; min-width: 0; }
  .gv-side-close { position: absolute; left: -17px; top: 50%; transform: translateY(-50%); z-index: 30; display: flex; align-items: center; padding: 12px 3px; border: 1px solid var(--border); border-right: none; border-radius: 6px 0 0 6px; background: var(--surface-2); color: var(--text-primary); font: inherit; font-size: 13px; cursor: pointer; }
  .gv-side-close span { display: none; }
  @media (max-width: 499px) {
    .gv-side { position: absolute; inset: 0; z-index: 120; flex-direction: column; background: var(--surface-1); }
    .gv-side > div { width: 100% !important; max-width: none !important; min-height: 0; flex: 1 1 0 !important; }
    .gv-side-close { position: static; transform: none; gap: 6px; padding: 10px 12px; border: none; border-bottom: 1px solid var(--border); border-radius: 0; }
    .gv-side-close svg { transform: rotate(180deg); }
    .gv-side-close span { display: inline; }
  }
`;

export function SidePanel({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="gv-side">
      <style>{CSS}</style>
      <button type="button" className="gv-side-close" data-testid="graph-explorer-collapse" title="Close the details" onClick={onClose}>
        <ChevronRight size={14} /><span>Back</span>
      </button>
      {children}
    </div>
  );
}
