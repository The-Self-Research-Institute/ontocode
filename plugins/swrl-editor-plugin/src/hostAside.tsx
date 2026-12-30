import React from 'react';

type HostAsideProps = {
  storageKey: string;
  defaultWidth: number;
  minWidth?: number;
  maxWidth?: number;
  side?: 'left' | 'right';
  stackBelow?: number;
  className?: string;
  children: React.ReactNode;
};

export function HostAside(props: HostAsideProps) {
  const Shared = (window as { OntoCodeUI?: { ResizableAside?: React.ComponentType<HostAsideProps> } }).OntoCodeUI?.ResizableAside;
  if (Shared) return <Shared {...props} />;
  return (
    <aside className={`shrink-0 ${props.className ?? ''}`} style={{ width: props.defaultWidth }}>
      {props.children}
    </aside>
  );
}
