import React from 'react';
import { ArrowDown, ArrowUp, Equal, Users } from 'lucide-react';

export const QUERY_TYPES = [
  { id: 'directSuperclasses', label: 'Direct superclasses', icon: ArrowUp, description: 'Immediate parent classes' },
  { id: 'superclasses', label: 'Superclasses', icon: ArrowUp, description: 'All ancestor classes' },
  { id: 'equivalentClasses', label: 'Equivalent classes', icon: Equal, description: 'Logically equivalent classes' },
  { id: 'directSubclasses', label: 'Direct subclasses', icon: ArrowDown, description: 'Immediate child classes' },
  { id: 'subclasses', label: 'Subclasses', icon: ArrowDown, description: 'All descendant classes' },
  { id: 'instances', label: 'Instances', icon: Users, description: 'All individuals of this class' },
  { id: 'directInstances', label: 'Direct instances', icon: Users, description: 'Direct individuals (not inherited)' },
];

interface DLQueryTypePickerProps {
  selected: string[];
  onToggle: (typeId: string) => void;
}

export const DLQueryTypePicker: React.FC<DLQueryTypePickerProps> = ({ selected, onToggle }) => (
  <div className="p-3 border-b border-gray-100 max-lg:mb-3 max-lg:rounded-lg max-lg:border bg-white">
    <h3 className="text-xs font-semibold text-gray-700 uppercase tracking-wide mb-2">Query For</h3>
    <div className="grid gap-y-1 max-lg:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
      {QUERY_TYPES.map(type => (
        <label
          key={type.id}
          className="flex items-center gap-2 p-1.5 rounded-sm hover:bg-gray-50 cursor-pointer group"
          title={type.description}
        >
          <input
            type="checkbox"
            checked={selected.includes(type.id)}
            onChange={() => onToggle(type.id)}
            className="rounded-sm text-purple-600 focus:ring-purple-500"
          />
          <type.icon size={14} className="text-gray-400 group-hover:text-purple-500" />
          <span className="text-xs text-gray-700">{type.label}</span>
        </label>
      ))}
    </div>
  </div>
);
