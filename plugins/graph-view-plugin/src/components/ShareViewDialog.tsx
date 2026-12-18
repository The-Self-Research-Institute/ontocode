import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Lock, X } from 'lucide-react';

export interface ShareViewLink {
  link: string;
  summary: string;
}

interface ShareViewDialogProps {
  dark: boolean;
  createLink: () => Promise<ShareViewLink>;
  onClose: () => void;
  dialogRef?: React.Ref<HTMLDivElement>;
}

export const ShareViewDialog: React.FC<ShareViewDialogProps> = ({ dark, createLink, onClose, dialogRef }) => {
  const [result, setResult] = useState<ShareViewLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const createLinkRef = useRef(createLink);

  useEffect(() => {
    let active = true;
    createLinkRef.current()
      .then(value => { if (active) setResult(value); })
      .catch(err => { if (active) setError(err instanceof Error && err.message ? err.message : 'Could not create the link'); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.link);
      setCopied(true);
    } catch {
      setError('Could not copy the link');
    }
  };

  const border = dark ? '#475569' : '#cbd5e1';
  const muted = dark ? 'rgba(226,232,240,0.75)' : 'rgba(15,23,42,0.65)';

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-label="Share this view"
      data-testid="graph-share-view-dialog"
      style={{
        position: 'absolute',
        bottom: 'calc(100% + 8px)',
        left: 0,
        right: 0,
        zIndex: 61,
        padding: '14px 16px',
        borderRadius: 10,
        border: '1px solid ' + border,
        backgroundColor: dark ? '#1e293b' : '#ffffff',
        boxShadow: dark ? '0 16px 48px rgba(0,0,0,0.7)' : '0 16px 40px rgba(15,23,42,0.25)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>Share this view</div>
        <button
          onClick={onClose}
          title="Close"
          aria-label="Close"
          style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 2, display: 'flex' }}
        >
          <X size={16} />
        </button>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <input
          readOnly
          value={result ? result.link : error ? '' : 'Creating link…'}
          onFocus={(e) => e.currentTarget.select()}
          data-testid="graph-share-view-link"
          style={{
            flex: 1,
            minWidth: 0,
            padding: '7px 10px',
            borderRadius: 8,
            border: '1px solid ' + border,
            background: 'transparent',
            color: 'inherit',
            fontFamily: 'monospace',
            fontSize: 12
          }}
        />
        <button
          onClick={copy}
          disabled={!result}
          data-testid="graph-share-view-copy"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 12px',
            borderRadius: 8,
            border: 'none',
            cursor: result ? 'pointer' : 'default',
            opacity: result ? 1 : 0.5,
            background: dark ? '#e2e8f0' : '#0f172a',
            color: dark ? '#0f172a' : '#ffffff',
            fontSize: 13,
            fontWeight: 600
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      {error && (
        <div style={{ fontSize: 12, color: '#ef4444', marginBottom: 6 }}>{error}</div>
      )}
      {result && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 12, color: muted, marginBottom: 4 }}>
          <Check size={13} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{result.summary}</span>
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 12, color: muted }}>
        <Lock size={13} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>People need access to this project to open the link</span>
      </div>
    </div>
  );
};
