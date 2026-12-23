import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import type { SelectableItem } from '../../types';
import { searchEntities, type SearchEntityType } from '../../services/searchApi';
import { useStrikeDeprecated } from '../details/common';
export type DeprecateAxiomKind = 'class' | 'objectProperty' | 'dataProperty';

export interface DeprecateChoices {
  replacedById: string | null;
  note: string;
  removeLinks: boolean;
}

interface DeprecateEntityDialogProps {
  item: SelectableItem | null;
  onClose: () => void;
  projectId?: string;
  searchType?: SearchEntityType;
  draft?: boolean;
  userId?: string;
  initialNote?: string;
  replacedByProperty?: string | null;
  axiomKind?: DeprecateAxiomKind;
  onConfirm?: (choices: DeprecateChoices) => void | Promise<void>;
}

const PROPERTY_NAMES: Record<string, string> = {
  'http://purl.org/dc/terms/isReplacedBy': 'dcterms:isReplacedBy',
  'http://purl.obolibrary.org/obo/IAO_0100001': 'IAO_0100001 (replaced by)',
};

const DeprecateEntityDialog: React.FC<DeprecateEntityDialogProps> = ({
  item,
  onClose,
  projectId,
  searchType,
  draft = false,
  userId,
  initialNote = '',
  replacedByProperty,
  axiomKind,
  onConfirm,
}) => {
  const strike = useStrikeDeprecated();
  const [search, setSearch] = useState('');
  const [replacedBy, setReplacedBy] = useState<SelectableItem | null>(null);
  const [note, setNote] = useState(initialNote);
  const [removeLinks, setRemoveLinks] = useState(false);
  const [matches, setMatches] = useState<SelectableItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSearch('');
    setReplacedBy(null);
    setNote(initialNote);
    setRemoveLinks(false);
  }, [item, initialNote]);

  useEffect(() => {
    const text = search.trim();
    if (!item || !projectId || !searchType || text === '') {
      setMatches([]);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const result = await searchEntities(
          projectId,
          {
            query: text,
            types: [searchType],
            hideDeprecated: true,
            hideBuiltins: true,
            searchIris: false,
            limit: 20,
            userId,
            draft,
          },
          controller.signal,
        );
        const hits = (result.groups[searchType] ?? [])
          .filter((hit) => hit.id !== item.id)
          .slice(0, 8);
        setMatches(hits.map((hit) => ({ id: hit.id, label: hit.label })));
      } catch {
        if (!controller.signal.aborted) setMatches([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, item, projectId, searchType, draft, userId]);

  if (!item) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs">
      <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden border border-gray-200">
        <div className="flex items-center justify-between px-4 py-3 border-b bg-gray-50">
          <h3 className="text-sm font-bold text-gray-800">
            Deprecate “{item.label || item.id}”
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs text-gray-700">
          <p className="text-gray-600">
            The term stays in the ontology with the same IRI and is marked as deprecated.
          </p>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Replaced by (optional)</label>
            {replacedBy ? (
              <div className="flex items-center justify-between px-3 py-2 border border-gray-300 rounded-sm bg-gray-50">
                <span>{replacedBy.label || replacedBy.id}</span>
                <button onClick={() => setReplacedBy(null)} className="text-gray-400 hover:text-gray-600">
                  <X size={14} />
                </button>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Type to find the new term"
                  className="w-full px-3 py-2 border border-gray-300 rounded-sm focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
                {matches.length > 0 && (
                  <div className="border border-gray-200 rounded-sm max-h-40 overflow-y-auto">
                    {matches.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => { setReplacedBy(c); setSearch(''); }}
                        className="w-full px-3 py-1.5 text-left hover:bg-gray-100"
                      >
                        <span className={strike(c.id).trim() || undefined}>{c.label || c.id}</span>
                      </button>
                    ))}
                  </div>
                )}
                {search.trim() !== '' && matches.length === 0 && (
                  <p className="text-gray-500">{searching ? 'Searching…' : 'No matching terms'}</p>
                )}
              </>
            )}
            <p className="text-gray-500">
              {replacedByProperty === undefined
                ? 'Loading setting…'
                : replacedByProperty === null
                  ? 'Could not load the setting.'
                  : <>Saved as <span className="font-semibold">{PROPERTY_NAMES[replacedByProperty] || replacedByProperty}</span>. You can change it in ⚙ Deprecation settings.</>}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Editor note</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Deprecated in release …"
              className="w-full px-3 py-2 border border-gray-300 rounded-sm focus:ring-2 focus:ring-blue-500 outline-hidden"
            />
            <p className="text-gray-500">
              Saved as <span className="font-semibold">IAO_0000116 (editor note)</span>.
            </p>
          </div>

          {axiomKind && (
            <div className="space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={removeLinks}
                  onChange={(e) => setRemoveLinks(e.target.checked)}
                />
                <span>Remove its logical axioms</span>
              </label>
              <p className="text-xs text-gray-500 pl-6">
                Removes its parents, same-as, never-overlap and similar facts. Undo brings them back.
              </p>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 px-4 py-3 bg-gray-50 border-t">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-sm transition-all"
          >
            Cancel
          </button>
          <button
            onClick={async () => {
              if (!onConfirm || saving) return;
              setSaving(true);
              try {
                await onConfirm({ replacedById: replacedBy?.id ?? null, note: note.trim(), removeLinks });
              } finally {
                setSaving(false);
              }
            }}
            disabled={!onConfirm || saving || note.trim() === ''}
            className="px-4 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 disabled:bg-gray-300 disabled:cursor-not-allowed rounded-sm shadow-xs transition-all"
          >
            {saving ? 'Saving…' : 'Deprecate'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeprecateEntityDialog;
