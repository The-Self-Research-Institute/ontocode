import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ClassHierarchyContextAction } from './ClassHierarchyPanel';

interface ContextMenuProps {
  x: number;
  y: number;
  actions: ClassHierarchyContextAction[];
  onSelect: (actionId: string) => void;
  onClose?: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, actions, onSelect, onClose }) => {

  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let left = x;
    let top = y;
    if (left + rect.width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - rect.width - 8);
    }
    if (top + rect.height > window.innerHeight - 8) {
      top = Math.max(8, window.innerHeight - rect.height - 8);
    }
    setPosition({ left, top });
  }, [x, y]);

  useEffect(() => {
    if (!onClose) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('click', onClose);
    window.addEventListener('contextmenu', onClose);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClose);
      window.removeEventListener('contextmenu', onClose);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  useEffect(() => {
    if (!onClose) return;
    const before = document.activeElement as HTMLElement | null;
    ref.current?.querySelector('button')?.focus({ preventScroll: true });
    return () => {
      if (!document.activeElement || document.activeElement === document.body) before?.focus({ preventScroll: true });
    };
  }, [onClose]);

  const press = (event: React.KeyboardEvent) => {
    const items = [...ref.current!.querySelectorAll('button')];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const targets: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 };
    if (event.key === 'Tab') onClose?.();
    if (!(event.key in targets)) return;
    event.preventDefault();
    items[(targets[event.key] + 2 * items.length) % items.length]?.focus();
  };

  if (actions.length === 0) return null;

  return (
    <div
      ref={ref}
      role="menu"
      onKeyDown={press}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: 'fixed',
        left: position.left,
        top: position.top,
        background: 'var(--surface-1)',
        border: '1px solid var(--border)',
        borderRadius: 6,
        boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
        zIndex: 9999,
        minWidth: 200,
        padding: '4px 0',
        fontSize: 13
      }}
    >
      {actions.map((action) => (
        <React.Fragment key={action.id}>
          {action.separatorBefore && (
            <div
              role="separator"
              style={{
                height: 1,
                background: 'var(--border)',
                margin: '4px 0'
              }}
            />
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => onSelect(action.id)}
            style={{
              display: 'block',
              width: '100%',
              padding: '6px 14px',
              border: 'none',
              background: 'transparent',
              textAlign: 'left',
              cursor: 'pointer',
              color: action.destructive ? '#b91c1c' : 'var(--text-primary)',
              fontSize: 13
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLButtonElement).style.backgroundColor = action.destructive
                ? '#fee2e2'
                : 'var(--surface-2)';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLButtonElement).style.backgroundColor = 'transparent';
            }}
          >
            {action.label}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
};
