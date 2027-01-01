import React, { useEffect, useRef } from 'react';
import { count } from '../services/graphLoad';

interface Line { want: string; how: string }

const LOOK: Line[] = [
  { want: 'Move around', how: 'Scroll, or use the arrow keys' },
  { want: 'Find a class', how: 'Type in “Find a class…”, then press Enter for the next match' },
  { want: 'See the details of a class', how: 'Click its name. In a small window, then click “Details” at the bottom right' },
  { want: 'See a drawing of one part', how: 'Click a class, then Network or Tree. The drawing opens with that class in the middle' },
  { want: 'Close or open a branch', how: 'Click its blue dot, or double-click its name' },
  { want: 'Go back up', how: 'Click one of the parent classes pinned at the top' },
  { want: 'See the whole list as a map', how: 'Click Map in the toolbar, then click a spot to read it' },
  { want: 'Make the text bigger or smaller', how: 'Hold Ctrl and scroll' },
  { want: 'Save a drawing as a picture', how: 'Open the drawing, click the sliders button in the toolbar, then PNG or SVG under Export' },
  { want: 'See more actions', how: 'Right-click a class, for example to copy all names below it' }
];
const EDIT: Line = { want: 'Add, rename, delete or copy names', how: 'Right-click the class' };
const VIEWS: Line[] = [
  { want: 'List', how: 'Every class, one below the other. Best for looking something up' },
  { want: 'Network', how: 'Circles and lines around a class. Best for seeing what it is connected with' },
  { want: 'Tree', how: 'Boxes from top to bottom: the groups above a class and the kinds below it' },
  { want: 'VOWL', how: 'A standard way of drawing for specialists, where every shape and color has a fixed meaning' }
];
const WORDS: Line[] = [
  { want: 'Class', how: 'A kind of thing, for example “kidney disease”. The classes below it are special kinds of it' },
  { want: 'Thing', how: 'The top of the list. Every class belongs to it' },
  { want: 'Blue dots', how: 'A big one has classes below it, a small pale one has none' },
  { want: 'Orange dot, also under …, +1 group', how: 'The class belongs to several groups, so its name is in several places. What is below it is shown in one place only' },
  { want: 'A crossed-out name', how: 'A retired class. It is kept so that old links still work, and should not be used any more' }
];

const Lines = ({ lines }: { lines: Line[] }) => <dl>{lines.map(({ want, how }) => <div key={want}><dt>{want}</dt><dd>{how}</dd></div>)}</dl>;

export function OutlineTip({ classes, declared, onMore, onClose }: { classes: number; declared: number; onMore: () => void; onClose: () => void }) {
  const what = declared > classes ? `This list shows ${count(classes)} of the ${count(declared)} entries` : `This list has everything: all ${count(classes)} entries`;
  return (
    <div className="oc-first" role="note" data-testid="graph-outline-tip">
      <span>{what} of this file, called classes, each below the group it belongs to. So many cannot be drawn in one readable picture. To draw one part, click a class, then Network or Tree.</span>
      <div>
        <button type="button" onClick={onMore}>How to use it</button>
        <button type="button" onClick={onClose}>Got it</button>
      </div>
    </div>
  );
}

export function OutlineHelp({ mayEdit, onClose }: { mayEdit: boolean; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (box.current?.contains(document.activeElement)) box.current.parentElement?.querySelector('button')?.focus();
      onClose();
    };
    const point = (event: PointerEvent) => {
      if (!box.current?.parentElement?.contains(event.target as Node)) onClose();
    };
    window.addEventListener('keydown', press, true);
    window.addEventListener('pointerdown', point, true);
    return () => {
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('pointerdown', point, true);
    };
  }, [onClose]);

  return (
    <div className="oc-help" ref={box} role="dialog" aria-label="How to use this list" data-testid="graph-outline-help">
      <b>Which view for what</b>
      <Lines lines={VIEWS} />
      <b>How to use this list</b>
      <Lines lines={mayEdit ? [...LOOK.slice(0, -1), EDIT] : LOOK} />
      <b>What the words mean</b>
      <Lines lines={WORDS} />
    </div>
  );
}
