import React, { useContext } from 'react';
import { count } from '../services/graphLoad';
import { BranchContext } from '../services/useBranchLoading';
import type { OtherName, Ref, Relation } from './classFacts';

interface Mixed { named: Ref[]; anonymous: string[] }

interface ClassView {
  isRetired: boolean;
  replacedBy: Ref[];
  consider: Ref[];
  characteristics: string[];
  definition: string[];
  otherNames: OtherName[];
  superclasses: Ref[];
  relations: [string, Relation['target'][]][];
  conditions: string[];
  comment: string[];
  moduleValues: string[];
  status: string[];
  definedBy: string[];
  equivalent: Mixed;
  disjoint: Mixed;
}

interface Drawing {
  row: (label: string, content: React.ReactNode, show?: boolean) => React.ReactNode;
  refs: (refs: Ref[]) => React.ReactNode;
  texts: (values: string[]) => React.ReactNode;
  links: (values: string[]) => React.ReactNode;
  pills: (values: string[]) => React.ReactNode;
  expressions: (values: string[]) => React.ReactNode;
}

interface ClassRowsProps {
  view: ClassView;
  kinds: Ref[];
  moreKinds: number;
  draw: Drawing;
}

export const ClassRows: React.FC<ClassRowsProps> = ({ view, kinds, moreKinds, draw: { row, refs, texts, links, pills, expressions } }) => {
  const listHoldsAll = useContext(BranchContext)?.listHoldsAll;
  const mixed = ({ named, anonymous }: Mixed) => (
    <>
      {named.length > 0 && refs(named)}
      {anonymous.length > 0 && expressions(anonymous)}
    </>
  );
  return (
    <>
      {view.isRetired && (
        <div style={styles.retired}>Retired (deprecated). It is kept so that old links still work, and should not be used for new work.</div>
      )}
      {row('Use instead', refs(view.replacedBy), view.replacedBy.length > 0)}
      {row('Consider', refs(view.consider), view.consider.length > 0)}
      {row('Charac.', pills(view.characteristics), view.characteristics.length > 0)}
      {row('Definition', texts(view.definition), view.definition.length > 0)}
      {row('Also called', (
        <div style={{ ...styles.list, gap: 2 }}>
          {view.otherNames.map(({ name, kind: how }) => (
            <span key={name}>{name}{how && <span style={styles.soft}> ({how})</span>}</span>
          ))}
        </div>
      ), view.otherNames.length > 0)}
      {row('Superclasses', refs(view.superclasses), view.superclasses.length > 0)}
      {row('Relations', (
        <div style={{ ...styles.list, gap: 6 }}>
          {view.relations.map(([how, targets]) => (
            <div key={how} style={styles.relation}><span>{how}</span>{refs(targets)}</div>
          ))}
          {view.conditions.length > 0 && expressions(view.conditions)}
        </div>
      ), view.relations.length + view.conditions.length > 0)}
      {row('Subclasses', (
        <>
          {refs(kinds)}
          {moreKinds > 0 && <div style={styles.soft}>{kinds.length > 0 ? 'and ' : ''}{count(moreKinds)} more.{listHoldsAll && ' The List shows them all.'}</div>}
        </>
      ), kinds.length + moreKinds > 0)}
      {row('Comment', texts(view.comment), view.comment.length > 0)}
      {row('Module', texts(view.moduleValues), view.moduleValues.length > 0)}
      {row('Status', texts(view.status), view.status.length > 0)}
      {row('Defined by', links(view.definedBy), view.definedBy.length > 0)}
      {row('Equivalent', mixed(view.equivalent), view.equivalent.named.length + view.equivalent.anonymous.length > 0)}
      {row('Disjoint', mixed(view.disjoint), view.disjoint.named.length + view.disjoint.anonymous.length > 0)}
    </>
  );
};

const styles: Record<string, React.CSSProperties> = {
  list: { display: 'flex', flexDirection: 'column' },
  soft: { fontSize: 10.5, color: 'var(--text-secondary, #6b7280)' },
  relation: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 6 },
  retired: {
    fontSize: 12,
    lineHeight: 1.45,
    padding: '6px 8px',
    margin: '2px 0 6px',
    borderRadius: 6,
    background: 'rgba(245, 158, 11, 0.15)',
    color: 'var(--text-primary, #111827)'
  }
};
