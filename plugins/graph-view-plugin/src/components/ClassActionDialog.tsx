import React from 'react';
import type { OntologyNode } from '../types';

export type PendingClassAction =
  | { kind: 'create'; relation: 'child' | 'sibling'; targetNode: OntologyNode; parentNode: OntologyNode; label: string }
  | { kind: 'delete'; targetNode: OntologyNode; childCount: number };

interface Props {
  action: PendingClassAction;
  saving: boolean;
  undoIsUnsure: boolean;
  onLabel: (label: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onOpenInEditor?: () => void;
}

const button: React.CSSProperties = {
  padding: '8px 16px', borderRadius: 6, border: '1px solid var(--border)', backgroundColor: 'var(--surface-1)', color: 'var(--text-primary)', cursor: 'pointer', fontSize: 14
};

const styles: Record<string, React.CSSProperties> = {
  overlay: { position: 'fixed', inset: 0, backgroundColor: 'var(--overlay)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1500, padding: 16 },
  window: {
    width: '100%', maxWidth: 420, backgroundColor: 'var(--surface-1)', borderRadius: 10, boxShadow: '0 20px 45px rgba(0,0,0,0.25)', overflow: 'hidden',
    overflowWrap: 'anywhere', border: '1px solid var(--border)'
  },
  title: { padding: '14px 18px', borderBottom: '1px solid var(--border)', fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' },
  question: { marginBottom: 12, fontSize: 13, color: 'var(--text-secondary)' },
  small: { marginBottom: 8, fontSize: 12, color: 'var(--text-secondary)' },
  warning: { marginBottom: 8, fontSize: 12, color: 'var(--text-primary)', background: 'var(--warning-tint)', padding: 8, borderRadius: 6 },
  input: {
    width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border)', backgroundColor: 'var(--surface-1)', color: 'var(--text-primary)', fontSize: 14
  },
  link: { marginTop: 12, background: 'none', border: 'none', color: 'var(--accent)', fontSize: 13, padding: 0, cursor: 'pointer', textDecoration: 'underline' },
  buttons: { display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 18px', borderTop: '1px solid var(--border)', backgroundColor: 'var(--surface-2)' }
};

export function ClassActionDialog({ action, saving, undoIsUnsure, onLabel, onConfirm, onCancel, onOpenInEditor }: Props) {
  const creates = action.kind === 'create';
  const isChild = creates && action.relation === 'child';
  const unnamed = creates && !action.label.trim();
  const color = creates ? '#2563eb' : '#dc2626';
  return (
    <div style={styles.overlay} onClick={onCancel}>
      <div
        style={styles.window}
        role="dialog"
        aria-modal="true"
        aria-label={creates ? 'Create class' : 'Delete class'}
        data-testid="graph-class-dialog"
        onClick={e => e.stopPropagation()}
        onKeyDown={e => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) onCancel(); }}
      >
        <div style={styles.title}>{creates ? `Create ${isChild ? 'Child' : 'Sibling'} Class` : 'Delete Class'}</div>
        <div style={{ padding: 18 }}>
          {creates ? (
            <>
              <div style={styles.question}>Add a {isChild ? 'child of' : 'sibling next to'} <strong>{action.targetNode.label}</strong>.</div>
              <div style={styles.small}>Parent: <strong>{action.parentNode.label}</strong></div>
              <label style={{ ...styles.small, display: 'block' }}>
                Class Name
                <input
                  type="text"
                  value={action.label}
                  onChange={e => onLabel(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && !unnamed) onConfirm(); }}
                  placeholder="Enter class label"
                  style={styles.input}
                  autoFocus
                  disabled={saving}
                />
              </label>
            </>
          ) : (
            <>
              <div style={styles.question}>Are you sure you want to delete <strong>{action.targetNode.label}</strong>?</div>
              {action.childCount > 0 && (
                <div style={styles.warning}>This class has {action.childCount} child class{action.childCount === 1 ? '' : 'es'} that will be detached.</div>
              )}
              {undoIsUnsure && <div style={styles.small}>This is a large ontology. Undo may not be able to bring a deleted class back.</div>}
            </>
          )}
          {onOpenInEditor && (
            <button style={styles.link} onClick={onOpenInEditor} disabled={saving}>{creates ? 'Use main editor dialog' : 'Use main editor delete flow'}</button>
          )}
        </div>
        <div style={styles.buttons}>
          <button style={button} onClick={onCancel} disabled={saving} autoFocus={!creates}>Cancel</button>
          <button style={{ ...button, backgroundColor: color, borderColor: color, color: '#ffffff' }} onClick={onConfirm} disabled={saving || unnamed}>
            {creates ? (saving ? 'Creating…' : 'Create Class') : saving ? 'Deleting…' : 'Delete Class'}
          </button>
        </div>
      </div>
    </div>
  );
}
