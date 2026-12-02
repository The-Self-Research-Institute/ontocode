import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DLQueryPanel } from '../components/DLQueryPanel';
import { currentManchesterWord, insertManchesterName, quoteManchesterName } from '../utils/manchesterName';

const classes = [{ id: 'https://w3id.org/sda/cvs#Reading', label: 'Blood Pressure Reading' }];
const dataProperties = [{ id: 'http://purl.obolibrary.org/obo/OBI_0001937', label: 'has specified numeric value' }];

let host: HTMLDivElement;
let root: Root;

const textarea = () => host.querySelector('textarea') as HTMLTextAreaElement;

const type = (text: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  act(() => {
    textarea().focus();
    setter?.call(textarea(), text);
    textarea().dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('DL Query names with spaces', () => {
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root.render(
        <DLQueryPanel
          projectId="p"
          classes={classes}
          objectProperties={[]}
          dataProperties={dataProperties}
          individuals={[]}
          apiClient={{ post: vi.fn(), get: vi.fn() }}
        />,
      );
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('starts with the first class label in quotes', () => {
    expect(textarea().value).toBe("'Blood Pressure Reading'");
  });

  it('offers a label with spaces and inserts it quoted', () => {
    type("'Blood Pressure Reading' and numeric");
    const suggestion = Array.from(host.querySelectorAll('button'))
      .find(button => button.textContent?.includes('has specified numeric value'));
    expect(suggestion).toBeDefined();

    act(() => suggestion?.click());

    expect(textarea().value).toBe("'Blood Pressure Reading' and 'has specified numeric value' ");
  });

  it('completes a label the user started typing in quotes', () => {
    type("'Blood Pressure Reading' and 'has spec");
    const suggestion = Array.from(host.querySelectorAll('button'))
      .find(button => button.textContent?.includes('has specified numeric value'));

    act(() => suggestion?.click());

    expect(textarea().value).toBe("'Blood Pressure Reading' and 'has specified numeric value' ");
  });
});

describe('Manchester name helpers', () => {
  it('quotes only names that are not plain words', () => {
    expect(quoteManchesterName('OBI_0001937')).toBe('OBI_0001937');
    expect(quoteManchesterName('has specified numeric value')).toBe("'has specified numeric value'");
    expect(quoteManchesterName("patient's device")).toBe("'patient\\'s device'");
    expect(quoteManchesterName('and')).toBe("'and'");
  });

  it('reads the word being typed, inside or outside quotes', () => {
    expect(currentManchesterWord('Person and has')).toBe('has');
    expect(currentManchesterWord("Person and 'has spec")).toBe('has spec');
    expect(insertManchesterName('Person and so', 'some', true)).toBe('Person and some ');
  });
});
