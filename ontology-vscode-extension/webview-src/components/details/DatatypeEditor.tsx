import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Loader2, Search, Edit3 } from 'lucide-react';
import { Panel, AnnotationsDisplay, CollaboratorPresenceBar, useStrikeDeprecated } from './common';
import apiClient from '../../services/apiClient';
import { withDraftScope } from '../../utils/draftScope';
import datatypeDefinitionService, { DatatypeDefinition } from '../../services/datatypeDefinitionService';
import type { Datatype} from '../../types';
import ontologyMutationService from '../../services/ontologyMutationService';
import { notificationService } from '../../services/notificationService';
import DescriptionTab from './DatatypeDescriptionTab';
import { IRIEditorDialog } from '../dialogs';
import { useCollaboration } from '../../contexts/CollaborationContext';
interface UsageItem {
  type: string;
  subject: string;
  subjectLabel?: string;
  predicate?: string;
  object?: string;
  context?: string;
  predicateLabel?: string;
  value?: string;
}

const UsageTab: React.FC<{
  datatypeIri: string;
  projectId: string;
  label: string;
}> = ({ datatypeIri, projectId, label }) => {
  const [loading, setLoading] = useState(true);
  const [usages, setUsages] = useState<UsageItem[]>([]);
  const [filter, setFilter] = useState('');
  const strike = useStrikeDeprecated();
  const [showTypes, setShowTypes] = useState({
    range: true,
    restriction: true
  });

  useEffect(() => {
    loadUsages();
  }, [datatypeIri, projectId]);

  const loadUsages = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get<any>(withDraftScope(`/api/ontology/datatypes/usage/${projectId}?datatypeIri=${encodeURIComponent(datatypeIri)}`));
      const usageData = response?.data?.data || response?.data || response || [];
      setUsages(Array.isArray(usageData) ? usageData : []);
    } catch (error) {
      console.error('Failed to load usage data:', error);
      setUsages([]);
    } finally {
      setLoading(false);
    }
  };

  const filteredUsages = usages.filter(u =>
    (u.subjectLabel || u.subject || '').toLowerCase().includes(filter.toLowerCase()) &&
    showTypes[u.type as keyof typeof showTypes] !== false
  );

  const usagesByType = {
    range: filteredUsages.filter(u => u.type === 'range'),
    restriction: filteredUsages.filter(u => u.type === 'restriction')
  };

  if (loading) {
    return <div className="p-4 text-sm text-gray-500">Loading usage information...</div>;
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-2 border-b border-gray-200 space-y-2">
        <div className="text-xs text-gray-600">
          Found <span className="font-bold text-red-600">{usages.length}</span> uses of <span className="font-semibold">{label}</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex-1 relative">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Filter usages..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="w-full pl-7 pr-2 py-1 text-xs rounded-sm focus:outline-hidden theme-input"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.range} onChange={(e) => setShowTypes({...showTypes, range: e.target.checked})} className="w-3 h-3" />
            <span>ranges ({usagesByType.range.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.restriction} onChange={(e) => setShowTypes({...showTypes, restriction: e.target.checked})} className="w-3 h-3" />
            <span>restrictions ({usagesByType.restriction.length})</span>
          </label>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {filteredUsages.length === 0 ? (
          <div className="text-xs text-gray-500 p-4 text-center">
            No usages found for this datatype
          </div>
        ) : (
          <div className="space-y-1">
            {filteredUsages.map((usage, idx) => (
              <div key={idx} className="bg-white border border-gray-200 rounded-sm p-2 text-xs hover:bg-gray-50">
                <div className={'font-semibold text-gray-800' + strike(usage.subject)}>{usage.subjectLabel || usage.subject}</div>
                <div className="text-gray-500 text-[11px] font-mono mt-1">{usage.type}</div>
                {usage.type === 'annotation' ? (
                  <div className="text-gray-600 text-[11px] mt-1"><span className={strike(datatypeIri).trim() || undefined}>{usage.subjectLabel || label}</span> {usage.predicateLabel || usage.predicate} "{usage.value}"</div>
                ) : usage.context && <div className="text-gray-600 text-[11px] mt-1">{usage.context}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const DatatypeEditor: React.FC<{
  item: Datatype;
  //onUpdate: (updatedItem: Datatype) => void;
 onUpdate: (updatedItem: Datatype, markUnsaved?: boolean, previousId?: string) => void;
  onAddAnnotation: () => void;
  onEditAnnotation: (propertyIri: string, currentValue: string) => void;
  onDeleteAnnotation: (key: string) => void;
  activeTheme?: string;
  projectId: string;
  userId?: string;
  username?: string;
  isViewOnly?: boolean;
  onViewOnlyAction?: () => void;
  existingIris?: string[];
}> = ({
    item,
    onUpdate,
    onAddAnnotation,
    onEditAnnotation,
    onDeleteAnnotation,
    activeTheme,
    projectId,
    isViewOnly = false,
    onViewOnlyAction,
    userId,
    username,
    existingIris = [],
}) => {
  const [activeTab, setActiveTab] = useState<'annotations' | 'description' | 'usage'>('description');
  const [loadingDetails, setLoadingDetails] = useState(false);
const [isIRIEditorOpen, setIsIRIEditorOpen] = useState(false);
  const annotationCount = Object.keys(item.annotations || {}).length;
  const collaboration = useCollaboration();

  // Hold a lock on this entity for as long as the IRI/label editor is open — see
  // ClassEditor.tsx for the reasoning (this pattern is shared across all detail editors).
  useEffect(() => {
    if (!isIRIEditorOpen) return;

    collaboration.requestLock(item.id);
    const refreshInterval = setInterval(() => {
      collaboration.requestLock(item.id);
    }, 15000);

    return () => {
      clearInterval(refreshInterval);
      collaboration.releaseLock(item.id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isIRIEditorOpen, item.id]);

  const openIRIEditor = () => {
    const existingLock = collaboration.state.locks.get(item.id);
    const myUserId = userId || username;
    if (existingLock && existingLock.userId !== myUserId && existingLock.expiresAt > Date.now()) {
      notificationService.warning("Locked", `${existingLock.username} is currently editing this — try again shortly.`);
      return;
    }
    setIsIRIEditorOpen(true);
  };
  
const handleSaveIRI = async (newIRI: string, newLabel: string) => {
  try {
    const iriChanged = newIRI !== item.id;
    const labelChanged = newLabel !== item.label;
    const targetIri = iriChanged ? newIRI : item.id;
const previousId = item.id;
    if (iriChanged) {
      await ontologyMutationService.renameEntity(
        projectId, item.id, newIRI,
        userId || "anonymous", username || "Anonymous",
      );
    }
    if (iriChanged || labelChanged) {
      await ontologyMutationService.updateClassLabel(projectId, targetIri, newLabel, userId, username);
    }
    if (iriChanged || labelChanged) {
      const updatedItem = { ...item, id: newIRI, iri: newIRI, label: newLabel };
      onUpdate(updatedItem as Datatype, true, iriChanged ? previousId : undefined);
    }
  } catch (error) {
    console.error("Failed to update datatype:", error);
    notificationService.error("Rename Failed", error instanceof Error ? error.message : "Failed to rename entity.");
  }
};
  return (
    <div className="flex flex-col h-full bg-white">
      {loadingDetails && (
        <div className="absolute top-0 left-0 right-0 bg-red-100 text-xs text-gray-700 px-3 py-1 z-10 flex items-center justify-center">
          <div className="animate-spin mr-2 h-3 w-3 border-2 border-red-600 border-t-transparent rounded-full"></div>
          Loading datatype details...
        </div>
      )}

      {/* Header with IRI */}
      <div className="bg-gray-100 border-b border-gray-200 p-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 overflow-hidden">
          <div className="bg-red-200 text-red-800 p-1 rounded-sm text-xs font-bold">D</div>
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-sm truncate">{item.label}</span>
            <span className="text-xs text-gray-500 truncate font-mono">{item.id}</span>
          </div>
        </div>
        <button
          onClick={isViewOnly ? () => onViewOnlyAction?.() : openIRIEditor}
          className="p-1.5 hover:bg-gray-200 rounded-sm text-gray-600 hover:text-purple-600 shrink-0"
          title={isViewOnly ? "View-only: upgrade to edit" : "Edit IRI and Label"}
        >
          <Edit3 size={16} />
        </button>
      </div>
      <CollaboratorPresenceBar entityId={item.id} />

      {/* Tabs */}
      <div className="flex border-b border-gray-200 bg-gray-50 shrink-0">
        <button
          onClick={() => setActiveTab('annotations')}
          className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors ${activeTab === 'annotations' ? 'border-red-600 text-red-700 bg-white' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-100'}`}
        >
          Annotations ({annotationCount})
        </button>
        <button
          onClick={() => setActiveTab('description')}
          className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors ${activeTab === 'description' ? 'border-red-600 text-red-700 bg-white' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-100'}`}
        >
          Description
        </button>
        <button
          onClick={() => setActiveTab('usage')}
          className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors ${activeTab === 'usage' ? 'border-red-600 text-red-700 bg-white' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-100'}`}
        >
          Usage
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto bg-gray-50 p-3 min-h-0">
        {activeTab === 'usage' && (
          <UsageTab datatypeIri={item.id} projectId={projectId} label={item.label} />
        )}

        {activeTab === 'annotations' && (
          <Panel
            title="Annotations"
            defaultOpen={true}
            themeColor="bg-linear-to-b from-gray-50 to-gray-100 text-gray-800 border-gray-200"
            actions={
              <button
                onClick={isViewOnly ? () => onViewOnlyAction?.() : onAddAnnotation}
                className="p-1 rounded-sm hover:bg-gray-200 transition-colors"
                title={isViewOnly ? "View-only: upgrade to edit" : "Add annotation"}
              >
                <Plus size={14} />
              </button>
            }
          >
            <AnnotationsDisplay annotations={item.annotations || {}} onDelete={onDeleteAnnotation} onEdit={onEditAnnotation} isViewOnly={isViewOnly} onViewOnlyAction={onViewOnlyAction} />
          </Panel>
        )}

        {activeTab === 'description' && (
          <DescriptionTab item={item} projectId={projectId} onUpdate={onUpdate} isViewOnly={isViewOnly} onViewOnlyAction={onViewOnlyAction} />
        )}
      </div>
                  <IRIEditorDialog
                isOpen={isIRIEditorOpen}
                onClose={() => setIsIRIEditorOpen(false)}
                currentIRI={item.id}
                currentLabel={item.label}
               entityType="Datatype"
                onSave={handleSaveIRI}
                existingIris={existingIris}
            />
    </div>
  );
};

export default DatatypeEditor;
