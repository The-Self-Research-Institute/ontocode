import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Loader2, Edit3 } from 'lucide-react';
import { Panel } from './common';
import datatypeDefinitionService, { DatatypeDefinition } from '../../services/datatypeDefinitionService';
import type { Datatype } from '../../types';
import { DatatypeDefinitionDialog } from '../dialogs';

const DescriptionTab: React.FC<{
  item: Datatype;
  projectId: string;
  onUpdate: (item: Datatype) => void;
  isViewOnly?: boolean;
  onViewOnlyAction?: () => void;
}> = ({ item, projectId, onUpdate, isViewOnly = false, onViewOnlyAction }) => {
  const [definitions, setDefinitions] = useState<DatatypeDefinition[]>([]);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isLoadingDefinitions, setIsLoadingDefinitions] = useState(false);
  const [deletingDefId, setDeletingDefId] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;
    const loadDefinitions = async () => {
      if (!projectId || !item?.id) return;
      setIsLoadingDefinitions(true);
      try {
        const data = await datatypeDefinitionService.listDefinitions(projectId, item.id);
        if (isActive) {
          setDefinitions(data || []);
        }
      } catch (error) {
        console.error('Failed to load datatype definitions:', error);
        if (isActive) {
          setDefinitions([]);
        }
      } finally {
        if (isActive) {
          setIsLoadingDefinitions(false);
        }
      }
    };

    loadDefinitions();
    return () => {
      isActive = false;
    };
  }, [item?.id, projectId]);

  // Auto-reload when a collaborator modifies this datatype's definitions
  useEffect(() => {
    const handleRemoteEdit = (e: Event) => {
      const edit = (e as CustomEvent).detail;
      if (!edit || edit.nodeId !== item?.id) return;
      if (edit.type === "CLASS_MODIFIED" || edit.type === "CLASS_ADDED" || edit.type === "CLASS_DELETED") {
        datatypeDefinitionService.listDefinitions(projectId, item.id)
          .then(data => setDefinitions(data || []))
          .catch(() => {});
      }
    };
    window.addEventListener("remoteEditReceived", handleRemoteEdit);
    return () => window.removeEventListener("remoteEditReceived", handleRemoteEdit);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, projectId]);

  const [editingDef, setEditingDef] = useState<DatatypeDefinition | null>(null);

  const handleAddDefinition = () => {
    if (isViewOnly) { onViewOnlyAction?.(); return; }
    setEditingDef(null);
    setIsAddDialogOpen(true);
  };

  const handleEditDefinition = (def: DatatypeDefinition) => {
    if (isViewOnly) { onViewOnlyAction?.(); return; }
    setEditingDef(def);
    setIsAddDialogOpen(true);
  };

  const handleConfirmDefinition = async (expression: string, type: 'builtin' | 'expression') => {
    try {
      const defType = type === 'builtin' ? 'builtin' :
        expression.includes('[') ? 'restriction' :
          expression.includes('{') ? 'enumeration' :
            expression.includes('or') ? 'union' : 'intersection';

      if (editingDef && editingDef.expression === expression) { setEditingDef(null); return; }
      const newDef = await datatypeDefinitionService.createDefinition(
        projectId,
        item.id,
        expression,
        defType
      );

      const replaced = editingDef;
      if (replaced) {
        await datatypeDefinitionService.deleteDefinition(projectId, replaced.id);
      }
      setDefinitions(prev => [newDef, ...prev.filter(d => d.id !== replaced?.id)]);
      setEditingDef(null);
    } catch (error) {
      console.error('Failed to add datatype definition:', error);
    }
  };

  const handleDeleteDefinition = async (id: string) => {
    if (isViewOnly) { onViewOnlyAction?.(); return; }
    setDeletingDefId(id);
    try {
      await datatypeDefinitionService.deleteDefinition(projectId, id);
      setDefinitions(prev => prev.filter(d => d.id !== id));
    } catch (error) {
      console.error('Failed to delete datatype definition:', error);
    } finally {
      setDeletingDefId(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* Datatype Definitions Panel */}
      <Panel
        title="Datatype Definitions"
        defaultOpen={true}
        themeColor="bg-linear-to-b from-blue-50 to-blue-100 text-blue-800 border-blue-200"
        actions={
          <button
            onClick={handleAddDefinition}
            className="p-1 rounded-sm hover:bg-blue-200 transition-colors"
            title="Add datatype definition"
          >
            <Plus size={14} />
          </button>
        }
      >
        <div className="space-y-2">
          {isLoadingDefinitions ? (
            <div className="text-xs text-gray-500 italic p-2 bg-gray-50 rounded-sm border border-gray-200">
              Loading datatype definitions...
            </div>
          ) : definitions.length === 0 ? (
            <div className="text-xs text-gray-500 italic p-2 bg-gray-50 rounded-sm border border-gray-200">
              No datatype definitions. Click + to add a restriction, enumeration, or range.
            </div>
          ) : (
            definitions.map(def => (
              <div key={def.id} className={`flex items-center justify-between p-2 bg-white border border-gray-200 rounded-sm text-xs hover:bg-gray-50 transition-opacity duration-300 ${deletingDefId === def.id ? 'opacity-40' : ''}`}>
                <div className="flex-1">
                  <div className="font-mono text-gray-800">{def.expression}</div>
                  <div className="text-[10px] text-gray-500 mt-1">{def.definitionType}</div>
                </div>
                <button
                  onClick={() => handleEditDefinition(def)}
                  className="p-1 rounded-sm hover:bg-blue-100 text-blue-700 transition-colors ml-2"
                  title="Edit definition"
                >
                  <Edit3 size={12} />
                </button>
                <button
                  onClick={() => handleDeleteDefinition(def.id)}
                  className="p-1 rounded-sm hover:bg-red-100 text-red-600 transition-colors ml-2"
                  title="Delete definition"
                  disabled={deletingDefId === def.id}
                >
                  {deletingDefId === def.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                </button>
              </div>
            ))
          )}
        </div>
      </Panel>

      {/* Add Definition Dialog */}
      <DatatypeDefinitionDialog
        key={editingDef?.id ?? 'new'}
        isOpen={isAddDialogOpen}
        initialExpression={editingDef?.expression}
        onClose={() => { setIsAddDialogOpen(false); setEditingDef(null); }}
        onConfirm={handleConfirmDefinition}
      />
    </div>
  );
};

export default DescriptionTab;
