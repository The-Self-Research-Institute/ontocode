import React, { useState } from 'react';
import { computeEntityIriPreview, type EntityIriPreferences } from '../../utils/entityIri';
import { IriPreviewField } from './IriPreviewField';
import { NewEntityAnnotationFields } from './NewEntityAnnotationFields';
import { CreateButton } from './CreateButton';

interface AddDatatypeDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (name: string, computedIri: string) => void;
  /** Ontology base IRI, used to compute the live IRI preview (matches backend's {ontologyIri}#{name} convention). */
  ontologyIri?: string;
  iriPreferences?: EntityIriPreferences;
  /** Every existing datatype IRI, used to block duplicate creation before it reaches the backend. */
  existingIris?: string[];
}

const AddDatatypeDialog: React.FC<AddDatatypeDialogProps> = ({
  isOpen,
  onClose,
  onCreate,
  ontologyIri,
  iriPreferences,
  existingIris = [],
}) => {
  const [name, setName] = useState('');

  if (!isOpen) return null;

  const { trimmedName, computedIri, isDuplicate, canCreate } = computeEntityIriPreview(
    ontologyIri,
    name,
    existingIris,
    iriPreferences,
  );

  const handleCreate = () => {
    if (canCreate) {
      onCreate(trimmedName, computedIri);
      setName('');
      onClose();
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleCreate();
    }
  };

  const handleClose = () => {
    setName('');
    onClose();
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
          Create New Datatype
        </h3>
        <div className="space-y-4 text-sm">
          <div className="bg-red-50 border border-red-100 rounded-lg p-3">
            <p className="text-xs uppercase tracking-wide text-red-700 font-semibold mb-1">
              Custom Datatype
            </p>
            <p className="text-[11px] text-red-700 mt-1">
              Custom datatypes extend XSD datatypes or define data ranges for your ontology.
            </p>
          </div>
          <div>
            <label className="font-medium text-black block mb-2">Datatype Name</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="Enter datatype name"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-blue-500 focus:border-blue-500 text-black"
              autoFocus
            />
          </div>
          <IriPreviewField
            computedIri={computedIri}
            isDuplicate={isDuplicate}
            placeholder="(auto-generated from ontology IRI + datatype name)"
          />
          <NewEntityAnnotationFields iri={computedIri} />
          <p className="text-[11px] text-gray-500">
            Tip: You can define restrictions and data ranges after creating the datatype in the entity editor.
          </p>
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

export default AddDatatypeDialog;
