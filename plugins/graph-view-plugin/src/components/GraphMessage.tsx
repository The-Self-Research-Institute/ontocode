import React, { useEffect } from 'react';

export interface GraphMessageContent { type: 'success' | 'error'; message: string }

const SHOWN_MS = 7000;

export function GraphMessage({ content, onClose }: { content: GraphMessageContent | null; onClose: () => void }) {
  useEffect(() => {
    if (!content) return;
    const timer = setTimeout(onClose, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [content, onClose]);

  if (!content) return null;
  const failed = content.type === 'error';
  return (
    <div
      role={failed ? 'alert' : 'status'}
      data-testid="graph-message"
      style={{
        position: 'absolute', top: 90, left: '50%', transform: 'translateX(-50%)', zIndex: 30, display: 'flex', alignItems: 'center', gap: 8,
        width: 'max-content', maxWidth: 'calc(100% - 32px)', boxSizing: 'border-box', padding: '8px 12px', borderRadius: 8, fontSize: 13,
        color: failed ? '#991b1b' : '#1e3a8a', backgroundColor: failed ? '#fef2f2' : '#eff6ff',
        border: `1px solid ${failed ? '#fecaca' : '#bfdbfe'}`, boxShadow: '0 4px 12px rgba(0,0,0,0.12)'
      }}
    >
      <span>{content.message}</span>
      <button type="button" aria-label="Close message" onClick={onClose} style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>
    </div>
  );
}
