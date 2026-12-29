import React, { useEffect, useRef } from 'react';

interface Choice { label: string; run: () => void; busy?: boolean }
export interface GraphMessageContent { type: 'success' | 'error' | 'waiting' | 'choice'; message: string; title?: string; choices?: Choice[] }

const SHOWN_MS = 7000;

const Spinner = () => (
  <>
    <style>{'@keyframes graphMessageSpin { to { transform: rotate(360deg); } }'}</style>
    <span
      aria-hidden="true" data-testid="graph-message-spinner"
      style={{ width: 12, height: 12, borderRadius: '50%', border: '2px solid currentColor', borderTopColor: 'transparent', animation: 'graphMessageSpin 0.8s linear infinite' }}
    />
  </>
);

export function GraphMessage({ content, onClose }: { content: GraphMessageContent | null; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const type = content?.type;

  useEffect(() => {
    if (!content || content.type === 'waiting' || content.type === 'choice') return;
    const timer = setTimeout(onClose, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [content, onClose]);

  useEffect(() => {
    if (type !== 'choice') return;
    const before = document.activeElement as HTMLElement | null;
    const shown = box.current;
    shown?.querySelector('button')?.focus();
    return () => {
      if (shown?.contains(document.activeElement) || document.activeElement === document.body) before?.focus?.();
    };
  }, [type]);

  if (!content) return null;
  const failed = content.type === 'error';
  const choices = content.choices?.length ? content.choices : undefined;
  return (
    <div
      ref={box}
      role={content.type === 'choice' ? 'alertdialog' : failed ? 'alert' : 'status'}
      aria-label={content.title}
      data-testid="graph-message"
      data-above-card
      onKeyDown={event => {
        if (event.key !== 'Escape' || content.type !== 'choice') return;
        event.stopPropagation();
        onClose();
      }}
      style={{
        position: 'absolute', top: 90, left: '50%', transform: 'translateX(-50%)', zIndex: 30, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8,
        width: 'max-content', maxWidth: `min(${choices ? '640px' : '100%'}, calc(100% - 32px))`, boxSizing: 'border-box', padding: '8px 12px', borderRadius: 8, fontSize: 13,
        color: failed ? '#991b1b' : '#1e3a8a', backgroundColor: failed ? '#fef2f2' : '#eff6ff',
        border: `1px solid ${failed ? '#fecaca' : '#bfdbfe'}`, boxShadow: '0 4px 12px rgba(0,0,0,0.12)'
      }}
    >
      <span style={{ flex: '1 1 0', minWidth: choices ? 'min(100%, 240px)' : 0 }}>{content.message}</span>
      {choices && (
        <div style={{ order: 2, flexBasis: '100%', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {choices.map(({ label, run, busy }, i) => (
            <button
              key={label} type="button" onClick={run} aria-busy={busy || undefined} aria-disabled={busy || undefined}
              style={{
                padding: '5px 12px', borderRadius: 6, border: '1px solid #1d4ed8', cursor: busy ? 'progress' : 'pointer', opacity: busy ? 0.6 : 1, font: 'inherit',
                display: 'inline-flex', alignItems: 'center', gap: 6,
                color: i === 0 ? '#ffffff' : '#1d4ed8', backgroundColor: i === 0 ? '#1d4ed8' : 'transparent'
              }}
            >{busy && <Spinner />}{label}</button>
          ))}
        </div>
      )}
      {content.type !== 'waiting' && <button type="button" aria-label="Close message" onClick={onClose} style={{ order: choices ? 1 : 0, border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>}
    </div>
  );
}
