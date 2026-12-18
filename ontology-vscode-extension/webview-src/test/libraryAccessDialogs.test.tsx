import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FreePlanUploadDialog, RoleRestrictedDialog } from '../components/LibraryAccessDialogs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

const show = (element: React.ReactElement) => {
  act(() => {
    root.render(element);
  });
};

const press = (target: Element) => {
  act(() => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
};

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('library access dialogs', () => {
  it('tells a viewer that uploading is restricted and who to ask', () => {
    show(<RoleRestrictedDialog action="upload" role="VIEWER" onClose={() => undefined} />);
    const text = host.textContent ?? '';
    expect(text).toContain('View-Only Access');
    expect(text).toContain('You are a viewer on this project');
    expect(text).toContain('uploading files is restricted to editors and above');
    expect(text).toContain('Contact the project owner to request edit permissions.');
  });

  it('tells a draft editor that upload is restricted without calling them view-only', () => {
    show(<RoleRestrictedDialog action="upload" role="DRAFT_EDITOR" onClose={() => undefined} />);
    const text = host.textContent ?? '';
    expect(text).toContain('Upload Not Allowed');
    expect(text).not.toContain('View-Only');
  });

  it('tells a draft editor that import is restricted and edits go to their draft', () => {
    show(<RoleRestrictedDialog action="import" role="DRAFT_EDITOR" onClose={() => undefined} />);
    const text = host.textContent ?? '';
    expect(text).toContain('Import Not Allowed');
    expect(text).not.toContain('View-Only');
    expect(text).toContain('You are a draft editor on this project');
    expect(text).toContain('make changes in your draft copy');
    expect(text).toContain('importing a file that has not been imported yet');
    expect(text).toContain('ask them to import this file');
  });

  it('closes from the button and from the backdrop but not from inside the card', () => {
    const onClose = vi.fn();
    show(<RoleRestrictedDialog action="upload" role="VIEWER" onClose={onClose} />);
    press(host.querySelector('h3') as Element);
    expect(onClose).not.toHaveBeenCalled();
    press(Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Got it') as Element);
    press(host.firstElementChild as Element);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('keeps the free plan wording', () => {
    show(<FreePlanUploadDialog onClose={() => undefined} />);
    const text = host.textContent ?? '';
    expect(text).toContain('Upload Not Available');
    expect(text).toContain('file uploads require a Pro plan');
  });
});
