import React from 'react';

interface ManchesterSuggestionProps {
  suggestion: string | null;
  onUse: (expression: string) => void;
}

export const ManchesterSuggestion: React.FC<ManchesterSuggestionProps> = ({ suggestion, onUse }) =>
  suggestion ? (
    <span className="basis-full flex flex-wrap items-center gap-2 text-gray-700">
      Did you mean <code className="font-mono bg-white px-1 rounded-sm border border-red-100">{suggestion}</code>?
      <button
        type="button"
        onClick={() => onUse(suggestion)}
        className="px-2 py-0.5 rounded-sm border border-red-200 bg-white text-red-700 hover:bg-red-100"
      >
        Use this
      </button>
    </span>
  ) : null;
