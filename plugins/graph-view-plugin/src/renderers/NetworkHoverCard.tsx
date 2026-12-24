import React from 'react';

export interface HoverAction {
  testid: string;
  label: string;
  title: string;
  onClick: () => void;
}

interface Renaming { id: string; value: string }

interface Props {
  info: { id: string; label: string; type: string; degree: number; module?: number };
  dark: boolean;
  renaming: Renaming | null;
  onRenaming: (next: Renaming | null) => void;
  onRename?: (nodeId: string, newLabel: string) => void | Promise<void>;
  onEnter: () => void;
  onLeave: () => void;
  actions: Array<HoverAction | false>;
}

export function NetworkHoverCard({ info, dark, renaming, onRenaming, onRename, onEnter, onLeave, actions }: Props) {
  return (
    <div
      data-testid="graph-webgl-hovercard"
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      style={{
        position: 'absolute',
        bottom: 10,
        left: 10,
        zIndex: 20,
        padding: '6px 12px',
        borderRadius: 8,
        fontSize: 12,
        lineHeight: 1.5,
        maxWidth: 280,
        border: `1px solid ${dark ? '#374151' : '#d1d5db'}`,
        backgroundColor: dark ? '#1f2937e6' : '#ffffffe6',
        color: dark ? '#e5e7eb' : '#1f2937',
        backdropFilter: 'blur(4px)'
      }}
    >
      {renaming?.id === info.id ? (
        <input
          data-testid="graph-webgl-rename-input"
          autoFocus
          value={renaming.value}
          onChange={e => onRenaming({ id: renaming.id, value: e.target.value })}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              const value = renaming.value.trim();
              onRenaming(null);
              if (value && value !== info.label) onRename?.(info.id, value);
            } else if (e.key === 'Escape') {
              onRenaming(null);
            }
          }}
          style={{
            width: '100%',
            padding: '2px 6px',
            borderRadius: 6,
            fontSize: 12,
            border: `1px solid ${dark ? '#4b5563' : '#d1d5db'}`,
            backgroundColor: dark ? '#111827' : '#ffffff',
            color: 'inherit',
            outline: 'none'
          }}
        />
      ) : (
        <strong>{info.label}</strong>
      )}
      <div style={{ opacity: 0.75 }}>
        {info.type}{info.type ? ' · ' : ''}{info.degree} connection{info.degree === 1 ? '' : 's'}
        {info.module != null ? ` · module ${info.module + 1}` : ''}
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
        {actions.filter((action): action is HoverAction => !!action).map(action => (
          <button
            key={action.testid}
            data-testid={action.testid}
            title={action.title}
            onClick={e => {
              e.stopPropagation();
              e.preventDefault();
              action.onClick();
            }}
            style={{
              padding: '2px 8px',
              borderRadius: 10,
              fontSize: 11,
              cursor: 'pointer',
              border: `1px solid ${dark ? '#4b5563' : '#d1d5db'}`,
              backgroundColor: dark ? '#111827' : '#f9fafb',
              color: 'inherit'
            }}
          >
            {action.label}
          </button>
        ))}
      </div>
    </div>
  );
}
