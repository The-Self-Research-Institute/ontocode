import React, { useEffect, useState } from 'react';
import { useEntityPreferenceValues } from '../../contexts/EntityPreferencesContext';
import { stageNewEntityAnnotations } from '../../utils/newEntityAnnotations';

export const NewEntityAnnotationFields: React.FC<{ iri: string }> = ({ iri }) => {
  const preferences = useEntityPreferenceValues();
  const [comment, setComment] = useState('');
  const [seeAlso, setSeeAlso] = useState('');
  const showComment = preferences.enableAnnotations && preferences.defaultAnnotations.comment;
  const showSeeAlso = preferences.enableAnnotations && preferences.defaultAnnotations.seeAlso;

  useEffect(() => {
    stageNewEntityAnnotations({ iri, comment, seeAlso });
  }, [iri, comment, seeAlso]);

  if (!showComment && !showSeeAlso) return null;
  return (
    <div className="space-y-3">
      {showComment && (
        <label className="block text-sm">
          <span className="block font-medium text-gray-700 mb-1">Comment (rdfs:comment)</span>
          <textarea
            id="new-entity-comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            placeholder="Optional"
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
          />
        </label>
      )}
      {showSeeAlso && (
        <label className="block text-sm">
          <span className="block font-medium text-gray-700 mb-1">See also (rdfs:seeAlso)</span>
          <input
            id="new-entity-see-also"
            type="text"
            value={seeAlso}
            onChange={(e) => setSeeAlso(e.target.value)}
            placeholder="Optional link or note"
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
          />
        </label>
      )}
    </div>
  );
};
