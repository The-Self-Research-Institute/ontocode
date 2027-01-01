import type { ClassHierarchyContextAction } from '../components/ClassHierarchyPanel';

export const outlineActions = (canOpen: boolean, canEdit: boolean): ClassHierarchyContextAction[] => [
  ...(canOpen ? [{ id: 'open', label: 'Go to Entity' }] : []),
  { id: 'details', label: 'View Properties' },
  { id: 'navigator', label: 'Hierarchy Navigator' },
  { id: 'focus', label: 'Focus in the drawing' },
  ...(canEdit ? [
    { id: 'add-subclass', label: 'Add subclass…', separatorBefore: true },
    { id: 'rename', label: 'Rename… (F2)' },
    { id: 'delete', label: 'Delete… (Del)', destructive: true }
  ] : [])
];
