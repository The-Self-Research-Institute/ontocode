import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { SWRL_BUILTINS } from './builtinCatalog';

type BuiltIn = (typeof SWRL_BUILTINS)[number]['builtIns'][number];

type BuiltInReferenceProps = {
  expanded: string | null;
  onExpand: (category: string | null) => void;
  isEditing: boolean;
  onInsert: (signature: string) => void;
};

function WrapAtSpaces({ text }: { text: string }) {
  return <>{text.split(' ').map((part, i) => <React.Fragment key={i}>{i > 0 && ' '}<span className="whitespace-nowrap">{part}</span></React.Fragment>)}</>;
}

function StatusLabel({ status, isEditing }: { status: BuiltIn['status']; isEditing: boolean }) {
  if (status === 'unavailable') return <span className="text-xs text-red-600">Not available</span>;
  if (status === 'caution') return <span className="text-xs text-amber-600">Works with limits</span>;
  return isEditing ? <span className="text-xs text-gray-400">Click to insert</span> : null;
}

function BuiltInEntry({ builtin, isEditing, onInsert }: { builtin: BuiltIn; isEditing: boolean; onInsert: (signature: string) => void }) {
  const unavailable = builtin.status === 'unavailable';
  return (
    <div
      onClick={() => {
        if (isEditing && !unavailable) onInsert(builtin.signature);
      }}
      className={`p-3 transition-colors ${unavailable ? 'opacity-60 cursor-not-allowed' : `hover:bg-purple-50 ${isEditing ? 'cursor-pointer' : 'cursor-default'}`}`}
      data-testid={`builtin-${builtin.fullName}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1">
        <code className="text-sm font-mono bg-purple-100 text-purple-800 px-2 py-0.5 rounded-sm border border-purple-200">{builtin.fullName}</code>
        <StatusLabel status={builtin.status} isEditing={isEditing} />
      </div>
      <p className="text-xs text-gray-600 mb-1">{builtin.description}</p>
      {builtin.note && <p className="text-xs text-amber-700 mb-1">{builtin.note}</p>}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-xs font-mono text-gray-500 bg-gray-100 px-2 py-0.5 rounded-sm"><WrapAtSpaces text={builtin.signature} /></span>
        {builtin.example && (
          <span className="text-xs text-gray-400">Ex: <code className="bg-gray-50 px-1 rounded-sm"><WrapAtSpaces text={builtin.example} /></code></span>
        )}
      </div>
    </div>
  );
}

export function BuiltInReference({ expanded, onExpand, isEditing, onInsert }: BuiltInReferenceProps) {
  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-3">
      <div className="text-sm text-gray-600 mb-4">
        <p>Functions you can use in rules and queries. Click one to insert it into your rule. Functions marked "Not available" are listed so you know they exist, but the rule engine cannot run them.</p>
      </div>
      {SWRL_BUILTINS.map(category => {
        const open = expanded === category.name;
        return (
          <div key={category.name} className="border border-gray-200 rounded-lg overflow-hidden">
            <button
              onClick={() => onExpand(open ? null : category.name)}
              className="w-full flex items-center justify-between px-3 py-3 bg-gray-50 hover:bg-gray-100 text-left transition-colors"
            >
              <div>
                <span className="font-semibold text-gray-800">{category.name}</span>
                <span className="text-xs text-purple-600 ml-2 font-mono">{category.prefix}:</span>
              </div>
              {open ? <ChevronDown size={16} className="shrink-0" /> : <ChevronRight size={16} className="shrink-0" />}
            </button>
            {open && (
              <div className="divide-y divide-gray-100 max-h-96 overflow-y-auto bg-white">
                {category.builtIns.map(builtin => (
                  <BuiltInEntry key={builtin.name} builtin={builtin} isEditing={isEditing} onInsert={onInsert} />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
