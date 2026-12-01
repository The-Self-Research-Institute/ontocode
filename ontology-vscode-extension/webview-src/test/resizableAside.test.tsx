import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResizableAside } from '../components/dashboard-parts/ResizableAside';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

const mount = (element: React.ReactElement) => {
  act(() => {
    root.render(element);
  });
  return {
    aside: host.querySelector('aside') as HTMLElement,
    handle: host.querySelector('[role="separator"]') as HTMLElement | null,
  };
};

const pointer = (target: HTMLElement, type: string, clientX: number) => {
  act(() => {
    const event = new MouseEvent(type, { bubbles: true, clientX }) as MouseEvent & { pointerId: number };
    Object.defineProperty(event, 'pointerId', { value: 1 });
    target.dispatchEvent(event);
  });
};

const key = (target: HTMLElement, name: string) => {
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  });
};

const setMatchMedia = (matches: boolean) => {
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
};

beforeEach(() => {
  window.localStorage.clear();
  setMatchMedia(false);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('ResizableAside', () => {
  it('starts at the default width and shows a resize handle', () => {
    const { aside, handle } = mount(<ResizableAside storageKey="t" defaultWidth={288}>rules</ResizableAside>);
    expect(aside.style.width).toBe('288px');
    expect(handle?.getAttribute('aria-valuenow')).toBe('288');
  });

  it('widens a left panel when dragged right and remembers the width', () => {
    const { aside, handle } = mount(<ResizableAside storageKey="t" defaultWidth={288}>rules</ResizableAside>);
    pointer(handle!, 'pointerdown', 300);
    pointer(handle!, 'pointermove', 400);
    pointer(handle!, 'pointerup', 400);
    expect(aside.style.width).toBe('388px');
    expect(window.localStorage.getItem('ontocode.panelWidth.t')).toBe('388');
  });

  it('widens a right panel when dragged left', () => {
    const { aside, handle } = mount(<ResizableAside storageKey="r" side="right" defaultWidth={288}>x</ResizableAside>);
    pointer(handle!, 'pointerdown', 800);
    pointer(handle!, 'pointermove', 700);
    pointer(handle!, 'pointerup', 700);
    expect(aside.style.width).toBe('388px');
  });

  it('keeps the width between the minimum and maximum', () => {
    const { aside, handle } = mount(
      <ResizableAside storageKey="t" defaultWidth={288} minWidth={180} maxWidth={400}>x</ResizableAside>,
    );
    pointer(handle!, 'pointerdown', 300);
    pointer(handle!, 'pointermove', 0);
    expect(aside.style.width).toBe('180px');
    pointer(handle!, 'pointermove', 2000);
    pointer(handle!, 'pointerup', 2000);
    expect(aside.style.width).toBe('400px');
  });

  it('resizes from the keyboard and resets on double-click', () => {
    const { aside, handle } = mount(<ResizableAside storageKey="t" defaultWidth={288}>x</ResizableAside>);
    key(handle!, 'ArrowRight');
    expect(aside.style.width).toBe('304px');
    key(handle!, 'ArrowLeft');
    key(handle!, 'ArrowLeft');
    expect(aside.style.width).toBe('272px');
    act(() => {
      handle!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(aside.style.width).toBe('288px');
  });

  it('opens at the width saved last time', () => {
    window.localStorage.setItem('ontocode.panelWidth.t', '350');
    const { aside } = mount(<ResizableAside storageKey="t" defaultWidth={288}>x</ResizableAside>);
    expect(aside.style.width).toBe('350px');
  });

  it('ignores a saved width outside the allowed range', () => {
    window.localStorage.setItem('ontocode.panelWidth.t', '5000');
    const { aside } = mount(<ResizableAside storageKey="t" defaultWidth={288} maxWidth={640}>x</ResizableAside>);
    expect(aside.style.width).toBe('640px');
  });

  it('drops the fixed width and the handle on narrow screens where panels stack', () => {
    setMatchMedia(true);
    const { aside, handle } = mount(
      <ResizableAside storageKey="t" defaultWidth={320} stackBelow={768} className="w-full">x</ResizableAside>,
    );
    expect(aside.style.width).toBe('');
    expect(handle).toBeNull();
  });
});
