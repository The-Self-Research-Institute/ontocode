import React from 'react';
import type { EntityPreferences } from '../../contexts/EntityPreferencesContext';

export const DefaultAnnotationSettings: React.FC<{
  preferences: EntityPreferences;
  setPreferences: (next: EntityPreferences) => void;
}> = ({ preferences, setPreferences }) => (
      <section className="space-y-3">
        <h4 className="text-sm font-semibold text-gray-800 border-b pb-2">Default Annotations</h4>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={preferences.enableAnnotations}
            onChange={(e) => setPreferences({ ...preferences, enableAnnotations: e.target.checked })}
            className="w-4 h-4 text-purple-600"
          />
          <span>Enable default annotations for new entities</span>
        </label>

        {preferences.enableAnnotations && (
          <div className="ml-6 space-y-2">
            <p className="text-xs text-gray-600 mb-2">Include these annotations:</p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={preferences.defaultAnnotations.label}
                onChange={(e) => setPreferences({
                  ...preferences,
                  defaultAnnotations: { ...preferences.defaultAnnotations, label: e.target.checked }
                })}
                className="w-4 h-4 text-purple-600"
              />
              <span>rdfs:label</span>
              <span className="text-xs text-gray-500">the entity's name</span>
            </label>
            {preferences.defaultAnnotations.label && (
              <label className="ml-6 flex items-center gap-2 text-xs text-gray-600">
                <span>Language tag</span>
                <input
                  id="entity-pref-label-language"
                  type="text"
                  value={preferences.labelLanguage}
                  onChange={(e) => setPreferences({ ...preferences, labelLanguage: e.target.value.trim() })}
                  placeholder="none, e.g. en"
                  className="w-28 px-2 py-1 border border-gray-300 rounded-sm text-sm"
                />
              </label>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={preferences.defaultAnnotations.comment}
                onChange={(e) => setPreferences({
                  ...preferences,
                  defaultAnnotations: { ...preferences.defaultAnnotations, comment: e.target.checked }
                })}
                className="w-4 h-4 text-purple-600"
              />
              <span>rdfs:comment</span>
              <span className="text-xs text-gray-500">asks for a comment when you create</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={preferences.defaultAnnotations.seeAlso}
                onChange={(e) => setPreferences({
                  ...preferences,
                  defaultAnnotations: { ...preferences.defaultAnnotations, seeAlso: e.target.checked }
                })}
                className="w-4 h-4 text-purple-600"
              />
              <span>rdfs:seeAlso</span>
              <span className="text-xs text-gray-500">asks for a link when you create</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={preferences.defaultAnnotations.isDefinedBy}
                onChange={(e) => setPreferences({
                  ...preferences,
                  defaultAnnotations: { ...preferences.defaultAnnotations, isDefinedBy: e.target.checked }
                })}
                className="w-4 h-4 text-purple-600"
              />
              <span>rdfs:isDefinedBy</span>
              <span className="text-xs text-gray-500">points to this ontology's IRI</span>
            </label>
            <p className="text-xs text-gray-600 pt-2">Also record:</p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={preferences.addCreator}
                onChange={(e) => setPreferences({ ...preferences, addCreator: e.target.checked })}
                className="w-4 h-4 text-purple-600"
              />
              <span>Creator</span>
              <span className="text-xs text-gray-500">dcterms:creator, your user name</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={preferences.addCreatedDate}
                onChange={(e) => setPreferences({ ...preferences, addCreatedDate: e.target.checked })}
                className="w-4 h-4 text-purple-600"
              />
              <span>Creation date and time</span>
              <span className="text-xs text-gray-500">dcterms:created</span>
            </label>
          </div>
        )}
      </section>
);
