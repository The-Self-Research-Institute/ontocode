import React from 'react';

interface Props { onFail: () => void; children: React.ReactNode }

export class OutlineBoundary extends React.Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error): void {
    console.error('[GraphView] The outline failed', error);
    this.props.onFail();
  }

  render(): React.ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
