import React, { useState } from 'react';
import { computeEntityIriPreview, type EntityIriPreferences } from '../../utils/entityIri';
import { IriPreviewField } from './IriPreviewField';
import { NewEntityAnnotationFields } from './NewEntityAnnotationFields';
import { useEntityPreferenceValues } from '../../contexts/EntityPreferencesContext';
import { CreateButton } from './CreateButton';
import { isDesktop } from '../../utils/desktop';

interface AddClassDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (name: string, computedIri: string) => void;
  type: 'subclass' | 'sibling';
  parentLabel: string;
  syncMode?: 'private' | 'public';
  /** Ontology base IRI, used to compute the live IRI preview (matches backend's {ontologyIri}#{name} convention). */
  ontologyIri?: string;
  iriPreferences?: EntityIriPreferences;
  /** Every existing class IRI in the ontology, used to block duplicate creation before it reaches the backend. */
  existingIris?: string[];
}

const AddClassDialog: React.FC<AddClassDialogProps> = ({
  isOpen,
  onClose,
  onCreate,
  type,
  parentLabel,
  syncMode = 'private',
  ontologyIri,
  iriPreferences,
  existingIris = [],
}) => {
  const showParent = useEntityPreferenceValues().showParentInDialog;
  const [name, setName] = useState('');
  const [iriOverride, setIriOverride] = useState<string | null>(null);
  const desktop = isDesktop();

  if (!isOpen) return null;

  const { trimmedName, computedIri, isDuplicate, canCreate } = computeEntityIriPreview(
    ontologyIri,
    name,
    existingIris,
    iriPreferences,
    iriOverride,
  );

  const handleClose = () => {
    setName('');
    setIriOverride(null);
    onClose();
  };

  const handleCreate = () => {
    if (canCreate) {
      onCreate(trimmedName, computedIri);
      handleClose();
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleCreate();
    }
  };

  const getTitle = () => {
    return type === 'subclass' ? 'Create New Subclass' : 'Create New Sibling Class';
  };

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && e.button === 0) handleClose();
      }}
    >
      <div className="bg-white rounded-lg shadow-xl p-6 max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
        <h3 className="text-lg font-semibold text-black mb-4">
          {getTitle()}
        </h3>
        <div className="space-y-4 text-sm">
          {showParent && (<div className="bg-amber-50 border border-amber-100 rounded-lg p-3">
            <p className="text-xs uppercase tracking-wide text-amber-700 font-semibold mb-1">
              {type === 'subclass' ? 'Parent class' : 'Sibling of'}
            </p>
            <p className="text-sm font-mono text-amber-900">{parentLabel}</p>
            <p className="text-[11px] text-amber-700 mt-1">
              New classes inherit placement from their parent in the hierarchy.
            </p>
          </div>)}
          <div>
            <label className="font-medium text-black block mb-2">Class Name</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="Enter class name"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-blue-500 focus:border-blue-500 text-black"
              autoFocus
            />
          </div>
          <IriPreviewField
            computedIri={computedIri}
            onChangeIri={setIriOverride}
            isDuplicate={isDuplicate}
            placeholder="(auto-generated from ontology IRI + class name)"
          />
          <NewEntityAnnotationFields iri={computedIri} />
          <p className="text-[11px] text-gray-500">
            Tip: Keep names short and descriptive. You can edit descriptions and relationships after creation.
          </p>
          <div className={`flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium border ${
            !desktop && syncMode === 'public'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-gray-50 border-gray-200 text-gray-600'
          }`}>
            <span className={`inline-block h-2 w-2 rounded-full flex-shrink-0 ${!desktop && syncMode === 'public' ? 'bg-green-500' : 'bg-gray-400'}`} />
            {desktop
              ? 'Local Mode — Changes will be applied to your local ontology.'
              : syncMode === 'public'
              ? 'Public Live — class will be applied to the shared ontology immediately.'
              : 'Private Draft — class will be saved to your draft until you publish.'}
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button
            onClick={handleClose}
            className="px-4 py-2 text-sm bg-gray-200 text-black rounded-md hover:bg-gray-300"
          >
            Cancel
          </button>
          <CreateButton onClick={handleCreate} disabled={!canCreate} />
        </div>
      </div>
    </div>
  );
};

export default AddClassDialog;
