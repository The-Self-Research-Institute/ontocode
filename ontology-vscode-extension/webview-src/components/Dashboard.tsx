import { localStorage, sessionStorage } from "../utils/appStorage";
import { appPath, isScopedDemo } from "../config/demoPrefix";
import { formatSkippedImports, formatUpdatedImports, type SkippedImport, type UpdatedImport } from "../utils/importWarnings";
import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from "react";
import { scrollToEntityDetails } from "../utils/scrollToEntityDetails";
import { clearGraphShareLink, GRAPH_SHARE_LINK_EVENT, peekGraphShareLink } from "../utils/graphShareLink";
import {
  ChevronRight,
  ChevronDown,
  Settings,
  Search,
  FileText,
  Eye,
  Database,
  Tag,
  Share2,
  List,
  ListOrdered,
  Code,
  Loader2,
  Package,
  Check,
  Trash2,
  PlusCircle,
  User,
  Type,
  GitBranch,
  Binary,
  LogOut,
  Play,
  Square,
  DatabaseZap,
  Upload,
  Sparkles,
  Clock,
  Users,
  Download,
  AlertCircle,
  Puzzle,
  Zap,
  BookOpen,
  Brain,
  Network,
  GitMerge,
  GitPullRequest,
  Palette,
  Edit2,
  Plus,
  Globe,
  Link as LinkIcon,
  Hash,
  X,
  FileCode,
  Info,
  Crown,
  Rocket,
  Bug,
  FolderOpen,
  LayoutDashboard,
  AlertTriangle,
  Monitor,
  Scale,
  EyeOff,
  FileSpreadsheet,
} from "lucide-react";
import apiClient, { ApiError, getBaseUrl } from "../services/apiClient";
import { isDemoBuild } from "../config/deploymentConfig";
import { pickDemoTab } from "../utils/demoTab";

const showFileLoadingToasts = () => !isDemoBuild() || window.parent === window;
import ontologyMutationService from "../services/ontologyMutationService";
import expressionService, { isManchesterClassExpression, isSimpleOntologyIri } from "../services/expressionService";
import { useOntologyUndoRedo, type UndoMenu } from "../hooks/useOntologyUndoRedo";
import UndoRunControls from "./UndoRunControls";
import UndoEditMenuItems from "./UndoEditMenuItems";
import { draftTrackingService } from "../services/draftTrackingService";
import { userPreferencesService } from "../services/userPreferencesService";
import { notificationService } from "../services/notificationService";
import { syncService } from "../services/syncService";
import type {
  TreeNode,
  Property,
  Individual,
  OntologyMetadata,
  SelectableItem,
  AnnotationProperty,
  Datatype,
} from "../types";
import { useAuth } from "../custom-hook/useAuth";
import { isDesktop, warmOntologyInMemory, ensureDesktopFusekiSync, scheduleSilentDesktopFusekiSync, waitForDesktopOwlApiReady, isOwlApiWarmingResponse, getOntologyListWithRetry, isDesktopFusekiSyncPending } from "../utils/desktop";
import { cancelOntologyExport } from "../services/exportService";
import { warnAboutRulesInExport } from "../services/exportRulesWarning";
import { adviceAfterSlowFailure, adviceBeforeRun } from "../utils/slowReasonerAdvice";
import { pickFileToOpen, starterOntology } from "../utils/editorEntryFile";
import { recordCitationOnServer } from "../utils/citationServer";
import { metadataStillSettling, retryUntilSettled } from "../utils/metadataSettling";
import {
  cancelReasonerSnapshots,
  invalidateReasonerSnapshots,
  peekReasonerSnapshot,
  ReasonerSnapshotError,
  type ReasonerSnapshot,
} from "../services/reasonerSnapshot";
import {
  inferredChildrenFromSnapshot,
  snapshotClassTree,
  snapshotDataPropertyTree,
  snapshotInconsistencyMessage,
  snapshotInferredAxioms,
  snapshotInferredAxiomsTotal,
  snapshotObjectPropertyTree,
  snapshotToConsistencyResult,
  snapshotToReasonerResults,
  watchReasonerSnapshotInvalidation,
  withReasonerSnapshot,
} from "../services/reasonerSnapshotUse";
import { createAutoSyncSettleTimer, type AutoSyncSettleTimer } from "../services/reasonerAutoSync";
import { pageReasonerSnapshotScope } from "../services/reasonerSnapshotScope";
import {
  anySignal,
  dlQueryJobUrl,
  isReasoningJobCancelled,
  ReasoningJobFailedError,
  reasonerJobUrl,
  ReasoningJobTimeoutError,
  waitForReasoningJob,
} from "../services/reasoningJobWait";
import { readerUserId, resolveMutationActor } from "../utils/mutationActor";
import { affectedLists, announceMutationApplied, subscribeCommittedChange, type EntityList } from "../utils/committedChange";
import { isDraftScopeActive, withDraftScope, withDraftAndUser, draftBodyFields, draftControlsVisible } from "../utils/draftScope";
import { isBuiltInPrefix } from "../utils/builtInPrefixes";
import { invertedPropertyEdit, namedDatatypeIri } from "../utils/propertyDescriptionEdits";
import {
  searchEntities,
  buildSearchKey,
  hitIdsOf,
  ancestorLevels,
  loadAncestorLevels,
  pathToNode,
  SEARCH_TYPE_BY_TAB,
  TAB_BY_SEARCH_TYPE,
  type EntitySearchAncestor,
  type FlatHit,
} from "../services/searchApi";
import GlobalSearchDialog from "./GlobalSearchDialog";
import TopBarSearchField from "./TopBarSearchField";
import { COLLABORATION_NAVIGATE_EVENT, resolveEntitiesTab, type CollaborationNavigateDetail } from "../utils/collaborationNavigation";
import codeViewCacheService from "../services/codeViewCacheService";
import { IMPORT_SETTLE_POLLS, isPostCompletionProgress, isProjectStatusCompleted } from "../utils/importProgress";
import { formatQueueWait, importStageLabel, sanitizeImportMessage } from "../utils/importStatusText";
import { safeHref } from "../utils/safeUrl";
import { extractDeclarationCountsPatch } from "./dashboard-parts/dashboardUtils";
import { toFriendlyErrorMessage } from "./codeAssistantPanelHelpers";
import { normalizeRole, parseWorkspaceRole, isWorkspaceViewerRole } from "../utils/roles";
import {
  validateJsonLdSyntax,
  buildZoteroCitationNode,
  insertCitationNodeIntoJsonLd,
  removeCitationNodeFromJsonLd,
  findGraphInsertionIndex,
  DEFAULT_JSONLD_CONTEXT,
} from "../utils/jsonLdCitation";
import { useCollaboration } from "../contexts/CollaborationContext";
import { useTheme } from "../contexts/ThemeContext";
import { useSubscription } from "../hooks/useSubscription";
import { useProjectDraftSettings } from "../hooks/useProjectDraftSettings";
import EntityHierarchy from "./EntityHierarchy";
import { Panel, AxiomRow } from "./details/common";
import { ProjectSelector } from "./ProjectSelector";
import CollaborationPanel, { CollaborationPanelRef } from "./CollaborationPanel";
import HistoryPanel from "./HistoryPanel";
import ToastNotification from "./ToastNotification";
import { CollaborativeCursors } from "./CollaborativeCursor";
import ShareDialog from "./ShareDialog";
import MergeWizard from "./MergeWizard";
import { openFeedbackPage } from "../utils/feedback";
import { useProjectRecovery } from "../hooks/useCodeAssistantRecovery";
import { UserGuideModal } from "./UserGuideModal";
import { OpenSourceLicensesModal } from "./OpenSourceLicensesModal";
import ThemeSettings from "./ThemeSettings";
import { QueueStatusIndicator, GlobalQueueStats } from "./QueueStatusIndicator";
import {
  ClassSelectorDialog,
  CreateIndividualModal,
  AddAnnotationDialog,
  AddClassDialog,
  AddObjectPropertyDialog,
  ClassExpressionDialog,
  PropertyExpressionDialog,
  IndividualSelectorDialog,
  ObjectPropertyExpressionDialog,
  AddDatatypeDialog,
  PropertyAssertionDialog,
  KeyboardShortcutsDialog,
  EntityPreferencesDialog,
  AnnotationPropertyDomainDialog,
  AnnotationPropertyRangeDialog,
  AnnotationPropertySuperpropertyDialog,
  DataPropertyRangeDialog,
  TabType,
  GCIEditorDialog,
  AddImportDialog,
  EditOntologyIRIDialog,
  EditEntityIRIDialog,
  DeprecateEntityDialog,
} from "./dialogs";
import { useDebouncedVisible } from "../hooks/useDebouncedVisible";
import { usePullPending } from "../hooks/usePullPending";
import { TabCountBadge } from "./dashboard-parts/TabCountBadge";
import { useEntityPreferences } from "../contexts/EntityPreferencesContext";
import { CodeHighlighter, type CodeHighlighterHandle } from "./CodeHighlighter";
import { useAskAiCodeViewSync } from "./dashboard-parts/hooks/useAskAiCodeViewSync";
import {
  entityDetailsUrl,
  entityKindOf,
  isEditingFormField,
  mergeFreshDetails,
  unwrapDetails,
} from "./dashboard-parts/entityRefresh";
import { searchScopeNoteFor } from "./codeSearch";
import { isSaveDisabledInDraft } from "./dashboard-parts/draftSave";
import { discardDraftMessage, runDraftDiscard } from "./dashboard-parts/discardDraft";
import { useResizablePanelWidth } from "./dashboard-parts/hooks/useResizablePanelWidth";
import { CodeViewAskAiSidebar, CodeViewAskAiStatus, CodeViewAskAiToggle } from "./dashboard-parts/CodeViewAskAiSidebar";
import CodeViewLoadingNotice from "./CodeViewLoadingNotice";
import { CodeAssistantLabelOverlayProvider } from "./CodeAssistantLabelOverlayContext";
import { assistantKeyBridge, getStoredShowLabelOverlay, setStoredShowLabelOverlay } from "../services/LlmInsightsService";
import { userScopedKey } from "../utils/userScopedKey";
import { isTrustedMessage } from '../utils/trustedMessage';
import { useCodeViewDownload } from "./dashboard-parts/hooks/useCodeViewDownload";
import { OpenFileDialog } from "./dashboard-parts/OpenFileDialog";
import {
  CODE_VIEW_PAGE_LINES,
  CODE_VIEW_STREAMING_FORMATS,
  getCodeViewEditableCeiling,
  requestCodeViewPage,
  toCodeViewPage,
  type CodeViewPageWindow,
} from "./dashboard-parts/codeViewPaging";
import { lintOntologyContent, type LintIssue } from "../utils/ontologyLinter";
import { buildEntityIri, isBulkChangeIri, labelForNewEntity } from "../utils/entityIri";
import { configureNewEntityAnnotations } from "../utils/newEntityAnnotations";
import { requestChangeAssistantTab } from "../utils/changeAssistantNav";
import { keepPendingChildren } from "../utils/treeChildren";
import { useCommittedChangeRefresh } from "../hooks/useCommittedChangeRefresh";
import { useUnsavedOnHeaderWrite } from "../hooks/useUnsavedOnHeaderWrite";
import { useUnsavedFromWorkingCopy } from "../hooks/useUnsavedFromWorkingCopy";
import { hasUnsavedWork } from "../utils/hasUnsavedWork";
import { useViewOnlyBlockedPrompt } from "../hooks/useViewOnlyBlockedPrompt";
import { DRAFT_COPY_MAX_MISSING, DRAFT_COPY_MAX_WAIT_MS, ROLLBACK_REFRESH_DELAY_MS } from "../utils/refreshTiming";
import { useLastCallTimer } from "../hooks/useLastCallTimer";
import { PluginMarketplace } from "./PluginMarketplace";
import { pluginLoader } from "../services/pluginLoader";
import { checkForPluginUpdates, clearPluginUpdateCache } from "../services/pluginUpdateChecker";
import DLQueryPanel from "./DLQueryPanel";
import CitationPickerDialog from "./CitationPickerDialog";
import ManualCitationDialog from "./ManualCitationDialog";
import {
  LoadingDialog,
  SectionLoadingBar,
  ReasonerExplanationModal,
  ReasonerSettingsDialog,
  PluginPlaceholder,
  ConfirmDialog,
  DeleteClassDialog,
  DuplicateFileDialog,
  SaveErrorDialog,
  LintProblemsPanel,
  DetailsPanel,
  type TopLevelClass,
  type FileInfo,
  findParentNode,
  DATATYPE_IRI_MAP,
  normalizeReasonerType,
  pollErrorMessage,
  extractResponseData,
  normalizePrefixMappings,
  normalizeOntologyAnnotations,
  mapAnnotationProperty,
  buildAnnotationPropertyHierarchy,
  STANDARD_ANNOTATION_PROPERTIES,
  mergeAnnotationProperties,
  combineReasonerResults,
  showNotification, ResizableAside,
} from "./dashboard-parts";
import { OntoCodeLogo } from "./OntoCodeLogo";
import ReleaseNotesModal from "./ReleaseNotesModal";
import DraftCopyModal from "./dialogs/DraftCopyModal";
import ImportIriDialog from "./dialogs/ImportIriDialog";
import { ImportBadge, badgeFromAddResult, classifyImportInput } from "../utils/importIri";
import SyncModeControls from "./topbar/SyncModeControls";
import { serverReason } from "../utils/serverReason";
import {
  annotationLiteralsOf, literalDatatype, literalMutationFields, replaceLiteral, sameLanguage, withoutLiteral, type AnnotationLiteral,
} from "../utils/annotationLiterals";
import PRsModal from "./PRsModal";
import DraftPRPanel from "./DraftPRPanel";
import HealthReport from "./healthReport/HealthReport";
import { sendNativeNotification } from "../utils/nativeNotification";
import { DEFAULT_REPLACED_BY, deprecationNote, deprecationSettingsUrl } from "../utils/deprecationRelease";
import DeprecateResultDialog, { type DeprecatedKind } from "./dialogs/DeprecateResultDialog";
import RevertPrDialog from "./RevertPrDialog";
import PullPreviewDialog from "./PullPreviewDialog";

const DRAFT_SAVE_DISABLED_HINT =
  "Save is off in draft mode. Your edits are kept in your draft; raise a pull request to publish them.";

const TopMenuBar = ({
  fileList,
  myFiles,
  sharedFiles,
  activeFileName,
  currentProjectId,
  onShareFile,
  onSave,
  onSwitchFile,
  hasUnsavedChanges,
  isSaving,
  draftCount,
  saveDisabledInDraft,
  conflictStatus,
  onOpenDialog,
  onOpenPluginMarketplace,
  hasPluginUpdates,
  onOpenHistory,
  onReportBug,
  onRequestFeature,
  onOpenUserGuide,
  onOpenReleaseNotes,
  onOpenLicenses,
  onOpenMergeWizard,
  syncMode,
  onToggleSyncMode,
  requireDraftForMembers,
  isProjectOwner,
  isProjectShared,
  isDraftEditorRole,
  isViewerRole,
  autoDraftStatus,
  onToggleRequireDraftForMembers,
  onSwitchToDraftMode,
  isReasonerRunning,
  isReasonerLoading,
  isReasonerSynced,
  selectedReasoner,
  onStartReasoner,
  onStopReasoner,
  onToggleReasonerSync,
  onSelectReasoner,
  onCheckConsistency,
  onExplainInconsistency,
  onOpenReasonerSettings,
  onClearReasonerCache,
  isConsistencyLoading,
  onGoToProjectDashboard,
  onGoToWorkspace,
  onOpenThemeSettings,
  subscription,
  onExportProAction,
  isViewOnly,
  hierarchyDisplayMode,
  onHierarchyDisplayModeChange,
  hierarchyImportsScope,
  onHierarchyImportsScopeChange,
  hierarchyAnnotationProperties,
  hierarchyAnnotationPropIri,
  onHierarchyAnnotationPropChange,
  hierarchyCustomTemplate,
  onHierarchyCustomTemplateChange,
  undoMenu,
  onOpenSearch,
}: {
  fileList: FileInfo[];
  myFiles: FileInfo[];
  sharedFiles: FileInfo[];
    activeFileName?: string | null; 
  currentProjectId: string | null;
  onShareFile: (fileId: string) => void;
  onSave: () => Promise<void>;
  onSwitchFile: (projectId: string) => void;
  hasUnsavedChanges: boolean;
  isSaving: boolean;
  draftCount?: number;
  saveDisabledInDraft?: boolean;
  conflictStatus?: 'idle' | 'checking' | 'clean' | 'conflict';
  onOpenDialog: () => void;
  onOpenPluginMarketplace: () => void;
  hasPluginUpdates?: boolean;
  onOpenHistory: () => void;
  onReportBug: () => void;
  onRequestFeature: () => void;
  onOpenUserGuide: () => void;
  onOpenReleaseNotes: () => void;
  onOpenLicenses: () => void;
  onOpenMergeWizard: () => void;
  syncMode: "private" | "public";
  onToggleSyncMode: () => void;
  requireDraftForMembers?: boolean;
  isProjectOwner?: boolean;
  isProjectShared?: boolean;
  isDraftEditorRole?: boolean;
  isViewerRole?: boolean;
  autoDraftStatus?: 'idle' | 'copying' | 'ready';
  onToggleRequireDraftForMembers?: () => void;
  onSwitchToDraftMode?: () => void;
  isReasonerRunning?: boolean;
  isReasonerLoading?: boolean;
  isReasonerSynced?: boolean;
  selectedReasoner?: string;
  onStartReasoner?: () => Promise<void>;
  onStopReasoner?: () => void;
  onToggleReasonerSync?: () => void;
  onSelectReasoner?: (reasoner: string) => void;
  onCheckConsistency?: () => void;
  onExplainInconsistency?: () => void;
  onOpenReasonerSettings?: () => void;
  onClearReasonerCache?: () => void;
  isConsistencyLoading?: boolean;
  onGoToProjectDashboard?: () => void;
  onGoToWorkspace?: () => void;
  onOpenThemeSettings?: () => void;
  subscription?: any;
  onExportProAction?: () => void;
  isViewOnly?: boolean;
  hierarchyDisplayMode?: "label" | "id" | "annotation" | "custom";
  onHierarchyDisplayModeChange?: (mode: "label" | "id" | "annotation" | "custom") => void;
  hierarchyImportsScope?: "active" | "closure";
  onHierarchyImportsScopeChange?: (scope: "active" | "closure") => void;
  hierarchyAnnotationProperties?: Array<{ id: string; label: string }>;
  hierarchyAnnotationPropIri?: string;
  onHierarchyAnnotationPropChange?: (iri: string) => void;
  hierarchyCustomTemplate?: string;
  onHierarchyCustomTemplateChange?: (tpl: string) => void;
  undoMenu?: UndoMenu;
  onOpenSearch?: (text?: string) => void;
}) => {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [annotationSubmenuOpen, setAnnotationSubmenuOpen] = useState(false);
  const [customTemplateEditing, setCustomTemplateEditing] = useState(false);
  const [customTemplateDraft, setCustomTemplateDraft] = useState(hierarchyCustomTemplate ?? "{label} ({id})");
  const [searchFile, setSearchFile] = useState("");
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showExportFormats, setShowExportFormats] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState("");

  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const exportRequestIdRef = useRef(0);
  const pendingExportRef = useRef<{ requestId: number; format: string; filename: string } | null>(null);
  const exportSafetyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleExportMessage = (event: MessageEvent) => {
      if (!isTrustedMessage(event)) return;
      const message = event.data;
      if (!message || (message.type !== "downloadOntologyComplete" && message.type !== "downloadOntologyFailed")) return;
      const pending = pendingExportRef.current;
      if (!pending || (message.requestId !== undefined && message.requestId !== pending.requestId)) return;
      if (exportSafetyTimeoutRef.current) {
        clearTimeout(exportSafetyTimeoutRef.current);
        exportSafetyTimeoutRef.current = null;
      }
      pendingExportRef.current = null;
      setExportingFormat(null);
      if (message.type === "downloadOntologyComplete") {
        notificationService.success("Export Complete", `${pending.filename} downloaded`);
      } else if (!message.cancelled) {
        notificationService.error("Export Failed", message.error || `Could not export ${pending.filename}`);
      }
    };
    window.addEventListener("message", handleExportMessage);
    return () => window.removeEventListener("message", handleExportMessage);
  }, []);

  useEffect(() => {
    import("../utils/appVersion").then(({ getAppVersion }) => {
      getAppVersion().then((v) => setAppVersion(v || "")).catch(() => setAppVersion(""));
    });
  }, []);

  const onSearchFileChange = (value: string) => {
    setSearchFile(value);

    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    timeoutRef.current = setTimeout(async () => {
      setIsLoading(true);
      try {
        const url = `/api/ontology/files?search=${encodeURIComponent(value)}&caseSensitive=true`;
        const response = await apiClient.get<{
          data: any;
          files: FileInfo[];
        }>(url);
        const files = response?.files || response?.data?.files || [];
        setFiles(files);
      } catch (error) {
        console.error("Failed to fetch data:", error);
      } finally {
        setIsLoading(false);
      }
    }, 1000);
  };

  useEffect(() => {
    setFiles(fileList);
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
        setShowExportFormats(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [fileList]);

  const displayedFiles = searchFile ? files : fileList;
  const menuItems = ["File", "Edit", "View", "Reasoner", "Tools", "Window", "Help"];

  return (
    <header
      ref={menuRef}
      className="ontocode-top-menu text-xs flex items-center px-1 sm:px-2 relative border-b h-8 flex-shrink-0 min-w-0"
      style={{
        backgroundColor: "var(--color-background)",
        color: "var(--color-text)",
        borderBottomColor: "var(--color-border)",
      }}
    >
      <div className="flex items-center gap-1 p-1 sm:p-2 mr-1 sm:mr-2 flex-shrink-0">
        <OntoCodeLogo size={20} />
      </div>
      <div className="flex items-center">
        {menuItems.map((item) => (
          <div key={item} className="relative flex-shrink-0">
            <button
              onClick={() => {
                const next = openMenu === item ? null : item;
                setOpenMenu(next);
                if (!next || next !== "View") { setAnnotationSubmenuOpen(false); setCustomTemplateEditing(false); }
              }}
              className={`ontocode-top-menu-button cursor-pointer disabled:cursor-not-allowed px-2 sm:px-3 py-1 rounded-sm transition-colors relative whitespace-nowrap ${openMenu === item ? "is-open" : ""}`}
            >
              {item}
              {item === "Tools" && hasPluginUpdates && (
                <span
                  className="absolute top-0.5 right-0.5 w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse"
                  title="Plugin updates available"
                />
              )}
            </button>
            {openMenu === item && (
              <div
                className={`ontocode-top-menu-dropdown absolute left-0 mt-1 ${item === "File" || item === "Edit" ? "w-[min(360px,calc(100vw-1rem))]" : "w-48 max-w-[calc(100vw-1rem)]"} bg-theme-surface border rounded-lg shadow-xl z-20 overflow-hidden`}
                style={{ borderColor: "var(--color-border)" }}
              >
                {item === "Tools" ? (
                  <div className="py-1">
                    {!isScopedDemo() && <button
                      onClick={() => {
                        onOpenPluginMarketplace();
                        setOpenMenu(null);
                      }}
                      className="ontocode-top-menu-item cursor-pointer disabled:cursor-not-allowed w-full text-left px-4 py-2 text-xs flex items-center gap-2"
                    >
                      <Package size={14} />
                      Plugin Marketplace
                      {hasPluginUpdates && (
                        <span
                          className="ml-auto w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse"
                          title="Updates available"
                        />
                      )}
                    </button>}
                  </div>
                ) : item === "Edit" ? (
                  <UndoEditMenuItems menu={undoMenu} onClose={() => setOpenMenu(null)} />
                ) : item === "View" ? (
                  <div className="py-1">
                    <div className="px-4 py-1 text-[10px] font-semibold uppercase tracking-wide opacity-50">Rendering</div>
                    <button
                      onClick={() => { onHierarchyDisplayModeChange?.("label"); setOpenMenu(null); }}
                      className="ontocode-top-menu-item cursor-pointer w-full text-left px-4 py-2 text-xs flex items-center gap-2"
                    >
                      <span className={`w-3 h-3 rounded-full border flex-shrink-0 ${hierarchyDisplayMode === "label" ? "bg-purple-600 border-purple-600" : "border-gray-400"}`} />
                      Render by label
                      <span className="ml-1 opacity-40 text-[10px]">(rdfs:label)</span>
                    </button>
                    <button
                      onClick={() => { onHierarchyDisplayModeChange?.("id"); setOpenMenu(null); }}
                      className="ontocode-top-menu-item cursor-pointer w-full text-left px-4 py-2 text-xs flex items-center gap-2"
                    >
                      <span className={`w-3 h-3 rounded-full border flex-shrink-0 ${hierarchyDisplayMode === "id" ? "bg-purple-600 border-purple-600" : "border-gray-400"}`} />
                      Render by ID
                      <span className="ml-1 opacity-40 text-[10px]">(local name from IRI)</span>
                    </button>
                    <button
                      onClick={() => setAnnotationSubmenuOpen(v => !v)}
                      className="ontocode-top-menu-item cursor-pointer w-full text-left px-4 py-2 text-xs flex items-center gap-2"
                    >
                      <span className={`w-3 h-3 rounded-full border flex-shrink-0 ${hierarchyDisplayMode === "annotation" ? "bg-purple-600 border-purple-600" : "border-gray-400"}`} />
                      Render by annotation property
                      <span className="ml-auto opacity-50 text-[10px]">{annotationSubmenuOpen ? "▾" : "▸"}</span>
                    </button>
                    {annotationSubmenuOpen && (
                      <div className="mx-2 mb-1 border rounded overflow-hidden" style={{ borderColor: "var(--color-border)" }}>
                        {(hierarchyAnnotationProperties ?? []).length === 0 ? (
                          <div className="px-3 py-2 text-[10px] opacity-50 italic">No annotation properties found</div>
                        ) : (
                          (hierarchyAnnotationProperties ?? []).map(ap => (
                            <button
                              key={ap.id}
                              onClick={() => {
                                onHierarchyDisplayModeChange?.("annotation");
                                onHierarchyAnnotationPropChange?.(ap.id);
                                setAnnotationSubmenuOpen(false);
                                setOpenMenu(null);
                              }}
                              className={`ontocode-top-menu-item cursor-pointer w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 ${hierarchyDisplayMode === "annotation" && hierarchyAnnotationPropIri === ap.id ? "font-semibold" : ""}`}
                            >
                              <span className={`w-3 h-3 rounded-full border flex-shrink-0 ${hierarchyDisplayMode === "annotation" && hierarchyAnnotationPropIri === ap.id ? "bg-purple-600 border-purple-600" : "border-gray-400"}`} />
                              <span className="truncate">{ap.label || ap.id.split(/[#/]/).pop()}</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                    <button
                      onClick={() => { onHierarchyDisplayModeChange?.("custom"); setCustomTemplateEditing(true); setCustomTemplateDraft(hierarchyCustomTemplate ?? "{label} ({id})"); }}
                      className="ontocode-top-menu-item cursor-pointer w-full text-left px-4 py-2 text-xs flex items-center gap-2"
                    >
                      <span className={`w-3 h-3 rounded-full border flex-shrink-0 ${hierarchyDisplayMode === "custom" ? "bg-purple-600 border-purple-600" : "border-gray-400"}`} />
                      Custom rendering...
                    </button>
                    {customTemplateEditing && (
                      <div className="mx-2 mb-2 p-2 border rounded" style={{ borderColor: "var(--color-border)" }}>
                        <div className="text-[10px] opacity-60 mb-1">Template — use <code>{"{label}"}</code> <code>{"{id}"}</code> <code>{"{iri}"}</code></div>
                        <div className="flex gap-1">
                          <input
                            autoFocus
                            value={customTemplateDraft}
                            onChange={e => setCustomTemplateDraft(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === "Enter" && customTemplateDraft.trim()) {
                                onHierarchyCustomTemplateChange?.(customTemplateDraft);
                                setCustomTemplateEditing(false);
                                setOpenMenu(null);
                              }
                              if (e.key === "Escape") setCustomTemplateEditing(false);
                            }}
                            className="flex-1 text-[10px] border rounded px-1.5 py-1 bg-theme-surface"
                            style={{ borderColor: "var(--color-border)" }}
                            placeholder="{label} ({id})"
                          />
                          <button
                            onClick={() => {
                              if (customTemplateDraft.trim()) {
                                onHierarchyCustomTemplateChange?.(customTemplateDraft);
                                setCustomTemplateEditing(false);
                                setOpenMenu(null);
                              }
                            }}
                            className="px-2 py-1 text-[10px] bg-purple-600 text-white rounded"
                          >Apply</button>
                        </div>
                      </div>
                    )}
                    <div className="border-t my-1" style={{ borderColor: "var(--color-border)" }} />
                    <div className="px-4 py-1 text-[10px] font-semibold uppercase tracking-wide opacity-50">Ontology Scope</div>
                    <button
                      onClick={() => { onHierarchyImportsScopeChange?.("closure"); setOpenMenu(null); }}
                      className="ontocode-top-menu-item cursor-pointer w-full text-left px-4 py-2 text-xs flex items-center gap-2"
                    >
                      <span className={`w-3 h-3 rounded-full border flex-shrink-0 ${hierarchyImportsScope === "closure" ? "bg-purple-600 border-purple-600" : "border-gray-400"}`} />
                      Show imports closure
                    </button>
                    <button
                      onClick={() => { onHierarchyImportsScopeChange?.("active"); setOpenMenu(null); }}
                      className="ontocode-top-menu-item cursor-pointer w-full text-left px-4 py-2 text-xs flex items-center gap-2"
                    >
                      <span className={`w-3 h-3 rounded-full border flex-shrink-0 ${hierarchyImportsScope === "active" ? "bg-purple-600 border-purple-600" : "border-gray-400"}`} />
                      Show only active ontology
                    </button>
                  </div>
                ) : item === "Window" ? (
                  <div className="py-1">
                    {onGoToProjectDashboard && (
                      <button
                        onClick={() => {
                          onGoToProjectDashboard();
                          setOpenMenu(null);
                        }}
                        className="ontocode-top-menu-item cursor-pointer w-full text-left px-4 py-2 text-xs flex items-center gap-2"
                      >
                        <FolderOpen size={14} />
                        Project Dashboard
                      </button>
                    )}
                    {onGoToWorkspace ? (
                      <button
                        onClick={() => {
                          onGoToWorkspace();
                          setOpenMenu(null);
                        }}
                        className="ontocode-top-menu-item cursor-pointer w-full text-left px-4 py-2 text-xs flex items-center gap-2"
                      >
                        <LayoutDashboard size={14} />
                        Workspace Selection
                      </button>
                    ) : isDesktop() ? (
                      <div className="w-full text-left px-4 py-2 text-xs flex items-center gap-2 opacity-40 cursor-not-allowed select-none">
                        <LayoutDashboard size={14} />
                        <span>Workspace Selection</span>
                        <span className="ml-auto text-[10px] italic">webapp only</span>
                      </div>
                    ) : null}
                    {(onGoToProjectDashboard || onGoToWorkspace || isDesktop()) && (
                      <div className="border-t my-1" style={{ borderColor: "var(--color-border)" }} />
                    )}
                    {isDesktop() && (
                      <>
                        <div className="border-t my-1" style={{ borderColor: "var(--color-border)" }} />
                        <button
                          onClick={() => {
                            window.vscode?.postMessage({ type: 'toggleDevTools' });
                            setOpenMenu(null);
                          }}
                          className="ontocode-top-menu-item cursor-pointer w-full text-left px-4 py-2 text-xs flex items-center gap-2"
                        >
                          <Code size={14} />
                          Toggle Developer Tools
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => {
                        onOpenThemeSettings?.();
                        setOpenMenu(null);
                      }}
                      className="ontocode-top-menu-item cursor-pointer w-full text-left px-4 py-2 text-xs flex items-center gap-2"
                    >
                      <Palette size={14} />
                      Appearance
                    </button>
                  </div>
                ) : item === "Reasoner" ? (
                  <div className="py-1">
                    <button
                      onClick={async () => {
                        setOpenMenu(null);
                        if (onStartReasoner) await onStartReasoner();
                      }}
                      className={`w-full text-left px-4 py-2 text-xs flex items-center gap-2 ${isReasonerRunning || isReasonerLoading
                          ? 'text-gray-400 cursor-not-allowed'
                          : 'hover:bg-gray-100'
                        }`}
                      disabled={isReasonerRunning || isReasonerLoading}
                    >
                      {isReasonerLoading ? <Loader2 size={12} className="animate-spin" /> : null}
                      Start reasoner
                    </button>
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        if (onCheckConsistency) onCheckConsistency();
                      }}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100 flex items-center gap-2"
                      disabled={isReasonerLoading || isConsistencyLoading}
                    >
                      {isConsistencyLoading ? <Loader2 size={12} className="animate-spin" /> : null}
                      Check consistency
                    </button>
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        if (onToggleReasonerSync) onToggleReasonerSync();
                      }}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100 flex items-center gap-2"
                    >
                      <input type="checkbox" checked={isReasonerSynced} readOnly className="pointer-events-none" />
                      Synchronize reasoner
                    </button>
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        if (onStopReasoner) onStopReasoner();
                      }}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100"
                      disabled={!isReasonerRunning}
                    >
                      Stop reasoner
                    </button>
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        if (onExplainInconsistency) onExplainInconsistency();
                      }}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100 flex items-center gap-2"
                      disabled={isReasonerLoading}
                    >
                      Explain inconsistent ontology
                    </button>
                    <div className="border-t border-gray-200 my-1"></div>
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        if (onOpenReasonerSettings) onOpenReasonerSettings();
                      }}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100"
                    >
                      Configure...
                    </button>
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        if (onClearReasonerCache) onClearReasonerCache();
                      }}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-red-50 text-red-600 flex items-center gap-2"
                      title="Discard the in-memory ontology/reasoner cache so the next run reloads fresh"
                    >
                      <Trash2 size={12} />
                      Clear reasoner cache
                    </button>
                    <div className="border-t border-gray-200 my-1"></div>
                    <div className="px-4 py-1 text-[11px] text-gray-500 font-semibold">Select Reasoner:</div>
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        if (onSelectReasoner) onSelectReasoner('HermiT');
                      }}
                      className={`w-full text-left px-4 py-2 text-xs hover:bg-gray-100 flex items-center gap-2 ${selectedReasoner === 'HermiT' ? 'bg-blue-50 font-semibold' : ''
                        }`}
                    >
                      {selectedReasoner === 'HermiT' ? '• ' : '  '}HermiT 1.4.5.519
                    </button>
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        if (onSelectReasoner) onSelectReasoner('ELK');
                      }}
                      className={`w-full text-left px-4 py-2 text-xs hover:bg-gray-100 flex items-center gap-2 ${selectedReasoner === 'ELK' ? 'bg-blue-50 font-semibold' : ''
                        }`}
                    >
                      {selectedReasoner === 'ELK' ? '• ' : '  '}ELK 0.4.3
                    </button>
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        if (onSelectReasoner) onSelectReasoner('Structural');
                      }}
                      className={`w-full text-left px-4 py-2 text-xs hover:bg-gray-100 ${selectedReasoner === 'Structural' ? 'bg-blue-50 font-semibold' : ''
                        }`}
                    >
                      {selectedReasoner === 'Structural' ? '• ' : '  '}Structural Reasoner
                    </button>
                  </div>
                ) : item === "Help" ? (
                  <div className="py-1">
                    {localStorage.getItem("deploymentType") !== "self-hosted" && (
                      <button
                        onClick={() => {
                          onOpenUserGuide();
                          setOpenMenu(null);
                        }}
                        className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100 flex items-center gap-2"
                      >
                        <BookOpen size={14} />
                        User Guide
                      </button>
                    )}
                    <button
                      onClick={() => {
                        onReportBug();
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100 flex items-center gap-2"
                    >
                      <Bug size={14} />
                      Report Bug
                    </button>
                    <button
                      onClick={() => {
                        onRequestFeature();
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100 flex items-center gap-2"
                    >
                      <ListOrdered size={14} />
                      Request Feature
                    </button>
                    <button
                      onClick={() => {
                        onOpenLicenses();
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100 flex items-center gap-2"
                    >
                      <Scale size={14} />
                      Open Source Licenses
                    </button>
                    <div className="border-t my-1" style={{ borderColor: "var(--color-border)" }} />
                    <button
                      onClick={() => {
                        onOpenReleaseNotes();
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100 flex items-center gap-2"
                      title="View release notes"
                    >
                      <Info size={14} />
                      Version {appVersion || "…"}
                    </button>
                  </div>
                ) : item === "File" ? (
                  <div className="flex flex-col py-1">
                    <div className="px-4 py-2 text-[11px] uppercase tracking-wide text-gray-500">File</div>
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        onOpenDialog();
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100"
                    >
                      Open
                    </button>
                    <div className="border-t border-gray-100 my-1" />
                    <button
                      onClick={async (e) => {
                        e.preventDefault();
                        await onSave();
                        setOpenMenu(null);
                      }}
                      disabled={saveDisabledInDraft || !hasUnsavedChanges || isSaving || !currentProjectId}
                      title={saveDisabledInDraft ? DRAFT_SAVE_DISABLED_HINT : undefined}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                      Save {draftCount && draftCount > 0 ? `(${draftCount})` : ""}
                      {hasUnsavedChanges && <span className="text-orange-600 text-lg leading-none">•</span>}
                      {hasUnsavedChanges && conflictStatus === 'checking' && (
                        <span className="ml-auto text-[10px] text-gray-400 italic">checking…</span>
                      )}
                      {hasUnsavedChanges && conflictStatus === 'clean' && (
                        <span className="ml-auto text-[10px] text-green-600 font-medium">✓ No conflicts</span>
                      )}
                      {hasUnsavedChanges && conflictStatus === 'conflict' && (
                        <span className="ml-auto text-[10px] text-red-600 font-medium">⚠ Conflicts</span>
                      )}
                    </button>
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        if (currentProjectId && !isViewOnly) setShowExportFormats((v) => !v);
                        if (isViewOnly) onExportProAction?.();
                      }}
                      disabled={!currentProjectId}
                      title={isViewOnly ? "Viewers cannot export files" : undefined}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Download size={14} />
                        Export As…
                      </span>
                      {showExportFormats ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    </button>
                    {showExportFormats && currentProjectId && (
                      <div className="pl-4 pb-1">
                        {([
                          { label: "RDF/XML (.owl)", format: "rdfxml", ext: "owl" },
                          { label: "Turtle (.ttl)", format: "turtle", ext: "ttl" },
                          { label: "JSON-LD (.jsonld)", format: "jsonld", ext: "jsonld" },
                          { label: "OWL/XML (.owlxml)", format: "owlxml", ext: "owlxml" },
                          { label: "Manchester (.omn)", format: "manchester", ext: "omn" },
                          { label: "Functional (.ofn)", format: "functional", ext: "ofn" },
                          { label: "OBO Flatfile (.obo)", format: "obo", ext: "obo" },
                        ] as { label: string; format: string; ext: string }[]).map(({ label, format, ext }) => (
                          <button
                            key={format}
                            disabled={exportingFormat === format}
                            onClick={async (e) => {
                              e.preventDefault();
                              if (!currentProjectId) return;
                              if (pendingExportRef.current) return;
                              if (isViewOnly || !subscription.canAccessFeature('hasExport')
                                || !subscription.canAccessFeature('hasMultipleExportFormats')) {
                                onExportProAction?.();
                                return;
                              }
                              setExportingFormat(format);
                              void warnAboutRulesInExport(getBaseUrl(), currentProjectId, format);
                              const baseName = (
                                 activeFileName || 
                                myFiles.find((f) => f.projectId === currentProjectId)?.filename ||
                                currentProjectId
                              ).replace(/\.[^./]+$/, "");
                              const filename = `${baseName}.${ext}`;
                              const url = withDraftAndUser(`${getBaseUrl()}/api/ontology/export/${encodeURIComponent(currentProjectId)}?format=${format}`);
                              setShowExportFormats(false);
                              setOpenMenu(null);
                              try {
                                if (window.vscode) {
                                  exportRequestIdRef.current += 1;
                                  const requestId = exportRequestIdRef.current;
                                  pendingExportRef.current = { requestId, format, filename };
                                  window.vscode.postMessage({ type: "downloadOntology", url, filename, projectId: currentProjectId, format, requestId, draft: isDraftScopeActive(), userId: resolveMutationActor().userId });
                                  notificationService.info("Exporting…", `${filename} — this can take a few minutes for large ontologies`);
                                  if (exportSafetyTimeoutRef.current) clearTimeout(exportSafetyTimeoutRef.current);
                                  exportSafetyTimeoutRef.current = setTimeout(() => {
                                    if (pendingExportRef.current?.requestId === requestId) {
                                      pendingExportRef.current = null;
                                      setExportingFormat(null);
                                      notificationService.error("Export Timed Out", `${filename} export did not finish in time. Please try again.`);
                                    }
                                  }, 60 * 60 * 1000);
                                } else {
                                  const res = await fetch(url, {
                                    headers: { Authorization: `Bearer ${localStorage.getItem("authToken") ?? ""}` },
                                  });
                                  if (!res.ok) throw new Error(`Export failed: HTTP ${res.status}`);
                                  const blob = await res.blob();
                                  const blobUrl = URL.createObjectURL(blob);
                                  const a = document.createElement("a");
                                  a.href = blobUrl;
                                  a.download = filename;
                                  a.click();
                                  URL.revokeObjectURL(blobUrl);
                                  notificationService.success("Export Complete", `${filename} downloaded`);
                                  setExportingFormat(null);
                                }
                              } catch (err: any) {
                                console.error("Export failed:", err);
                                notificationService.error("Export Failed", err.message || "Could not export ontology");
                                pendingExportRef.current = null;
                                setExportingFormat(null);
                              }
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs hover:bg-gray-100 disabled:opacity-50 flex items-center gap-2"
                          >
                            {exportingFormat === format ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <FileCode size={12} />
                            )}
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="border-t border-gray-100 my-1" />
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        if (isViewOnly) {
                          onExportProAction?.();
                        } else if (currentProjectId) {
                          onOpenMergeWizard();
                        } else if (window.vscode) {
                          window.vscode.postMessage({
                            type: "error",
                            value: "No ontology loaded. Please open a file first.",
                          });
                        }
                        setOpenMenu(null);
                      }}
                      disabled={!currentProjectId}
                      className="w-full text-left px-4 py-2 text-xs hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                      <GitMerge size={14} />
                      Merge Ontologies
                    </button>
                  </div>
                ) : (
                  <div className="p-2 text-xs text-gray-400">No actions available</div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center ml-auto mr-1 sm:mr-4 gap-1 sm:gap-2 flex-shrink-0 pl-1">
        {onOpenSearch && <TopBarSearchField onOpen={onOpenSearch} />}
        <UndoRunControls menu={undoMenu} />
        {isDesktop() ? null : (
          <>
            <SyncModeControls
              syncMode={syncMode}
              requireDraftForMembers={requireDraftForMembers}
              isProjectOwner={isProjectOwner}
              isProjectShared={isProjectShared}
              isDraftEditorRole={isDraftEditorRole}
              isViewerRole={isViewerRole}
              autoDraftStatus={autoDraftStatus}
              onToggleSyncMode={onToggleSyncMode}
              onSwitchToDraftMode={onSwitchToDraftMode}
              onToggleRequireDraftForMembers={onToggleRequireDraftForMembers}
            />
          </>
        )}
      </div>
    </header>
  );
};



function isLiveWriteMode(): boolean {
  return !isDesktop() && !ontologyMutationService.isPrivateEditMode();
}

interface DashboardProps {
  onBackToProjects?: () => void;
  onGoToProjectDashboard?: () => void;
  onGoToWorkspace?: () => void;
  onFileSelected?: (fileId: string, fileName: string) => void;
  selectedFileId?: string;
  selectedFileName?: string;
  projectId?: string;
  projectName?: string;
}

const Dashboard: React.FC<DashboardProps> = ({
  onBackToProjects,
  onGoToProjectDashboard,
  onGoToWorkspace,
  onFileSelected,
  selectedFileId,
  selectedFileName,
  projectId: initialProjectId,
  projectName: initialProjectName,
}) => {
  const { user, logout } = useAuth();
  useEffect(() => {
    (window as any).vscodeUser = user
      ? { id: user.userId, email: user.email, username: user.username }
      : undefined;
  }, [user]);
  const collaboration = useCollaboration();
  const { actualMode } = useTheme();
  const subscription = useSubscription();
  const readonlyMode = false;
  const workspaceRoleParsed = parseWorkspaceRole(user?.workspaceRole, undefined);
  const [userProjectRole, setUserProjectRole] = useState<string | null>(null);
  const isProjectViewerRole = userProjectRole === 'VIEWER';
  const isProjectDraftEditorRole = userProjectRole === 'DRAFT_EDITOR';
  const isProjectDraftEditorRoleRef = useRef(isProjectDraftEditorRole);
  useEffect(() => { isProjectDraftEditorRoleRef.current = isProjectDraftEditorRole; }, [isProjectDraftEditorRole]);
  const isProjectViewerRoleRef = useRef(isProjectViewerRole);
  useEffect(() => { isProjectViewerRoleRef.current = isProjectViewerRole; }, [isProjectViewerRole]);
  const isViewOnlyMember =
    !isDesktop() && (
      (subscription.isFree && user?.workspaceRole != null && normalizeRole(user.workspaceRole) !== "OWNER") ||
      isWorkspaceViewerRole(workspaceRoleParsed) ||
      isProjectViewerRole
    );
  const viewOnlyMessage = isProjectViewerRole
    ? "You have view-only access to this project. Contact the project owner to request edit permissions."
    : "You have view-only access. Upgrade your plan to edit.";
  const [showProPromptType, setShowProPromptType] = useState<'edit' | 'export' | 'viewer' | 'draftRequired' | null>(null);
  const handleViewOnlyAction = () => setShowProPromptType(isProjectViewerRole ? 'viewer' : 'edit');
  useViewOnlyBlockedPrompt(setShowProPromptType, isProjectViewerRole);
  const handleExportProAction = () => setShowProPromptType('export');
  const [showThemeSettings, setShowThemeSettings] = useState(false);
  const [metricViewMode, setMetricViewMode] = useState<Record<string, "used" | "available">>({});
  const [hoveredMetricKey, setHoveredMetricKey] = useState<string | null>(null);
  const [metricTooltipPos, setMetricTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const [isPlanExpired, setIsPlanExpired] = useState(false);
  const isCurrentWorkspaceOwner = user?.workspaceRole == null || normalizeRole(user?.workspaceRole ?? "") === "OWNER";
  const openFileIsPlanExpired = isPlanExpired && isCurrentWorkspaceOwner;
  const deploymentType = localStorage.getItem("deploymentType") as "self-hosted" | "cloud" | null;
  const isCloudDeployment = deploymentType === "cloud";

  useEffect(() => {
    if (isDesktop()) return;
    apiClient.get("/api/billing/subscription")
      .then((res: any) => {
        const d = res?.data || res;
        const status = d.status || "";
        const planName = (d.planName || "FREE").toUpperCase();
        setIsPlanExpired(
          planName !== "FREE" &&
          status !== "" &&
          status !== "active" &&
          status !== "trialing"
        );
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    if (isDesktop()) return;
    const wid = user?.workspaceId;
    if (!wid) return;
    const isOwner = !user?.workspaceRole || normalizeRole(user.workspaceRole) === "OWNER";
    if (!isOwner) return;
    apiClient.get(`/api/billing/workspace-owner-status/${wid}`)
      .then((res: any) => {
        const d = res?.data || res;
        if (d.isExpired && !d.enterpriseDomainBypass) {
          onGoToWorkspace?.();
        }
      })
      .catch(() => { });
  }, [user?.workspaceId, user?.workspaceRole]);

  const applyInstanceCountsToTree = useCallback(
    (nodes: TreeNode[], counts: Record<string, { direct?: number; inferred?: number; total?: number }>): TreeNode[] => {
      if (!Array.isArray(nodes)) return [];
      if (!counts || Object.keys(counts).length === 0) return nodes;

      return nodes.map((node) => {
        const countEntry = counts[node.id];
        const direct = countEntry?.direct;
        const inferred = countEntry?.inferred;
        const total = countEntry ? (countEntry.total ?? (direct ?? 0) + (inferred ?? 0)) : undefined;
        const children = Array.isArray(node.children) ? node.children : [];

        return {
          ...node,
          directInstanceCount: direct,
          inferredInstanceCount: inferred,
          totalInstanceCount: total,
          children: children.length > 0 ? applyInstanceCountsToTree(children, counts) : [],
          hasChildren: node.hasChildren !== undefined ? node.hasChildren : children.length > 0,
        };
      });
    },
    [],
  );
  const countNodes = (nodes: any[]): number => {
    const seen = new Set<string>();

    const walk = (nodeList: any[]) => {
      for (const node of nodeList) {
        const id = node.id || node.iri;
        if (
          id &&
          id !== "http://www.w3.org/2002/07/owl#Thing" &&
          id !== "owl:Thing" &&
          id !== "http://www.w3.org/2002/07/owl#Nothing" &&
          id !== "owl:Nothing" &&
          id !== "http://www.w3.org/2002/07/owl#topObjectProperty" &&
          id !== "owl:topObjectProperty" &&
          id !== "http://www.w3.org/2002/07/owl#topDataProperty" &&
          id !== "owl:topDataProperty"
        ) {
          seen.add(id);
        }
        if (node.children && node.children.length > 0) {
          walk(node.children);
        }
      }
    };

    walk(nodes);
    return seen.size;
  };
  const showToast = useCallback(
    (message: string, type: "success" | "error" | "info" | "warning" = "info") => {
      collaboration.addNotification({
        type,
        message,
        userId: user?.userId || "system",
        username: user?.username || "You",
        userColor: "#6366f1",
        timestamp: Date.now(),
      });

      sendNativeNotification({ type, title: "OntoCode Studio", message }, true);
    },
    [user?.email, user?.username],
  );
  const isNonWorkspaceMode = !initialProjectId && !user?.workspaceId;
  const suppressWorkspaceAutoOpen =
    typeof localStorage !== "undefined" &&
    localStorage.getItem("ontocode_suppress_workspace_auto_open") === "true";
  const shouldRestoreLastOpenedFile = isDesktop() || isNonWorkspaceMode || suppressWorkspaceAutoOpen;
  const storedProjectId = shouldRestoreLastOpenedFile ? localStorage.getItem("ontocode_lastProjectId") : null;

  const [projectId, setProjectIdInternal] = useState<string | null>(initialProjectId || null);
  const prevProjectIdRef = useRef<string | null>(null);
  const currentProjectIdRef = useRef(projectId);
  useEffect(() => { currentProjectIdRef.current = projectId; }, [projectId]);
  const reasonerRunIdRef = useRef(0);
  const lastReasonerNoteRef = useRef("");
  const announceReasonerNote = (results: any) => {
    const note = results?.downgradedWarning;
    if (typeof note !== "string" || !note.trim()) return;
    const key = `${currentProjectIdRef.current}|${note}`;
    if (lastReasonerNoteRef.current === key) return;
    lastReasonerNoteRef.current = key;
    showNotification(note, "warning");
  };

  useEffect(() => {
    if (!projectId || projectId === prevProjectIdRef.current) return;
    prevProjectIdRef.current = projectId;
    setSelectedItem(null);
    setMetadata(null);
    setIsHierarchyLoading(true);
    setIsMetadataLoading(true);
    setIsPropertiesLoading(true);
    setIsIndividualsLoading(true);
    setIsAnnotationPropertiesLoading(true);
    setIsDatatypesLoading(true);
    setLoadingStatusMessage("Loading ontology…");
  }, [projectId]);

  const setProjectId = useCallback(
    (value: string | null | ((prev: string | null) => string | null)) => {
      setProjectIdInternal((prev) => (typeof value === "function" ? value(prev) : value));
    },
    [],
  );

  const encodeProjectId = (id: string | null | undefined): string => {
    if (!id) return "";
    return encodeURIComponent(id);
  };
  const [availableProjects, setAvailableProjects] = useState<any[]>([]);
  const [showProjectSelector, setShowProjectSelector] = useState(false);
  const [metadata, setMetadata] = useState<OntologyMetadata | null>(null);
  const metadataRef = useRef<OntologyMetadata | null>(null);
  useEffect(() => {
    metadataRef.current = metadata;
  }, [metadata]);
  const [ontologyImports, setOntologyImports] = useState<string[]>([]);
  const [generalClassAxioms, setGeneralClassAxioms] = useState<
    Array<{
      subExpression: string;
      superClassIri?: string;
      superClassLabel?: string;
      definition?: string;
      type?: string;
    }>
  >([]);
  const [ontologyAnnotations, setOntologyAnnotations] = useState<
    Array<{
      propertyIri: string;
      value: string;
      datatype?: string;
      lang?: string;
    }>
  >([]);
  const [prefixMappings, setPrefixMappings] = useState<Array<{ prefix: string; namespace: string }>>([]);
  const [isEditingOntologyId, setIsEditingOntologyId] = useState(false);
  const [ontologyIriDraft, setOntologyIriDraft] = useState("");
  const [versionIriDraft, setVersionIriDraft] = useState("");
  const [isPrefixEditing, setIsPrefixEditing] = useState(false);
  const [editingPrefixIndex, setEditingPrefixIndex] = useState<number | null>(null);
  const [importDraft, setImportDraft] = useState("");
  const [editingImportIndex, setEditingImportIndex] = useState<number | null>(null);
  const [bottomTabsHeight, setBottomTabsHeight] = useState(200);
  const [isResizing, setIsResizing] = useState(false);
  const [axiomDialogOpen, setAxiomDialogOpen] = useState(false);
  const [editingAxiomIndex, setEditingAxiomIndex] = useState<number | null>(null);
  const [axiomDraft, setAxiomDraft] = useState({ definition: "", superClassIri: "" });
  const [collaboratorCursors, setCollaboratorCursors] = useState<
    Map<string, { x: number; y: number; userName: string; color: string; timestamp: number }>
  >(new Map());
  const [myLocalCursor, setMyLocalCursor] = useState({ x: 0, y: 0 });
  const [isPrefixDialogOpen, setIsPrefixDialogOpen] = useState(false);
  const [prefixDialogData, setPrefixDialogData] = useState({
    prefix: "",
    namespace: "",
    isEdit: false,
    originalPrefix: "",
  });
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [importDialogData, setImportDialogData] = useState({ iri: "", isEdit: false, originalIri: "" });
  const [isSavingImport, setIsSavingImport] = useState(false);
  const [sessionImportBadges, setSessionImportBadges] = useState<Record<string, ImportBadge>>({});
  const [showImportClosure, setShowImportClosure] = useState(false);
  const [expandedImports, setExpandedImports] = useState<Set<string>>(new Set());
  const [isOntologyAnnotationDialogOpen, setIsOntologyAnnotationDialogOpen] = useState(false);
  const [quickEditParentItem, setQuickEditParentItem] = useState<SelectableItem | null>(null);
  const [quickEditNoteItem, setQuickEditNoteItem] = useState<SelectableItem | null>(null);
  const [isQuickParentDialogOpen, setQuickParentDialogOpen] = useState(false);
  const [isQuickPropertyParentDialogOpen, setQuickPropertyParentDialogOpen] = useState(false);
  const [isQuickNoteDialogOpen, setQuickNoteDialogOpen] = useState(false);
  const [deprecateItem, setDeprecateItem] = useState<SelectableItem | null>(null);
  const [deprecateReplacedBy, setDeprecateReplacedBy] = useState<string | null | undefined>(undefined);
  const [deprecateTab, setDeprecateTab] = useState<string>("Classes");
  const openDeprecate = (item: SelectableItem, tab: string) => {
    const mustUseDraft = !isDesktop()
      && syncMode === "public"
      && !isProjectOwner
      && (isProjectDraftEditorRole || requireDraftForMembers);
    if (mustUseDraft) {
      setShowProPromptType('draftRequired');
      return;
    }
    setDeprecateTab(tab);
    setDeprecateItem(item);
  };
  const deprecateKind: DeprecatedKind = deprecateTab === "ObjectProperties" ? "objectProperty"
    : deprecateTab === "DataProperties" ? "dataProperty"
    : deprecateTab === "AnnotationProperties" ? "annotationProperty"
    : deprecateTab === "Individuals" ? "individual" : "class";
  const [deprecateResult, setDeprecateResult] = useState<{ id: string; label: string; kind: DeprecatedKind } | null>(null);
  const [ontologyAnnotationEditTarget, setOntologyAnnotationEditTarget] = useState<{
    propertyIri: string;
    value: string;
    datatype?: string;
  } | null>(null);
  const [mainTab, setMainTab] = useState("Entities");
  const [pendingGraphCode, setPendingGraphCode] = useState<string | null>(null);
  useEffect(() => {
    const takeLink = () => {
      const link = peekGraphShareLink();
      if (!link || !projectId || link.ontologyProjectId !== projectId) return;
      clearGraphShareLink();
      setPendingGraphCode(link.shareCode);
      setMainTab("Graph");
    };
    takeLink();
    window.addEventListener(GRAPH_SHARE_LINK_EVENT, takeLink);
    return () => window.removeEventListener(GRAPH_SHARE_LINK_EVENT, takeLink);
  }, [projectId]);
  const [{ entitiesTab, searchQuery }, setEntitySearch] = useState({ entitiesTab: "Classes", searchQuery: "" });
  const setEntitiesTab = useCallback((tab: string) => {
    setEntitySearch(current => current.entitiesTab === tab ? current : { entitiesTab: tab, searchQuery: "" });
  }, []);
  const setSearchQuery = useCallback((query: string) => {
    setEntitySearch(current => current.searchQuery === query ? current : { ...current, searchQuery: query });
  }, []);
  const [selectedItem, setSelectedItem] = useState<SelectableItem | null>(null);
  const dashboardMainRef = useRef<HTMLElement>(null);
  const entityDetailsRef = useRef<HTMLElement>(null);
  const entityDetailsScrollRef = useRef<HTMLDivElement>(null);
  const [revealEntityDetails, setRevealEntityDetails] = useState(0);
  const openEntityDetails = useCallback((item: SelectableItem) => {
    setSelectedItem(item);
    const main = dashboardMainRef.current;
    if (main && window.getComputedStyle(main).flexDirection === "column") {
      setRevealEntityDetails((request) => request + 1);
    }
  }, []);

  useLayoutEffect(() => {
    const main = dashboardMainRef.current;
    const details = entityDetailsRef.current;
    if (!revealEntityDetails || !main || !details) {
      return;
    }
    if (entityDetailsScrollRef.current) {
      entityDetailsScrollRef.current.scrollTop = 0;
    }
    return scrollToEntityDetails(main, details);
  }, [revealEntityDetails]);

  const [expandedNodes, setExpandedNodes] = useState<string[]>(["http://www.w3.org/2002/07/owl#Thing"]);
  const expandedNodesRef = useRef<string[]>(["http://www.w3.org/2002/07/owl#Thing"]);
  useEffect(() => { expandedNodesRef.current = expandedNodes; }, [expandedNodes]);

  const [loadingNodes, setLoadingNodes] = useState<Set<string>>(new Set());

  const fetchProjectFiles = useCallback(async (currentProjectId: string): Promise<FileInfo[]> => {
    if (!currentProjectId) return [];

    try {
      console.log("[Dashboard] 📂 Fetching files for project:", currentProjectId);
      const filesResponse = await apiClient.get<{ files: any[]; count: number; userProjectRole?: string }>(
        `/api/projects/${currentProjectId}/files`,
      );

      console.log("[Dashboard] 📥 Raw files response:", filesResponse);

      if (filesResponse && Array.isArray(filesResponse.files)) {
        console.log("[Dashboard] 📄 Found", filesResponse.files.length, "files in project");

        const projectFiles = filesResponse.files.map((file: any) => ({
          id: file.id,
          filename: file.name || file.fileName || file.id,
          contentType: file.type === "owl" ? "application/rdf+xml" : `application/${file.type}`,
          uploadDate: file.uploadedAt || new Date().toISOString(),
          length: file.size || 0,
          uploadedBy: file.uploadedBy,
        }));

        console.log(`[Dashboard] 📋 Mapped ${projectFiles.length} project files`);
        console.log("[Dashboard] 📋 Mapped project files:", projectFiles);
        console.log(
          "[Dashboard] 📋 File details:",
          projectFiles.map((f) => ({ id: f.id, name: f.filename })),
        );

        console.log("[Dashboard] 📋 About to call setProjectFiles with", projectFiles.length, "files");
        setProjectFiles(projectFiles);
        console.log("[Dashboard] ✅ setProjectFiles called");

        setListOfFiles(projectFiles);

        console.log("[Dashboard] ✅ File menu updated with project files (listOfFiles only)");
        console.log("[Dashboard] ✅ projectFiles state updated with", projectFiles.length, "files");

        if (filesResponse.userProjectRole) {
          setUserProjectRole(filesResponse.userProjectRole);
        }

        return projectFiles;
      } else if (filesResponse && filesResponse.files === undefined) {
        console.log("[Dashboard] ⚠️ Response has no files array:", filesResponse);
        if (Array.isArray(filesResponse)) {
          const projectFiles = filesResponse.map((file: any) => ({
            id: file.id,
            filename: file.name || file.fileName || file.id,
            contentType: file.type === "owl" ? "application/rdf+xml" : `application/${file.type}`,
            uploadDate: file.uploadedAt || new Date().toISOString(),
            length: file.size || 0,
            uploadedBy: file.uploadedBy,
          }));
          setProjectFiles(projectFiles);

          setListOfFiles(projectFiles);
          return projectFiles;
        } else {
          console.log("[Dashboard] ⚠️ Unable to parse files from response, clearing file menu");
          setProjectFiles([]);
          setListOfFiles([]);
          return [];
        }
      } else {
        console.log("[Dashboard] ℹ️ No files found in project or empty response");
        setProjectFiles([]);
        setListOfFiles([]);
        return [];
      }
    } catch (error: any) {
      console.error("[Dashboard] ❌ Failed to fetch project files:", error);
      console.error("[Dashboard] ❌ Error details:", error?.response?.data || error?.message || error);
      return [];
    }
  }, []);
  const [serverSearch, setServerSearch] = useState<{ key: string; ids: Set<string> } | null>(null);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(false);
  const [hasFetchedProjects, setHasFetchedProjects] = useState(false);
  const [hasUserSelectedFile, setHasUserSelectedFile] = useState(false);
  const hasUserSelectedFileRef = useRef(false);
  const webviewReadySentRef = useRef(false);
  const [isExpectingFileReady, setIsExpectingFileReady] = useState(false);
  const pendingImportProjectIdRef = useRef<string | null>(null);
  const [pendingImportProjectId, setPendingImportProjectId] = useState<string | null>(null);
  const [showLoadingChoice, setShowLoadingChoice] = useState(false);
  const [loadingProjectName, setLoadingProjectName] = useState("");
  const [loadingStatusMessage, setLoadingStatusMessage] = useState<string>("");
  const loadingPromiseRef = useRef<Promise<void> | null>(null);
  const userLoadingChoice = useRef<"wait" | "continue" | null>(null);
  const onGoToProjectDashboardRef = useRef(onGoToProjectDashboard);
  useEffect(() => { onGoToProjectDashboardRef.current = onGoToProjectDashboard; }, [onGoToProjectDashboard]);
  const autoLoadNewFileRef = useRef(false);
  const codeViewDirtyRef = useRef(false);
  const codeViewFetchTokenRef = useRef(0);
  const metadataRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const metadataBackupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silentRefreshMetadataRef = useRef<() => Promise<void>>(async () => {});
  const metadataRequestSeqRef = useRef(0);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [draftCount, setDraftCount] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [syncMode, setSyncMode] = useState<"private" | "public">("public");
  const pluginDraftMode = !isDesktop() && syncMode === "private";
  const [publishConflictStatus, setPublishConflictStatus] = useState<'idle' | 'checking' | 'clean' | 'conflict'>('idle');
  const [draftCopyPhase, setDraftCopyPhase] = useState<'idle' | 'import-blocked' | 'copying' | 'ready' | 'failed'>('idle');
  const [draftCopyFailureReason, setDraftCopyFailureReason] = useState<string | undefined>(undefined);
  const [draftCopyTripleCount, setDraftCopyTripleCount] = useState<number | undefined>(undefined);
  const {
    requireDraftForMembers,
    isProjectOwner,
    isProjectShared: isProjectSharedBySettings,
    setRequireDraftForMembers,
    loadDraftSettings,
    resetDraftSettings,
  } = useProjectDraftSettings(projectId);
  const [autoDraftStatus, setAutoDraftStatus] = useState<'idle' | 'copying' | 'ready'>('idle');
  const [showPRsModal, setShowPRsModal] = useState(false);
  const [pendingPRCount, setPendingPRCount] = useState(0);
  const isWorkspaceAdminRole = normalizeRole(user?.workspaceRole ?? "") === "ADMIN";
  const canReviewPR = isProjectOwner
    || userProjectRole === 'OWNER'
    || userProjectRole === 'ADMIN'
    || userProjectRole === 'EDITOR'
    || ((isCurrentWorkspaceOwner || isWorkspaceAdminRole) && !isProjectDraftEditorRole);
  const canRaisePR = !isDesktop() && (
    isProjectDraftEditorRole ||
    (syncMode === 'private' && !isViewOnlyMember)
  );
  const showPRButton = !isDesktop() && !!projectId && (
    canRaisePR || canReviewPR ||
    ((isCurrentWorkspaceOwner || isWorkspaceAdminRole) && !isProjectDraftEditorRole)
  );
  const autoDraftPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const draftCopyPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conflictCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSyncReasonerAbortRef = useRef<AbortController | null>(null);
  const reasonerJobAbortRef = useRef(new AbortController());
  const autoSyncReasonerRequestRef = useRef<{ runId: number; projectId: string } | null>(null);
  const runAutoSyncReasonerRef = useRef<() => Promise<void>>(async () => {});
  const autoSyncSettleRef = useRef<AutoSyncSettleTimer | null>(null);
  if (!autoSyncSettleRef.current) {
    autoSyncSettleRef.current = createAutoSyncSettleTimer(() => {
      void runAutoSyncReasonerRef.current();
    });
  }
  const [showDraftPRPanel, setShowDraftPRPanel] = useState(false);
  const [revertPr, setRevertPr] = useState<{ prId: string; title?: string } | null>(null);
  const [reapplyPr, setReapplyPr] = useState<{ prId: string; title?: string } | null>(null);
  useEffect(() => {
    const open = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      if (detail.prId && (!detail.projectId || detail.projectId === projectId)) {
        setReapplyPr({ prId: detail.prId, title: detail.title });
      }
    };
    window.addEventListener("ontology:reapply-pr", open);
    return () => window.removeEventListener("ontology:reapply-pr", open);
  }, [projectId]);
  useEffect(() => {
    const open = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      if (detail.prId && (!detail.projectId || detail.projectId === projectId)) {
        setRevertPr({ prId: detail.prId, title: detail.title });
      }
    };
    window.addEventListener("ontology:revert-pr", open);
    return () => window.removeEventListener("ontology:revert-pr", open);
  }, [projectId]);
  const [showPullPreview, setShowPullPreview] = useState(false);
  const pullPending = usePullPending(
    projectId || undefined,
    resolveMutationActor(user?.userId || user?.email, user?.username).userId,
    syncMode === "private" && !!projectId,
  );
  const [openPRCount, setOpenPRCount] = useState(0);

  const startDraftCopySession = useCallback((
    targetProjectId: string,
    userId: string,
    options?: { showModal?: boolean; onReady?: () => void }
  ) => {
    if (!targetProjectId || !userId) { return; }
    if (isDesktop()) {
      options?.onReady?.();
      return;
    }

    let settled = false;

    const pollUntilReady = () => {
      const pollRef = options?.showModal ? draftCopyPollRef : autoDraftPollRef;
      if (pollRef.current) { clearTimeout(pollRef.current); }
      const startedAt = Date.now();
      let missing = 0;

      const giveUp = () => {
        if (settled) { return; }
        settled = true;
        if (options?.showModal) { setDraftCopyPhase('failed'); }
        else { setAutoDraftStatus('idle'); }
      };

      const tick = async () => {
        try {
          if (Date.now() - startedAt > DRAFT_COPY_MAX_WAIT_MS) { giveUp(); return; }
          const status = await draftTrackingService.getDraftCopyStatus(targetProjectId, userId);
          missing = status === 'NOT_FOUND' ? missing + 1 : 0;
          if (missing >= DRAFT_COPY_MAX_MISSING) { giveUp(); return; }
          if (status === 'READY') {
            if (settled) { return; }
            settled = true;
            options?.onReady?.();
            if (options?.showModal) {
              setDraftCopyPhase('ready');
              setTimeout(() => setDraftCopyPhase('idle'), 2000);
            } else {
              setAutoDraftStatus('ready');
              setTimeout(() => setAutoDraftStatus('idle'), 3000);
            }
            return;
          }
          if (status === 'FAILED') {
            if (settled) { return; }
            settled = true;
            if (options?.showModal) { setDraftCopyPhase('failed'); }
            else { setAutoDraftStatus('idle'); }
            return;
          }
          pollRef.current = setTimeout(tick, 2000);
        } catch {
          if (settled) { return; }
          settled = true;
          if (options?.showModal) { setDraftCopyPhase('failed'); }
        }
      };
      pollRef.current = setTimeout(tick, 2000);
    };

    draftTrackingService.getDraftCopyStatus(targetProjectId, userId).then((status) => {
      if (status === 'READY') {
        options?.onReady?.();
        return;
      }
      if (options?.showModal) { setDraftCopyFailureReason(undefined); setDraftCopyPhase('copying'); }
      else setAutoDraftStatus('copying');

      const beginCopy = () => {
        draftTrackingService.initiateDraftCopy(targetProjectId, userId)
          .then(({ tripleCount }) => {
            if (options?.showModal) setDraftCopyTripleCount(tripleCount);
            pollUntilReady();
          })
          .catch((err: any) => {
            if (options?.showModal) {
              if (err?.response?.status === 409 || (err?.message || '').includes('import')) {
                setDraftCopyPhase('import-blocked');
              } else {
                setDraftCopyFailureReason(serverReason(err, '') || undefined);
                setDraftCopyPhase('failed');
              }
            } else {
              setAutoDraftStatus('idle');
            }
          });
      };

      if (status === 'COPYING') {
        pollUntilReady();
      } else {
        beginCopy();
      }
    }).catch(() => { });
  }, []);

  const handleSwitchToDraftMode = useCallback(() => {
    setShowProPromptType(null);
    if (!projectId) return;
    const effectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;
    ontologyMutationService.setDraftRequired(false);
    startDraftCopySession(projectId, effectiveUserId, {
      showModal: true,
      onReady: () => {
        setSyncMode('private');
        ontologyMutationService.setRealTimeSync(false);
        localStorage.setItem(userScopedKey(`ontocode_sync_mode_${projectId}`), 'private');
        userPreferencesService.saveSyncMode(projectId, 'private');
        notificationService.info("Draft Mode Active", "Editing your private draft — changes won't affect others until you publish.");
      },
    });
  }, [projectId, user, startDraftCopySession]);

  const handlePullComplete = useCallback(() => {
    if (!projectId) return;
    notificationService.success("Pull Complete", "Public changes were merged into your draft.");
    fetchData(projectId, false);
    announceMutationApplied(projectId, [{ type: "draftPull" }], undefined, true);
    pullPending.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fetchData is declared further
  }, [projectId, pullPending.refresh]);

  useEffect(() => {
    if (!projectId) return;
    ontologyMutationService.setPublicEditDisabledHandler(() => {
      setRequireDraftForMembers(true);
      setShowProPromptType('draftRequired');
      const effectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;
      void loadDraftSettings(projectId, effectiveUserId);
    });
    return () => ontologyMutationService.setPublicEditDisabledHandler(null);
  }, [projectId, user?.userId, user?.username, loadDraftSettings, setRequireDraftForMembers]);

  const refreshOpenPRCount = useCallback(async () => {
    if (!projectId) return;
    try {
      const res = await apiClient.get<any>(`/api/ontology/${projectId}/draft-prs?status=OPEN`);
      const data = res?.data || res;
      setOpenPRCount(Number(data.openCount ?? (data.prs?.length ?? 0)));
    } catch {
    }
  }, [projectId]);

  useEffect(() => {
    if (projectId && (canReviewPR || canRaisePR)) refreshOpenPRCount();
  }, [projectId, canReviewPR, canRaisePR]);

  const [backgroundImportActive, setBackgroundImportActive] = useState(false);
  const [backgroundImportProgress, setBackgroundImportProgress] = useState<number | undefined>(undefined);
  const [projectImportStatuses, setProjectImportStatuses] = useState<{
    [projectId: string]: { type: string; status: string; progress?: number; metadata?: Record<string, unknown> };
  }>({});
  const [showQueueStatus, setShowQueueStatus] = useState(false);
  const [queuePosition, setQueuePosition] = useState<number | undefined>(undefined);
  const [totalInQueue, setTotalInQueue] = useState<number | undefined>(undefined);
  const [estimatedWaitTimeMs, setEstimatedWaitTimeMs] = useState<number | undefined>(undefined);
  const [inImportQueue, setInImportQueue] = useState(false);
  const [importReadyToBrowse, setImportReadyToBrowse] = useState(false);
  const [loadFailure, setLoadFailure] = useState<{ message: string; projectId?: string } | null>(null);
  const collaborationPanelRef = useRef<CollaborationPanelRef>(null);
  const [showOpenDialog, setShowOpenDialog] = useState(false);
  const [activeOntologySubTab, setActiveOntologySubTab] = useState("prefixes");
  const [importMode, setImportMode] = useState<"full" | "incremental" | "diff">("full");
  const [partitionStrategy, setPartitionStrategy] = useState<"none" | "namespace">("none");
  const [isCreateIndividualModalOpen, setCreateIndividualModalOpen] = useState(false);
  const [isCreateIndividualForClassOpen, setCreateIndividualForClassOpen] = useState(false);
  const [isAddAnnotationDialogOpen, setAddAnnotationDialogOpen] = useState(false);
  const [isEditAnnotationDialogOpen, setEditAnnotationDialogOpen] = useState(false);
  const [isEditOntologyIRIDialogOpen, setEditOntologyIRIDialogOpen] = useState(false);
  const [isEditEntityIRIDialogOpen, setIsEditEntityIRIDialogOpen] = useState(false);
  const [editEntityIRITarget, setEditEntityIRITarget] = useState<SelectableItem | null>(null);
  const [isGCIEditorDialogOpen, setGCIEditorDialogOpen] = useState(false);
  const [editGCIData, setEditGCIData] = useState<{
    subClass: string;
    superClass: string;
    value: string;
    index: number;
  } | null>(null);
  const [editAnnotationData, setEditAnnotationData] = useState<{
    propertyIri: string;
    currentValue: string;
    entityId: string;
    language?: string;
    datatype?: string;
    originalPropertyIri?: string;
  } | null>(null);
  const [isAddClassDialogOpen, setAddClassDialogOpen] = useState(false);
  const [addClassType, setAddClassType] = useState<"subclass" | "sibling">("subclass");
  const [classParentLabel, setClassParentLabel] = useState("owl:Thing");
  const [isAddPropertyDialogOpen, setAddPropertyDialogOpen] = useState(false);
  const [addPropertyType, setAddPropertyType] = useState<"subproperty" | "sibling" | "root">("root");
  const [propertyParentLabel, setPropertyParentLabel] = useState("owl:topObjectProperty");
  const [isAddDatatypeDialogOpen, setAddDatatypeDialogOpen] = useState(false);
  const [isKeyboardShortcutsDialogOpen, setKeyboardShortcutsDialogOpen] = useState(false);
  const [isEntityPreferencesDialogOpen, setEntityPreferencesDialogOpen] = useState(false);
  const classHierarchyRefreshInFlight = useRef(false);
  const lastClassHierarchyRefreshAt = useRef(0);
  const classHierarchyRefreshRetryCount = useRef(0);
  const classHierarchyRefreshQueued = useRef(false);

  useEffect(() => {
    hasUserSelectedFileRef.current = hasUserSelectedFile;
  }, [hasUserSelectedFile]);

  const { preferences, updatePreferences } = useEntityPreferences();
  const [swrlDraftRevision, setSwrlDraftRevision] = useState(0);

  const [isClassSelectorOpen, setIsClassSelectorOpen] = useState(false);
  const [isPropertyExpressionDialogOpen, setIsPropertyExpressionDialogOpen] = useState(false);
  const [isObjectPropertyExpressionDialogOpen, setIsObjectPropertyExpressionDialogOpen] = useState(false);
  const [isClassExpressionDialogOpen, setIsClassExpressionDialogOpen] = useState(false);
  const [selectorTarget, setSelectorTarget] = useState<
    "domain" | "range" | "subProperty" | "inverse" | "disjoint" | "equivalent" | null
  >(null);
  const [selectorEditingItem, setSelectorEditingItem] = useState<string | null>(null);
  const [selectorAllowedTabs, setSelectorAllowedTabs] = useState<TabType[]>(['hierarchy', 'objectRestriction', 'classExpression']);
  const [selectorInitialTab, setSelectorInitialTab] = useState<TabType>('hierarchy');

  const [isAnnotationDomainDialogOpen, setIsAnnotationDomainDialogOpen] = useState(false);
  const [isAnnotationRangeDialogOpen, setIsAnnotationRangeDialogOpen] = useState(false);
  const [isAnnotationSuperpropertyDialogOpen, setIsAnnotationSuperpropertyDialogOpen] = useState(false);

  const [isDataPropertyRangeDialogOpen, setIsDataPropertyRangeDialogOpen] = useState(false);

  const [publishConflictDialog, setPublishConflictDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    conflicts: Array<{
      entityIRI: string;
      entityLabel?: string;
      changedBy?: string;
      yourAxioms?: string;
      mainAxioms?: string;
    }>;
    onForce: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    conflicts: [],
    onForce: () => { },
  });
  const [conflictResolutions, setConflictResolutions] = useState<Record<string, string>>({});

  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    onCancel?: () => void;
    confirmLabel?: string;
    cancelLabel?: string;
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => { },
    onCancel: undefined,
    confirmLabel: undefined,
    cancelLabel: undefined,
  });

  const isMutatingRef = useRef(false);

  const [deleteClassDialog, setDeleteClassDialog] = useState<{
    isOpen: boolean;
    iri: string;
    label: string;
  }>({ isOpen: false, iri: "", label: "" });

  const [unsavedChangesDialog, setUnsavedChangesDialog] = useState<{
    isOpen: boolean;
    onLeave: () => void;
  }>({
    isOpen: false,
    onLeave: () => { },
  });

  const [duplicatePrompt, setDuplicatePrompt] = useState<{
    isOpen: boolean;
    requestId: string | null;
    fileName: string;
    context: "project" | "ontology";
    projectId?: string;
    ownerEmail?: string;
    defaultCopyName?: string;
    detail?: string;
    allowOpenExisting?: boolean;
    error?: string;
  }>({
    isOpen: false,
    requestId: null,
    fileName: "",
    context: "project",
    projectId: undefined,
    ownerEmail: undefined,
    defaultCopyName: undefined,
    detail: undefined,
    allowOpenExisting: true,
    error: undefined,
  });
  const [duplicateCopyName, setDuplicateCopyName] = useState("");
  const [duplicateCopyError, setDuplicateCopyError] = useState<string | null>(null);
  const [duplicateCopySubmitting, setDuplicateCopySubmitting] = useState(false);

  const [selectedClassForIndividuals, setSelectedClassForIndividuals] = useState<TreeNode | null>(null);
  const [classInstances, setClassInstances] = useState<Individual[]>([]);
  const [classInstancesLoading, setClassInstancesLoading] = useState(false);
  const classInstancesRequestIdRef = useRef(0);
  const [classInstancesQuery, setClassInstancesQuery] = useState("");
  const [classInstancesView, setClassInstancesView] = useState<"direct" | "inferred" | "all">("direct");
  const [classTreeSearchQuery, setClassTreeSearchQuery] = useState("");
  const [selectedClassIndividual, setSelectedClassIndividual] = useState<Individual | null>(null);
  const [selectedClassIndividualDetails, setSelectedClassIndividualDetails] = useState<Individual | null>(null);
  const [selectedClassIndividualLoading, setSelectedClassIndividualLoading] = useState(false);
  const [classIndividualInfoTab, setClassIndividualInfoTab] = useState<"annotations" | "usage">("annotations");
  const [classIndividualUsages, setClassIndividualUsages] = useState<any[]>([]);
  const [classIndividualUsageLoading, setClassIndividualUsageLoading] = useState(false);
  const [classInstanceCounts, setClassInstanceCounts] = useState<
    Record<string, { direct?: number; inferred?: number; total?: number }>
  >({});
  const [hierarchyViewModes, setHierarchyViewModes] = useState<Record<string, "asserted" | "inferred">>({
    Classes: "asserted",
    ObjectProperties: "asserted",
    DataProperties: "asserted",
    AnnotationProperties: "asserted",
    Individuals: "asserted",
    Datatypes: "asserted",
  });
  const [hierarchyDisplayMode, setHierarchyDisplayMode] = useState<"label" | "id" | "annotation" | "custom">(
    () => userPreferencesService.getDisplayMode()
  );
  const [hierarchyAnnotationPropIri, setHierarchyAnnotationPropIri] = useState<string>(
    () => userPreferencesService.getAnnotationPropIri()
  );
  const [hierarchyCustomTemplate, setHierarchyCustomTemplate] = useState<string>(
    () => userPreferencesService.getCustomTemplate()
  );
  const [hierarchyAnnotationProperties, setHierarchyAnnotationProperties] = useState<Array<{ id: string; label: string }>>([]);
  const [hierarchyAnnotationValues, setHierarchyAnnotationValues] = useState<Map<string, string>>(new Map());
  const [hierarchyImportsScope, setHierarchyImportsScope] = useState<"active" | "closure">("active");
  const fetchedAnnotationIrisRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    userPreferencesService.saveDisplayPreferences(hierarchyDisplayMode, hierarchyAnnotationPropIri, hierarchyCustomTemplate);
  }, [hierarchyDisplayMode, hierarchyAnnotationPropIri, hierarchyCustomTemplate]);
  const [isClassIndividualAnnotationDialogOpen, setClassIndividualAnnotationDialogOpen] = useState(false);
  const [isClassIndividualTypeDialogOpen, setClassIndividualTypeDialogOpen] = useState(false);
  const [isClassIndividualPropertyDialogOpen, setClassIndividualPropertyDialogOpen] = useState(false);
  const [classIndividualPropertyIsObject, setClassIndividualPropertyIsObject] = useState(true);
  const [classIndividualSameDiffDialog, setClassIndividualSameDiffDialog] = useState<null | { mode: "same" | "different" }>(null);
  const [classIndividualCandidateIndividuals, setClassIndividualCandidateIndividuals] = useState<Individual[]>([]);
  const [dlQuery, setDlQuery] = useState("Pizza and hasTopping some MozzarellaTopping");
  const [dlQueryResults, setDlQueryResults] = useState<string[] | null>(null);
  const [isDlQueryLoading, setIsDlQueryLoading] = useState(false);

  const [classHierarchy, setClassHierarchy] = useState<TreeNode[]>([]);
  const classHierarchyRef = useRef<TreeNode[]>([]);
  useEffect(() => {
    classHierarchyRef.current = classHierarchy;
  }, [classHierarchy]);
  const [topLevelTruncated, setTopLevelTruncated] = useState(false);
  const [topLevelTotal, setTopLevelTotal] = useState(0);
  const [isLoadingMoreTopLevel, setIsLoadingMoreTopLevel] = useState(false);
  const [isHierarchyLoading, setIsHierarchyLoading] = useState(false);
  const [isMetadataLoading, setIsMetadataLoading] = useState(false);
  const [isPropertiesLoading, setIsPropertiesLoading] = useState(false);
  const [isIndividualsLoading, setIsIndividualsLoading] = useState(false);
  const [isAnnotationPropertiesLoading, setIsAnnotationPropertiesLoading] = useState(false);
  const [isDatatypesLoading, setIsDatatypesLoading] = useState(false);
  const [inferredClassHierarchy, setInferredClassHierarchy] = useState<TreeNode[]>([]);
  const inferredClassHierarchyAttemptedKeyRef = useRef<string | null>(null);
  const inferredClassSnapshotRef = useRef<ReasonerSnapshot | null>(null);
  const [objectProperties, setObjectProperties] = useState<Property[]>([]);
  const [objectPropertyHierarchy, setObjectPropertyHierarchy] = useState<any[]>([]);
  const [inferredObjectPropertyHierarchy, setInferredObjectPropertyHierarchy] = useState<TreeNode[]>([]);
  const inferredObjectPropertyLoadKeyRef = useRef<string | null>(null);
  const [dataProperties, setDataProperties] = useState<Property[]>([]);
  const [dataPropertyHierarchy, setDataPropertyHierarchy] = useState<any[]>([]);
  const [inferredDataPropertyHierarchy, setInferredDataPropertyHierarchy] = useState<TreeNode[]>([]);
  const inferredDataPropertyLoadKeyRef = useRef<string | null>(null);
  const [annotationProperties, setAnnotationProperties] = useState<AnnotationProperty[]>([]);
  const [annotationPropertyHierarchy, setAnnotationPropertyHierarchy] = useState<TreeNode[]>([]);
  const [inferredAnnotationPropertyHierarchy, setInferredAnnotationPropertyHierarchy] = useState<TreeNode[]>([]);
  const [importClosureMap, setImportClosureMap] = useState<Record<string, Array<{ iri: string; children?: any[] }>>>({});
  const [individuals, setIndividuals] = useState<Individual[]>([]);
  const [inferredIndividuals, setInferredIndividuals] = useState<Individual[]>([]);
  const [datatypes, setDatatypes] = useState<Datatype[]>([]);
  const [inferredDatatypes, setInferredDatatypes] = useState<Datatype[]>([]);

  const [listOfFiles, setListOfFiles] = useState<FileInfo[]>([]);
  const [projectFiles, setProjectFiles] = useState<FileInfo[]>([]);
  const [myFiles, setMyFiles] = useState<FileInfo[]>([]);
  const [sharedFiles, setSharedFiles] = useState<FileInfo[]>([]);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [activeFileName, setActiveFileName] = useState<string | null>(null);
  const [deleteFileDialog, setDeleteFileDialog] = useState<{ isOpen: boolean; projectId: string; fileName: string }>({
    isOpen: false,
    projectId: "",
    fileName: "",
  });
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);
  const [shareFileId, setShareFileId] = useState<string | null>(null);
  const [isCurrentFileShared, setIsCurrentFileShared] = useState(false);
  const [isMergeWizardOpen, setMergeWizardOpen] = useState(false);
  const [isHistoryPanelOpen, setIsHistoryPanelOpen] = useState(false);
  const [isReleaseNotesOpen, setIsReleaseNotesOpen] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const [isUserGuideOpen, setIsUserGuideOpen] = useState(false);
  const [isLicensesOpen, setIsLicensesOpen] = useState(false);

  useEffect(() => {
    import("../utils/appVersion").then(({ getAppVersion }) => {
      getAppVersion().then((v) => {
        setAppVersion(v || "");
        if (!v || isDemoBuild()) return;
        const lastSeen = localStorage.getItem("ontocode_release_notes_seen") || "";
        if (lastSeen !== v) {
          setIsReleaseNotesOpen(true);
        }
      }).catch(() => setAppVersion(""));
    });
  }, []);
  const [showCollaborationPanel, setShowCollaborationPanel] = useState(false);

  useEffect(() => {
    if (showCollaborationPanel && isCloudDeployment && !subscription.canAccessFeature('hasAdvancedCollaboration')) {
      console.log("[Dashboard] 🛡️ Closing collaboration panel due to permission change");
      setShowCollaborationPanel(false);
      showToast("Collaboration is no longer available on your current plan. Upgrade to resume.", "info");
    }
  }, [subscription, isCloudDeployment, showCollaborationPanel]);

  const [visibleMainTabs, setVisibleMainTabs] = useState([
    ...(isDemoBuild() ? ["Graph", "SWRL"] : []),
    "ActiveOntology",
    "Entities",
    "IndividualsByClass",
    "DLQuery",
    "SPARQL",
    "Reasoner",
    "CodeView",
  ]);
  useEffect(() => {
    document.querySelector('[data-main-tab-active="true"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [mainTab, visibleMainTabs]);
  const [showCodeAssistant, setShowCodeAssistant] = useState(false);
  const [showLabelOverlay, setShowLabelOverlayState] = useState(getStoredShowLabelOverlay);
  const setShowLabelOverlay = useCallback((value: boolean) => {
    setStoredShowLabelOverlay(value);
    setShowLabelOverlayState(value);
  }, []);
  const codeAssistantResize = useResizablePanelWidth(420, 280, 800);
  const [showPluginMarketplace, setShowPluginMarketplace] = useState(false);
  const [hasPluginUpdates, setHasPluginUpdates] = useState(false);
  const [installedPlugins, setInstalledPlugins] = useState<Set<string>>(new Set());
  const [pluginLoadingStates, setPluginLoadingStates] = useState<
    Record<string, { loading: boolean; error: string | null }>
  >({});

  const [codeViewFormat, setCodeViewFormat] = useState<
    "rdfxml" | "turtle" | "ntriples" | "owlxml" | "manchester" | "functional" | "jsonld"
  >("rdfxml");
  const [codeViewContent, setCodeViewContent] = useState<string>("");
  const citationViewRef = useRef({ projectId, codeViewFormat, codeViewContent });
  citationViewRef.current = { projectId, codeViewFormat, codeViewContent };
  const [codeViewLoading, setCodeViewLoading] = useState(false);
  const [highlightedLineNumbers, setHighlightedLineNumbers] = useState<Map<number, { startCol: number; endCol: number } | "full"> | undefined>(undefined);
  const [codeViewRefreshing, setCodeViewRefreshing] = useState(false);
  const highlightClearTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [recoveryVersion, setRecoveryVersion] = useState(0);
  const [codeViewTruncation, setCodeViewTruncation] = useState<{ totalChars: number; previewLines: number } | null>(null);
  const [codeViewPage, setCodeViewPage] = useState<CodeViewPageWindow | null>(null);

  const [activeExportPill, setActiveExportPill] = useState<{ projectId: string; filename: string } | null>(null);
  useEffect(() => {
    const onExportStatus = (e: Event) => {
      const detail = (e as CustomEvent).detail as
        | { projectId: string; filename: string; status: "started" | "completed" | "cancelled" | "failed" }
        | undefined;
      if (!detail) return;
      if (detail.status === "started") {
        setActiveExportPill({ projectId: detail.projectId, filename: detail.filename });
      } else {
        setActiveExportPill((prev) => (prev && prev.projectId === detail.projectId ? null : prev));
      }
    };
    window.addEventListener("ontocode:export-status", onExportStatus);
    return () => window.removeEventListener("ontocode:export-status", onExportStatus);
  }, []);
  const [hasLocalCodeViewChanges, setHasLocalCodeViewChanges] = useState(false);
  const [codeViewHasUnsavedEdits, setCodeViewHasUnsavedEdits] = useState(false);
  const codeViewHasUnsavedEditsRef = useRef(false);
  codeViewHasUnsavedEditsRef.current = codeViewHasUnsavedEdits;
  const [codeViewSyntaxError, setCodeViewSyntaxError] = useState<string | null>(null);
  const [codeViewSourceVersion, setCodeViewSourceVersion] = useState<number | null>(null);
  const [codeViewSaveError, setCodeViewSaveError] = useState<string | null>(null);
  const [codeViewSaveConflict, setCodeViewSaveConflict] = useState(false);
  const [codeViewLargeReduction, setCodeViewLargeReduction] = useState<{ oldCount: number; newCount: number } | null>(null);
  const [savingCodeView, setSavingCodeView] = useState(false);
  const lastCodeViewSaveContentRef = useRef<string>("");
  const [codeViewLintIssues, setCodeViewLintIssues] = useState<LintIssue[]>([]);
  const [codeViewLintIsPostSaveWarning, setCodeViewLintIsPostSaveWarning] = useState(false);
  const acknowledgedUnsatisfiableRef = useRef<Set<string>>(new Set());
  const codeHighlighterRef = useRef<CodeHighlighterHandle>(null);
  const [citationJustInserted, setCitationJustInserted] = useState(false);
  const [showCitationPicker, setShowCitationPicker] = useState(false);
  const [showManualCitationDialog, setShowManualCitationDialog] = useState(false);
  const [pendingCitation, setPendingCitation] = useState<any | null>(null);
  const [citationInsertionMode, setCitationInsertionMode] = useState(false);
  const [citationRemovalMode, setCitationRemovalMode] = useState(false);
  const [selectedInsertionLine, setSelectedInsertionLine] = useState<number | null>(null);

  const [selectedReasoner, setSelectedReasoner] = useState<string>("HermiT");
  const [reasonerAdvice, setReasonerAdvice] = useState<string | null>(null);
  const [isReasonerRunning, setIsReasonerRunning] = useState(false);
  const [isReasonerSynced, setIsReasonerSynced] = useState(false);
  const isReasonerSyncedRef = useRef(isReasonerSynced);
  isReasonerSyncedRef.current = isReasonerSynced;
  const [reasonerResults, setReasonerResults] = useState<any>(null);
  const [inferredAxioms, setInferredAxioms] = useState<any[]>([]);
  const [inferredAxiomsTotal, setInferredAxiomsTotal] = useState(0);
  const [isReasonerLoading, setIsReasonerLoading] = useState(false);
  const [isConsistencyLoading, setIsConsistencyLoading] = useState(false);
  const [consistencyResult, setConsistencyResult] = useState<any | null>(null);
  const [explanationState, setExplanationState] = useState<{
    open: boolean;
    loading: boolean;
    data: any;
    error: string | null;
  }>({ open: false, loading: false, data: null, error: null });
  const explanationDismissedRef = useRef(false);
  const explanationRequestIdRef = useRef(0);
  const [isReasonerSettingsOpen, setIsReasonerSettingsOpen] = useState(false);

  const currentHierarchyViewMode = hierarchyViewModes[entitiesTab] || "asserted";

  const isEntitiesSectionLoading = useMemo(() => {
    switch (entitiesTab) {
      case "Classes":
        return isHierarchyLoading;
      case "ObjectProperties":
      case "DataProperties":
        return isPropertiesLoading;
      case "Individuals":
        return isIndividualsLoading;
      case "AnnotationProperties":
        return isAnnotationPropertiesLoading;
      case "Datatypes":
        return isDatatypesLoading;
      default:
        return false;
    }
  }, [
    entitiesTab,
    isHierarchyLoading,
    isPropertiesLoading,
    isIndividualsLoading,
    isAnnotationPropertiesLoading,
    isDatatypesLoading,
  ]);

  const backgroundLoadingSections = useMemo(() => {
    const parts: string[] = [];
    if (isHierarchyLoading) parts.push("classes");
    if (isMetadataLoading) parts.push("ontology metadata");
    if (isPropertiesLoading) parts.push("properties");
    if (isIndividualsLoading) parts.push("individuals");
    if (isAnnotationPropertiesLoading) parts.push("annotation properties");
    if (isDatatypesLoading) parts.push("datatypes");
    return parts;
  }, [
    isHierarchyLoading,
    isMetadataLoading,
    isPropertiesLoading,
    isIndividualsLoading,
    isAnnotationPropertiesLoading,
    isDatatypesLoading,
  ]);

  const sectionBarSections = useMemo(() => {
    if (isInitialLoading || showLoadingChoice) return [];
    const list =
      mainTab === "Entities"
        ? backgroundLoadingSections.filter((s) => s !== "ontology metadata")
        : backgroundLoadingSections;
    return list;
  }, [isInitialLoading, showLoadingChoice, mainTab, backgroundLoadingSections]);

  const showSectionLoadingBar = useDebouncedVisible(sectionBarSections.length > 0, {
    showDelayMs: 180,
    minVisibleMs: 400,
  });

  const lastSectionBarLabelsRef = useRef<string[]>([]);
  if (sectionBarSections.length > 0) {
    lastSectionBarLabelsRef.current = sectionBarSections;
  }
  const sectionBarLabels =
    sectionBarSections.length > 0 ? sectionBarSections : lastSectionBarLabelsRef.current;
  const [sectionBarMounted, setSectionBarMounted] = useState(false);
  useEffect(() => {
    if (showSectionLoadingBar && sectionBarLabels.length > 0) {
      setSectionBarMounted(true);
      return;
    }
    if (!showSectionLoadingBar) {
      const t = setTimeout(() => setSectionBarMounted(false), 320);
      return () => clearTimeout(t);
    }
  }, [showSectionLoadingBar, sectionBarLabels.length]);

  const entitiesTabs = useMemo(() => [
    {
      id: "Classes",
      label: "Classes",
      icon: Package,
      count: Math.max(
        Number((metadata as any)?.classCount) || 0,
        classHierarchy.length > 0 ? countNodes(classHierarchy) : 0,
      ),
      theme: "bg-gradient-to-b from-[#F5F0E6] to-[#E1C688] text-black border-[#D6C9AD]",
    },
    {
      id: "ObjectProperties",
      label: "Object properties",
      icon: Share2,
      count:
        hierarchyViewModes.ObjectProperties === "inferred"
          ? countNodes(
            inferredObjectPropertyHierarchy.length > 0
              ? inferredObjectPropertyHierarchy
              : Array.isArray(reasonerResults?.objectPropertyHierarchy)
                ? reasonerResults.objectPropertyHierarchy
                : [],
          )
          : (() => {
            const metaCount = Number((metadata as any)?.objectPropertyCount) || 0;
            const treeCount =
              !isPropertiesLoading && objectPropertyHierarchy.length > 0
                ? countNodes(objectPropertyHierarchy)
                : 0;
            return Math.max(metaCount, treeCount);
          })(),
      theme: "bg-gradient-to-b from-blue-300 to-blue-500 text-white border-blue-600",
    },
    {
      id: "DataProperties",
      label: "Data properties",
      icon: Database,
      count:
        hierarchyViewModes.DataProperties === "inferred"
          ? countNodes(
            inferredDataPropertyHierarchy.length > 0
              ? inferredDataPropertyHierarchy
              : Array.isArray(reasonerResults?.dataPropertyHierarchy)
                ? reasonerResults.dataPropertyHierarchy
                : [],
          )
          : (() => {
            const metaCount = Number((metadata as any)?.dataPropertyCount) || 0;
            const treeCount =
              !isPropertiesLoading && dataPropertyHierarchy.length > 0
                ? countNodes(dataPropertyHierarchy)
                : 0;
            return Math.max(metaCount, treeCount);
          })(),
      theme: "bg-gradient-to-b from-green-300 to-green-500 text-white border-green-600",
    },
    {
      id: "AnnotationProperties",
      label: "Annotation properties",
      icon: Tag,
      count: !isAnnotationPropertiesLoading
        ? annotationProperties.length ||
        (annotationPropertyHierarchy.length > 0 ? countNodes(annotationPropertyHierarchy) : 0) ||
        (metadata as any)?.annotationPropertyCount ||
        0
        : (metadata as any)?.annotationPropertyCount ?? undefined,
      theme: "bg-gradient-to-b from-orange-300 to-orange-500 text-white border-orange-600",
    },
    {
      id: "Datatypes",
      label: "Datatypes",
      icon: Settings,
      count: !isDatatypesLoading
        ? datatypes.length || (metadata as any)?.datatypeCount || 0
        : (metadata as any)?.datatypeCount || 0,
      theme: "bg-gradient-to-b from-red-300 to-red-500 text-white border-red-600",
    },
    {
      id: "Individuals",
      label: "Individuals",
      icon: Eye,
      count: !isIndividualsLoading
        ? individuals.length || (metadata as any)?.individualCount || 0
        : (metadata as any)?.individualCount ?? undefined,
      theme: "bg-gradient-to-b from-purple-300 to-purple-500 text-white border-purple-600",
    },
  ], [
    metadata, classHierarchy, hierarchyViewModes,
    inferredObjectPropertyHierarchy, reasonerResults, isPropertiesLoading, objectPropertyHierarchy,
    inferredDataPropertyHierarchy, dataPropertyHierarchy,
    isAnnotationPropertiesLoading, annotationProperties, annotationPropertyHierarchy,
    isDatatypesLoading, datatypes,
    isIndividualsLoading, individuals,
  ]);
  const activeTheme = entitiesTabs.find((t) => t.id === entitiesTab)?.theme;

  const sourceData = React.useMemo(() => {
    console.log("[Dashboard sourceData] entitiesTab:", entitiesTab);
    console.log("[Dashboard sourceData] hierarchyViewModes.Classes:", hierarchyViewModes.Classes);
    console.log("[Dashboard sourceData] classHierarchy:", classHierarchy);
    console.log("[Dashboard sourceData] classHierarchy length:", classHierarchy.length);
    console.log("[Dashboard sourceData] classHierarchy first element:", classHierarchy[0]);

    switch (entitiesTab) {
      case "Classes":
        if (hierarchyViewModes.Classes === "inferred") {
          const inferred =
            inferredClassHierarchy.length > 0
              ? inferredClassHierarchy
              : Array.isArray(reasonerResults?.classHierarchyTree)
                ? reasonerResults.classHierarchyTree
                : Array.isArray(reasonerResults?.classHierarchy)
                  ? reasonerResults.classHierarchy
                  : [];

          console.log(
            "[Dashboard] Using inferred class hierarchy, length:",
            Array.isArray(inferred) ? inferred.length : 0,
          );
          return Array.isArray(inferred) ? inferred : [];
        }
        console.log("[Dashboard] Using asserted class hierarchy, length:", classHierarchy.length);
        console.log("[Dashboard] Returning classHierarchy:", classHierarchy);
        return classHierarchy;
      case "ObjectProperties":
        console.log(
          inferredObjectPropertyHierarchy,
          "[Dashboard] Hierarchy view mode for ObjectProperties:",
          hierarchyViewModes.ObjectProperties,
        );
        const objPropData =
          hierarchyViewModes.ObjectProperties === "inferred"
            ? inferredObjectPropertyHierarchy.length > 0
              ? inferredObjectPropertyHierarchy
              : Array.isArray(reasonerResults?.objectPropertyHierarchy)
                ? reasonerResults.objectPropertyHierarchy
                : []
            : objectPropertyHierarchy;
        return Array.isArray(objPropData) ? objPropData : [];
      case "DataProperties":
        const dataPropData =
          hierarchyViewModes.DataProperties === "inferred"
            ? inferredDataPropertyHierarchy.length > 0
              ? inferredDataPropertyHierarchy
              : Array.isArray(reasonerResults?.dataPropertyHierarchy)
                ? reasonerResults.dataPropertyHierarchy
                : []
            : dataPropertyHierarchy;
        return Array.isArray(dataPropData) ? dataPropData : [];
      case "AnnotationProperties": {
        const base =
          hierarchyViewModes.AnnotationProperties === "inferred"
            ? inferredAnnotationPropertyHierarchy.length > 0
              ? inferredAnnotationPropertyHierarchy
              : annotationPropertyHierarchy.length > 0
                ? annotationPropertyHierarchy
                : annotationProperties
            : annotationPropertyHierarchy.length > 0
              ? annotationPropertyHierarchy
              : annotationProperties;
        return Array.isArray(base) ? base : [];
      }
      case "Individuals":
        return hierarchyViewModes.Individuals === "inferred"
          ? inferredIndividuals.length > 0
            ? inferredIndividuals
            : individuals
          : individuals;
      case "Datatypes":
        return hierarchyViewModes.Datatypes === "inferred"
          ? inferredDatatypes.length > 0
            ? inferredDatatypes
            : datatypes
          : datatypes;
      default:
        return [];
    }
  }, [
    entitiesTab,
    classHierarchy,
    inferredClassHierarchy,
    objectPropertyHierarchy,
    dataPropertyHierarchy,
    inferredObjectPropertyHierarchy,
    inferredDataPropertyHierarchy,
    annotationPropertyHierarchy,
    inferredAnnotationPropertyHierarchy,
    inferredIndividuals,
    inferredDatatypes,
    hierarchyViewModes.Classes,
    hierarchyViewModes.ObjectProperties,
    hierarchyViewModes.DataProperties,
    hierarchyViewModes.AnnotationProperties,
    hierarchyViewModes.Individuals,
    hierarchyViewModes.Datatypes,
    annotationProperties,
    individuals,
    datatypes,
    reasonerResults,
  ]);

  const filteredData = React.useMemo(() => {
    const perfStart = performance.now();
    let perfNodesVisited = 0;
    const trimmedQuery = searchQuery.trim();
    const lowercasedQuery = trimmedQuery.toLowerCase();
    const serverMatchIds =
      serverSearch &&
      serverSearch.key ===
        buildSearchKey(
          entitiesTab,
          trimmedQuery,
          false,
          false,
          hierarchyImportsScope,
        )
        ? serverSearch.ids
        : null;

    const matchesQuery = (item: SelectableItem) => {
      if (!trimmedQuery) return true;
      if (serverMatchIds && serverMatchIds.has(item.id)) return true;
      const haystack = `${item.label || ""} ${item.id || ""}`;
      return haystack.toLowerCase().includes(lowercasedQuery);
    };

    const filterRecursively = (items: SelectableItem[]): SelectableItem[] => {
      if (!Array.isArray(items)) {
        console.warn("[Dashboard] filterRecursively received non-array:", items);
        return [];
      }

      const results: SelectableItem[] = [];
      for (const item of items) {
        perfNodesVisited++;
        if (!item || !item.id) continue;

        const children = Array.isArray((item as any).children) ? (item as any).children : [];

        if (!trimmedQuery) {
          results.push(item);
          continue;
        }

        const selfMatch = matchesQuery(item);
        const childResults = children.length > 0 ? filterRecursively(children) : [];

        if (selfMatch) {
          const subtree = children;
          results.push({
            ...item,
            children: subtree,
            hasChildren: subtree.length > 0 || Boolean((item as any).hasChildren),
          } as any);
        } else if (childResults.length > 0) {
          results.push({ ...item, children: childResults, hasChildren: true } as any);
        }
      }
      return results;
    };

    if (!Array.isArray(sourceData)) {
      console.warn("[Dashboard] sourceData is not an array:", sourceData);
      return [];
    }

    const result = filterRecursively(sourceData);
    const perfDuration = performance.now() - perfStart;
    if (perfDuration > 50 || perfNodesVisited > 5000) {
      console.log(
        `[PERF] Dashboard hierarchy filter ("${trimmedQuery}"): visited ${perfNodesVisited} tree nodes in ${perfDuration.toFixed(1)}ms`,
      );
    }
    return result;
  }, [searchQuery, sourceData, entitiesTab, serverSearch, hierarchyImportsScope]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    const ids: string[] = [];
    const walk = (items: SelectableItem[]) => {
      if (!Array.isArray(items)) return;
      for (const item of items) {
        if (!item?.id) continue;
        const kids = Array.isArray((item as any).children) ? (item as any).children : [];
        if (kids.length > 0) {
          ids.push(item.id);
          walk(kids);
        }
      }
    };
    walk(filteredData as SelectableItem[]);
    if (ids.length === 0) return;

    setExpandedNodes((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const id of ids) {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      return changed ? Array.from(next) : prev;
    });
  }, [searchQuery, filteredData]);

  const fetchReasonerBundle = useCallback(
    async (reasonerType: string, shouldStop?: () => boolean, signal?: AbortSignal) => {
      if (!projectId) {
        throw new Error("No ontology loaded");
      }

      const startedProjectId = projectId;
      const encodedProjectId = encodeURIComponent(projectId);
      const draftUserId = isDraftScopeActive() ? resolveMutationActor().userId : undefined;

      const startResponse: any = await apiClient.post(`/plugin-service/api/reasoner/${encodedProjectId}/classify`, {
        reasonerType,
        ...(draftUserId ? { userId: draftUserId } : {}),
      });

      const startData = startResponse?.data ?? startResponse;

      if (startData?.taskId) {
        const taskId = String(startData.taskId);
        const MAX_POLL_TIME = 1_800_000;

        const pollForResult = async (): Promise<any> => {
          try {
            return await waitForReasoningJob(startedProjectId, taskId, {
              maxWaitMs: MAX_POLL_TIME,
              push: startData?.async === true,
              signal: anySignal(reasonerJobAbortRef.current.signal, signal),
              cancelUrl: startData?.cancelUrl
                ? `/plugin-service${startData.cancelUrl}`
                : startData?.async === true
                  ? dlQueryJobUrl(taskId)
                  : undefined,
              isStale: () =>
                shouldStop?.() === true || !isMountedRef.current || currentProjectIdRef.current !== startedProjectId,
              fetchJob: async () => {
                const statusResp: any = await apiClient.get(
                  `/plugin-service/api/reasoner/${encodedProjectId}/classify/status/${taskId}`,
                );
                return statusResp?.data ?? statusResp;
              },
            });
          } catch (error) {
            if (isReasoningJobCancelled(error)) {
              throw new Error("Classification was cancelled");
            }
            if (error instanceof ReasoningJobTimeoutError) {
              throw new Error("Classification timed out after 30 minutes");
            }
            if (error instanceof ReasoningJobFailedError) {
              throw new Error(error.job ? error.job.error || "Classification failed" : error.message);
            }
            throw error;
          }
        };

        const classificationResponse = await pollForResult();
        return combineReasonerResults(classificationResponse);
      }

      return combineReasonerResults(startResponse);
    },
    [projectId],
  );

  const normalizeHierarchyNode = useCallback((node: any): any => {
    const id = node.id || node.iri;
    const children = Array.isArray(node.children) ? node.children.map(normalizeHierarchyNode) : [];
    const hasChildren = node.hasChildren !== undefined ? node.hasChildren : children.length > 0;
    let label = node.label;
    if (!label && id === "http://www.w3.org/2002/07/owl#Nothing") label = "owl:Nothing";
    if (!label && id === "http://www.w3.org/2002/07/owl#Thing") label = "owl:Thing";
    const isUnsatisfiable =
      node.isUnsatisfiable === true || id === "http://www.w3.org/2002/07/owl#Nothing";
    return { ...node, id, label, children, hasChildren, isUnsatisfiable };
  }, []);

  const pollReasonerJob = async (
    targetProjectId: string,
    jobId: string,
    {
      intervalMs = 2500,
      maxWaitMs = 10 * 60 * 1000,
      isStale,
    }: { intervalMs?: number; maxWaitMs?: number; isStale?: () => boolean } = {},
  ): Promise<any> => {
    try {
      return await waitForReasoningJob(targetProjectId, jobId, {
        maxWaitMs,
        fallbackIntervalMs: intervalMs,
        signal: reasonerJobAbortRef.current.signal,
        cancelUrl: reasonerJobUrl(targetProjectId, jobId),
        isStale: () => currentProjectIdRef.current !== targetProjectId || isStale?.() === true || !isMountedRef.current,
      });
    } catch (error) {
      if (isReasoningJobCancelled(error)) {
        return { timeout: true, stale: true };
      }
      if (error instanceof ReasoningJobTimeoutError) {
        return { timeout: true };
      }
      if (error instanceof ReasoningJobFailedError) {
        return { success: false, error: error.message };
      }
      throw error;
    }
  };

  const resolveHierarchyPayload = async (targetProjectId: string, payload: any, isStale?: () => boolean): Promise<any> => {
    if (payload?.async && payload?.jobId) {
      return pollReasonerJob(targetProjectId, payload.jobId, { isStale });
    }
    return payload;
  };

  const notifyReasonerJobRejected = (error: any) => {
    if (Number(error?.status ?? error?.response?.status) === 429) {
      showNotification(pollErrorMessage(error, "Too many reasoning jobs are queued for this project. Try again shortly."), "warning");
    }
  };

  const loadReasonerSnapshot = async (
    options: { signal?: AbortSignal; reasonerLabel?: string } = {},
  ): Promise<ReasonerSnapshot | null> => {
    if (!projectId) {
      return null;
    }
    const scope = pageReasonerSnapshotScope(projectId, options.reasonerLabel ?? selectedReasoner);
    return withReasonerSnapshot<ReasonerSnapshot | null>(scope, (snapshot) => snapshot, () => null, { signal: options.signal });
  };

  const loadReasonerSnapshotForTab = async (): Promise<ReasonerSnapshot | null> => {
    try {
      return await loadReasonerSnapshot();
    } catch (error) {
      if (error instanceof ReasoningJobTimeoutError && normalizeReasonerType(selectedReasoner) !== "STRUCTURAL") {
        return loadReasonerSnapshot({ reasonerLabel: "STRUCTURAL" });
      }
      throw error;
    }
  };

  const reportReasonerSnapshotFailure = (error: unknown) => {
    if (error instanceof ReasonerSnapshotError) {
      showNotification(error.message, "error");
    }
    notifyReasonerJobRejected(error);
  };

  const pollReasonerWorkerJob = async (
    targetProjectId: string,
    jobId: string,
    timeoutMs = 10 * 60 * 1000,
  ): Promise<any> => {
    try {
      return await waitForReasoningJob(targetProjectId, jobId, {
        maxWaitMs: timeoutMs,
        signal: reasonerJobAbortRef.current.signal,
        cancelUrl: dlQueryJobUrl(jobId),
        isStale: () => currentProjectIdRef.current !== targetProjectId || !isMountedRef.current,
        fetchJob: async () => extractResponseData(await apiClient.get(dlQueryJobUrl(jobId))),
      });
    } catch (error) {
      if (isReasoningJobCancelled(error)) {
        return { timeout: true, stale: true };
      }
      if (error instanceof ReasoningJobTimeoutError) {
        throw new Error("Reasoning job timed out");
      }
      throw error;
    }
  };

  const loadInferredHierarchy = useCallback(async () => {
    if (!projectId) return;
    const startedProjectId = projectId;
    const startedRunId = reasonerRunIdRef.current;
    const isStale = () => currentProjectIdRef.current !== startedProjectId || reasonerRunIdRef.current !== startedRunId;

    const HEAVY_REASONER_TRIPLE_LIMIT = 500_000;
    const ontologyTripleCount = (metadata as any)?.tripleCount ?? 0;
    const normalizedSelectedReasoner = normalizeReasonerType(selectedReasoner);
    const isHeavyReasoner = normalizedSelectedReasoner === 'HERMIT';
    const effectiveReasoner = (isHeavyReasoner && ontologyTripleCount > HEAVY_REASONER_TRIPLE_LIMIT)
      ? 'ELK'
      : normalizedSelectedReasoner;

    const fetchWithReasoner = async (reasoner: string) => {
      const response = await apiClient.get<any>(
        withDraftAndUser(`/api/ontology/${encodeProjectId(projectId)}/reasoner/inferred-class-hierarchy?reasonerType=${reasoner}`),
      );
      const payload = response?.data || response;
      return resolveHierarchyPayload(projectId, payload, isStale);
    };

    const applyPayload = (payload: any, timedOut = false, snapshot: ReasonerSnapshot | null = null) => {
      if (isStale()) return false;
      const hierarchy = payload?.hierarchy || [];
      if (timedOut || !Array.isArray(hierarchy) || hierarchy.length === 0) {
        setInferredClassHierarchy([]);
        return false;
      }
      const normalized = applyInstanceCountsToTree(hierarchy.map(normalizeHierarchyNode), classInstanceCounts);
      inferredClassSnapshotRef.current = snapshot;
      setInferredClassHierarchy(normalized);
      inferredClassHierarchyAttemptedKeyRef.current = `${startedProjectId}::${selectedReasoner}`;
      return true;
    };

    try {
      const snapshot = await loadReasonerSnapshotForTab();
      if (isStale()) {
        return;
      }
      if (snapshot) {
        if (snapshot.consistent === false) {
          setInferredClassHierarchy([]);
          showNotification(snapshotInconsistencyMessage(snapshot), "error");
          return;
        }
        applyPayload({ hierarchy: snapshotClassTree(snapshot) }, false, snapshot);
        return;
      }

      const payload = await fetchWithReasoner(effectiveReasoner);
      if (isStale()) return;

      if (payload?.inconsistent) {
        setInferredClassHierarchy([]);
        showNotification(
          payload?.message ||
          "The ontology is inconsistent — reasoning cannot proceed. Use 'Explain inconsistency' to find the conflicting axioms.",
          "error",
        );
        return;
      }
      if (payload && payload.success === false && (payload.message || payload.error)) {
        setInferredClassHierarchy([]);
        showNotification(payload.message || payload.error, "error");
        return;
      }

      if (payload?.tooLargeForReasoner && effectiveReasoner !== 'STRUCTURAL') {
        const fallbackPayload = await fetchWithReasoner('STRUCTURAL');
        applyPayload(fallbackPayload);
      } else if (payload?.timeout && effectiveReasoner !== 'STRUCTURAL') {
        const fallbackPayload = await fetchWithReasoner('STRUCTURAL');
        applyPayload(fallbackPayload);
      } else {
        applyPayload(payload);
      }
    } catch (error) {
      if (isReasoningJobCancelled(error)) {
        return;
      }
      console.error("[Dashboard] Failed to load inferred class hierarchy:", error);
      if (!isStale()) {
        setInferredClassHierarchy([]);
        reportReasonerSnapshotFailure(error);
      }
    }
  }, [projectId, metadata, applyInstanceCountsToTree, classInstanceCounts, selectedReasoner, normalizeHierarchyNode]);

  const loadInferredObjectPropertyHierarchy = useCallback(async () => {
    if (!projectId) return;
    const startedProjectId = projectId;
    const startedRunId = reasonerRunIdRef.current;
    const isStale = () => currentProjectIdRef.current !== startedProjectId || reasonerRunIdRef.current !== startedRunId;
    const ontologyTripleCount = (metadata as any)?.tripleCount ?? 0;
    const normalizedSelectedReasoner = normalizeReasonerType(selectedReasoner);
    const isHeavyReasoner = normalizedSelectedReasoner === 'HERMIT';
    const effectiveReasoner = (isHeavyReasoner && ontologyTripleCount > 500_000) ? 'ELK' : normalizedSelectedReasoner;
    const loadKey = `${startedProjectId}::${effectiveReasoner}::${startedRunId}`;
    if (inferredObjectPropertyLoadKeyRef.current === loadKey) return;
    inferredObjectPropertyLoadKeyRef.current = loadKey;
    try {
      const fetchPropHierarchy = async (reasoner: string) => {
        const r = await apiClient.get<any>(
          withDraftAndUser(`/api/ontology/${encodeProjectId(projectId)}/reasoner/inferred-object-property-hierarchy?reasonerType=${reasoner}`),
        );
        return resolveHierarchyPayload(projectId, r?.data || r, isStale);
      };

      const snapshot = await loadReasonerSnapshotForTab();
      if (isStale()) {
        return;
      }
      if (snapshot) {
        if (snapshot.consistent === false) {
          setInferredObjectPropertyHierarchy([]);
          showNotification(snapshotInconsistencyMessage(snapshot), "error");
          return;
        }
        setInferredObjectPropertyHierarchy(snapshotObjectPropertyTree(snapshot));
        return;
      }

      let payload = await fetchPropHierarchy(effectiveReasoner);
      if (isStale()) return;
      if (payload?.tooLargeForReasoner) { setInferredObjectPropertyHierarchy([]); return; }
      if (payload?.timeout && effectiveReasoner !== 'STRUCTURAL') {
        payload = await fetchPropHierarchy('STRUCTURAL');
        if (isStale()) return;
      }
      if (payload?.timeout || (payload?.success === false)) {
        console.warn("[Dashboard] Object property hierarchy job did not complete:", payload);
        setInferredObjectPropertyHierarchy([]);
        if (payload?.success === false && (payload.message || payload.error)) {
          showNotification(payload.message || payload.error, "error");
        }
        return;
      }
      const hierarchy = payload?.hierarchy || payload?.data?.hierarchy || [];
      setInferredObjectPropertyHierarchy(Array.isArray(hierarchy) ? hierarchy : []);
    } catch (error) {
      if (isReasoningJobCancelled(error)) {
        return;
      }
      console.error("[Dashboard] Failed to load inferred object property hierarchy:", error);
      if (!isStale()) {
        setInferredObjectPropertyHierarchy([]);
        reportReasonerSnapshotFailure(error);
      }
    } finally {
      if (inferredObjectPropertyLoadKeyRef.current === loadKey) {
        inferredObjectPropertyLoadKeyRef.current = null;
      }
    }
  }, [projectId, metadata, selectedReasoner]);

  const loadInferredDataPropertyHierarchy = useCallback(async () => {
    if (!projectId) return;
    const startedProjectId = projectId;
    const startedRunId = reasonerRunIdRef.current;
    const isStale = () => currentProjectIdRef.current !== startedProjectId || reasonerRunIdRef.current !== startedRunId;
    const ontologyTripleCount = (metadata as any)?.tripleCount ?? 0;
    const normalizedSelectedReasoner = normalizeReasonerType(selectedReasoner);
    const isHeavyReasoner = normalizedSelectedReasoner === 'HERMIT';
    const effectiveReasoner = (isHeavyReasoner && ontologyTripleCount > 500_000) ? 'ELK' : normalizedSelectedReasoner;
    const loadKey = `${startedProjectId}::${effectiveReasoner}::${startedRunId}`;
    if (inferredDataPropertyLoadKeyRef.current === loadKey) return;
    inferredDataPropertyLoadKeyRef.current = loadKey;
    try {
      const fetchPropHierarchy = async (reasoner: string) => {
        const r = await apiClient.get<any>(
          withDraftAndUser(`/api/ontology/${encodeProjectId(projectId)}/reasoner/inferred-data-property-hierarchy?reasonerType=${reasoner}`),
        );
        return resolveHierarchyPayload(projectId, r?.data || r, isStale);
      };

      const snapshot = await loadReasonerSnapshotForTab();
      if (isStale()) {
        return;
      }
      if (snapshot) {
        if (snapshot.consistent === false) {
          setInferredDataPropertyHierarchy([]);
          showNotification(snapshotInconsistencyMessage(snapshot), "error");
          return;
        }
        setInferredDataPropertyHierarchy(snapshotDataPropertyTree(snapshot));
        return;
      }

      let payload = await fetchPropHierarchy(effectiveReasoner);
      if (isStale()) return;
      if (payload?.tooLargeForReasoner) { setInferredDataPropertyHierarchy([]); return; }
      if (payload?.timeout && effectiveReasoner !== 'STRUCTURAL') {
        payload = await fetchPropHierarchy('STRUCTURAL');
        if (isStale()) return;
      }
      if (payload?.timeout || (payload?.success === false)) {
        console.warn("[Dashboard] Data property hierarchy job did not complete:", payload);
        setInferredDataPropertyHierarchy([]);
        if (payload?.success === false && (payload.message || payload.error)) {
          showNotification(payload.message || payload.error, "error");
        }
        return;
      }
      const hierarchy = payload?.hierarchy || payload?.data?.hierarchy || [];
      setInferredDataPropertyHierarchy(Array.isArray(hierarchy) ? hierarchy : []);
    } catch (error) {
      if (isReasoningJobCancelled(error)) {
        return;
      }
      console.error("[Dashboard] Failed to load inferred data property hierarchy:", error);
      if (!isStale()) {
        setInferredDataPropertyHierarchy([]);
        reportReasonerSnapshotFailure(error);
      }
    } finally {
      if (inferredDataPropertyLoadKeyRef.current === loadKey) {
        inferredDataPropertyLoadKeyRef.current = null;
      }
    }
  }, [projectId, metadata, selectedReasoner]);

  const loadInferredAnnotationPropertyHierarchy = useCallback(async () => {
    if (!projectId) return;
    const startedProjectId = projectId;
    const startedRunId = reasonerRunIdRef.current;
    const isStale = () => currentProjectIdRef.current !== startedProjectId || reasonerRunIdRef.current !== startedRunId;
    console.log("[Dashboard] Loading inferred annotation property hierarchy...");
    try {
      const res = await apiClient.get<any>(
        withDraftAndUser(`/api/ontology/${encodeProjectId(projectId)}/reasoner/inferred-annotation-property-hierarchy?reasonerType=${normalizeReasonerType(selectedReasoner)}`),
      );
      if (isStale()) return;
      const payload = res?.data || res;
      const hierarchy = payload?.hierarchy || payload?.data?.hierarchy || [];
      console.log(
        "[Dashboard] Inferred annotation properties loaded:",
        Array.isArray(hierarchy) ? hierarchy.length : 0,
        "items",
      );
      setInferredAnnotationPropertyHierarchy(Array.isArray(hierarchy) ? hierarchy : []);
    } catch (error) {
      console.error("[Dashboard] Failed to load inferred annotation property hierarchy:", error);
      if (!isStale()) {
        setInferredAnnotationPropertyHierarchy([]);
      }
    }
  }, [projectId, selectedReasoner]);

  const loadInferredDatatypes = useCallback(async () => {
    if (!projectId) return;
    const startedProjectId = projectId;
    const startedRunId = reasonerRunIdRef.current;
    const isStale = () => currentProjectIdRef.current !== startedProjectId || reasonerRunIdRef.current !== startedRunId;
    console.log("[Dashboard] Loading inferred datatypes...");
    try {
      const res = await apiClient.get<any>(
        withDraftAndUser(`/api/ontology/${encodeProjectId(projectId)}/reasoner/inferred-datatypes?reasonerType=${normalizeReasonerType(selectedReasoner)}`),
      );
      if (isStale()) return;
      const payload = res?.data || res;
      const datatypes = payload?.datatypes || payload?.data?.datatypes || [];
      console.log("[Dashboard] Inferred datatypes loaded:", Array.isArray(datatypes) ? datatypes.length : 0, "items");
      setInferredDatatypes(Array.isArray(datatypes) ? datatypes : []);
    } catch (error) {
      console.error("[Dashboard] Failed to load inferred datatypes:", error);
      if (!isStale()) {
        setInferredDatatypes([]);
      }
    }
  }, [projectId, selectedReasoner]);

  const loadInferredIndividuals = useCallback(async () => {
    if (!projectId) return;
    const startedProjectId = projectId;
    const startedRunId = reasonerRunIdRef.current;
    const isStale = () => currentProjectIdRef.current !== startedProjectId || reasonerRunIdRef.current !== startedRunId;
    console.log("[Dashboard] Loading inferred individuals...");
    try {
      const res = await apiClient.get<any>(
        withDraftAndUser(`/api/ontology/${encodeProjectId(projectId)}/reasoner/inferred-individuals?reasonerType=${normalizeReasonerType(selectedReasoner)}`),
      );
      if (isStale()) return;
      const payload = res?.data || res;
      const individuals = payload?.individuals || payload?.data?.individuals || [];
      console.log(
        "[Dashboard] Inferred individuals loaded:",
        Array.isArray(individuals) ? individuals.length : 0,
        "items",
      );
      setInferredIndividuals(Array.isArray(individuals) ? individuals : []);
    } catch (error) {
      console.error("[Dashboard] Failed to load inferred individuals:", error);
      if (!isStale()) {
        setInferredIndividuals([]);
      }
    }
  }, [projectId, selectedReasoner]);

  const loadClassInstances = useCallback(async () => {
    const requestId = ++classInstancesRequestIdRef.current;
    if (!projectId || !selectedClassForIndividuals) {
      setClassInstances([]);
      setClassInstancesLoading(false);
      return;
    }
    const startedProjectId = projectId;
    const isStale = () => classInstancesRequestIdRef.current !== requestId || currentProjectIdRef.current !== startedProjectId;
    setClassInstancesLoading(true);
    try {
      const response = await apiClient.get<any>(
        withDraftScope(`/api/ontology/classes/instances/${projectId}?classIri=${encodeURIComponent(selectedClassForIndividuals.id)}`),
      );
      if (isStale()) return;
      const payload = response?.data || response;
      const instances = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
      setClassInstances(instances);
      const stillListed = (item: Individual | null) => !item || instances.some((entry: Individual) => entry.id === item.id);
      setSelectedClassIndividual((prev) => (stillListed(prev) ? prev : null));
      setSelectedClassIndividualDetails((prev) => (stillListed(prev) ? prev : null));
    } catch (error) {
      console.error("[Dashboard] Failed to load class instances:", error);
      if (!isStale()) {
        setClassInstances([]);
      }
    } finally {
      if (classInstancesRequestIdRef.current === requestId) {
        setClassInstancesLoading(false);
      }
    }
  }, [projectId, selectedClassForIndividuals]);

  const loadClassInstancesRef = useRef(loadClassInstances);
  loadClassInstancesRef.current = loadClassInstances;

  useEffect(() => {
    setClassInstancesQuery("");
    setClassInstancesView("direct");
    setSelectedClassIndividual(null);
    setSelectedClassIndividualDetails(null);
    loadClassInstances();
  }, [loadClassInstances]);

  useEffect(() => {
    if (mainTab === "IndividualsByClass" && selectedClassForIndividuals) {
      loadClassInstances();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainTab]);
  function buildInferredTreeFromFlatList(
    flat: any[],
    rootOverride?: { id: string; label: string },
  ): TreeNode[] {
    if (!Array.isArray(flat)) return [];
    const roots: TreeNode[] = [];
    const stack: { node: TreeNode; depth: number }[] = [];

    for (const item of flat) {
      const node: TreeNode = {
        id: item.iri || item.id,
        label: item.label,
        children: [],
        hasChildren: (item.childrenCount || 0) > 0,
        annotations: item.annotations || {},
      } as TreeNode;

      while (stack.length > 0 && stack[stack.length - 1].depth >= item.depth) {
        stack.pop();
      }

      if (stack.length === 0) {
        roots.push(node);
      } else {
        (stack[stack.length - 1].node.children as TreeNode[]).push(node);
      }

      stack.push({ node, depth: item.depth });
    }

    const root = rootOverride || {
      id: "http://www.w3.org/2002/07/owl#Thing",
      label: "owl:Thing",
    };
    return [
      {
        id: root.id,
        label: root.label,
        children: roots,
        hasChildren: roots.length > 0,
        annotations: {},
      } as TreeNode,
    ];
  }

  function appendUnsatisfiableRoot(tree: TreeNode[], unsatisfiableClassesRaw: any): TreeNode[] {
  if (tree.length === 0) return tree;
    if (!Array.isArray(unsatisfiableClassesRaw) || unsatisfiableClassesRaw.length === 0) return tree;
    const nothingNode: TreeNode = {
      id: "http://www.w3.org/2002/07/owl#Nothing",
      label: "owl:Nothing",
      isUnsatisfiable: true,
      hasChildren: true,
      children: unsatisfiableClassesRaw.map((cls: any) => ({
        id: cls.iri || cls.id,
        label: cls.label,
        isUnsatisfiable: true,
        hasChildren: false,
        children: [],
      })),
    } as TreeNode;
    const [thingRoot, ...rest] = tree;
    return [
      {
        ...thingRoot,
        children: [nothingNode, ...(thingRoot.children || [])],
        hasChildren: true,
      },
      ...rest,
    ];
  }

  const clearAutoSyncReasoner = useCallback(() => {
    autoSyncSettleRef.current?.cancel();
    autoSyncReasonerAbortRef.current?.abort();
    autoSyncReasonerAbortRef.current = null;
    autoSyncReasonerRequestRef.current = null;
  }, []);

  const cancelReasonerJobs = useCallback(() => {
    cancelReasonerSnapshots();
    reasonerJobAbortRef.current.abort();
    reasonerJobAbortRef.current = new AbortController();
  }, []);

  const clearInferredReasonerState = useCallback(() => {
    inferredClassSnapshotRef.current = null;
    setInferredClassHierarchy([]);
    setInferredObjectPropertyHierarchy([]);
    setInferredDataPropertyHierarchy([]);
    setInferredAnnotationPropertyHierarchy([]);
    setInferredIndividuals([]);
    setInferredDatatypes([]);
    setInferredAxioms([]);
    setInferredAxiomsTotal(0);
  }, []);

  const markReasonerResultInconsistent = useCallback(
    (results: any, reasonerLabel: string, inconsistentProjectId: string) => {
      setConsistencyResult({
        consistent: false,
        isConsistent: false,
        reasonerType: reasonerLabel,
        projectId: inconsistentProjectId,
        issues: results?.issues,
      });
      clearInferredReasonerState();
      notificationService.error(
        "Ontology Inconsistent",
        results?.message || "Classification found the ontology is inconsistent. Open Explain Inconsistency to inspect the causes.",
      );
    },
    [clearInferredReasonerState],
  );

  const startReasoner = useCallback(async () => {
    if (!projectId) {
      notificationService.error("No Ontology Loaded", "Please load an ontology first");
      return;
    }

    if (isReasonerLoading) {
      return;
    }

    const myRunId = ++reasonerRunIdRef.current;
    const startedProjectId = projectId;
    const isStaleRun = () => reasonerRunIdRef.current !== myRunId || currentProjectIdRef.current !== startedProjectId;
    inferredClassHierarchyAttemptedKeyRef.current = null;

    setReasonerAdvice(adviceBeforeRun(selectedReasoner, (metadata as any)?.axiomCount ?? (metadata as any)?.logicalAxiomCount));
    setIsReasonerLoading(true);
    setIsReasonerRunning(true);

    try {
      const reasonerType = normalizeReasonerType(selectedReasoner);
      const snapshot = await loadReasonerSnapshot();
      if (isStaleRun()) {
        return;
      }
      const results = snapshot
        ? combineReasonerResults(snapshotToReasonerResults(snapshot))
        : await fetchReasonerBundle(reasonerType, isStaleRun);
      if (isStaleRun()) return;
      setReasonerResults(results);
      announceReasonerNote(results);
            console.log("[Dashboard] reasoner bundle:", results);
      console.log("[Dashboard] FIRST inferred class item:", JSON.stringify((results as any)?.classHierarchy?.[0], null, 2));

      if ((results as any)?.inconsistent === true) {
        markReasonerResultInconsistent(results, selectedReasoner, startedProjectId);
        return;
      }

      const bundleClassHierarchy = appendUnsatisfiableRoot(
        buildInferredTreeFromFlatList((results as any)?.classHierarchy),
        (results as any)?.unsatisfiableClasses,
      );
      const bundleObjectPropertyHierarchy = buildInferredTreeFromFlatList(
        (results as any)?.objectPropertyHierarchy,
        { id: "http://www.w3.org/2002/07/owl#topObjectProperty", label: "owl:topObjectProperty" },
      );
      const bundleDataPropertyHierarchy = buildInferredTreeFromFlatList(
        (results as any)?.dataPropertyHierarchy,
        { id: "http://www.w3.org/2002/07/owl#topDataProperty", label: "owl:topDataProperty" },
      );
      if (Array.isArray(bundleClassHierarchy) && bundleClassHierarchy.length > 0) {
        inferredClassSnapshotRef.current = snapshot;
        setInferredClassHierarchy(bundleClassHierarchy);
      }
      if (Array.isArray(bundleObjectPropertyHierarchy) && bundleObjectPropertyHierarchy.length > 0) {
        setInferredObjectPropertyHierarchy(bundleObjectPropertyHierarchy);
      }
      if (Array.isArray(bundleDataPropertyHierarchy) && bundleDataPropertyHierarchy.length > 0) {
        setInferredDataPropertyHierarchy(bundleDataPropertyHierarchy);
      }

      if (isStaleRun()) return;
      const startReasonerDraftUserId = isDraftScopeActive() ? resolveMutationActor().userId : undefined;

      if (snapshot) {
        setInferredAxioms(snapshotInferredAxioms(snapshot));
        setInferredAxiomsTotal(snapshotInferredAxiomsTotal(snapshot));
      } else {
        try {
          const axiomsResponse = await apiClient.get<any>(
            `/plugin-service/api/reasoner/${encodeURIComponent(projectId)}/inferred-axioms`,
            { reasonerType, ...(startReasonerDraftUserId ? { userId: startReasonerDraftUserId } : {}) },
          );
          const rawAxiomsPayload = axiomsResponse?.data || axiomsResponse;
          const axiomsPayload = await resolveHierarchyPayload(projectId, rawAxiomsPayload, isStaleRun);
          if (isStaleRun()) return;
          const axiomsList = Array.isArray(axiomsPayload?.axioms) ? axiomsPayload.axioms : [];
          setInferredAxioms(axiomsList);
          setInferredAxiomsTotal(
            typeof axiomsPayload?.totalInferredAxioms === "number" ? axiomsPayload.totalInferredAxioms : axiomsList.length,
          );
        } catch (axiomsError) {
          console.warn("[Dashboard] Inferred axioms fetch failed (non-fatal):", axiomsError);
          if (isStaleRun()) return;
          setInferredAxioms([]);
          setInferredAxiomsTotal(0);
        }
      }

      console.log("[Dashboard] Reasoner completed, loading full recursive hierarchies...");

      if (isStaleRun()) return;
      if (!Array.isArray(bundleClassHierarchy) || bundleClassHierarchy.length === 0) {
        await loadInferredHierarchy();
      }
      if (!Array.isArray(bundleObjectPropertyHierarchy) || bundleObjectPropertyHierarchy.length === 0) {
        await loadInferredObjectPropertyHierarchy();
      }
      if (!Array.isArray(bundleDataPropertyHierarchy) || bundleDataPropertyHierarchy.length === 0) {
        await loadInferredDataPropertyHierarchy();
      }
      await loadInferredAnnotationPropertyHierarchy();
      if (isStaleRun()) return;
      await loadInferredDatatypes();
      if (isStaleRun()) return;
      await loadInferredIndividuals();
      console.log("[Dashboard] ✅ All inferred hierarchies processed");

      if (isStaleRun()) return;
      if (selectedClassForIndividuals) {
        await loadClassInstances();
      }

      if (isStaleRun()) return;

      setHierarchyViewModes((prev) => ({ ...prev, Classes: "inferred" }));
      console.log("[Dashboard] ✅ Automatically switched Classes tab to inferred mode");

      notificationService.success(
        "Classification Complete",
        `${selectedReasoner} reasoner completed successfully. View inferred hierarchy in Entities > Classes tab.`,
      );
    } catch (error: any) {
      if (isReasoningJobCancelled(error)) {
        // A deliberate Stop click already shows its own "Reasoner Stopped" toast from
        // stopReasoner() before this rejection lands here. But this same branch also
        // catches an incidental abort racing with a genuine backend timeout (e.g. a
        // project-switch effect firing mid-request) — that case got no toast at all
        // and just silently reverted to "No Reasoner Running" with no explanation, so
        // always surface something here rather than staying silent for that case.
        if (!isStaleRun()) {
          notificationService.info(
            "Reasoner Stopped",
            "The reasoning run was interrupted before it finished.",
          );
          setIsReasonerRunning(false);
        }
        return;
      }
      const backendData = error?.response?.data;
      console.error("[Dashboard] Reasoner error:", {
        status: error?.response?.status,
        url: error?.config?.url || error?.request?.responseURL,
        ...backendData,
        rawMessage: error?.message,
      });
      const friendlyMessage =
        backendData?.error || error?.message || "Classification failed for an unknown reason.";
      const suggestion = backendData?.suggestion ? ` ${backendData.suggestion}` : "";
      if (!isStaleRun()) {
        const slowAdvice = adviceAfterSlowFailure(selectedReasoner, friendlyMessage);
        if (slowAdvice) setReasonerAdvice(slowAdvice);
        notificationService.error("Classification Failed", `${friendlyMessage}${suggestion}`);
        setIsReasonerRunning(false);
      }
    } finally {
      if (!isStaleRun()) {
        setIsReasonerLoading(false);
      }
    }
  }, [
    fetchReasonerBundle,
    isReasonerLoading,
    projectId,
    selectedReasoner,
    metadata,
    loadInferredHierarchy,
    loadInferredObjectPropertyHierarchy,
    loadInferredDataPropertyHierarchy,
    loadInferredAnnotationPropertyHierarchy,
    loadInferredDatatypes,
    loadInferredIndividuals,
    loadClassInstances,
    selectedClassForIndividuals,
    markReasonerResultInconsistent,
  ]);

  const stopReasoner = useCallback(async () => {
    reasonerRunIdRef.current += 1;
    inferredClassHierarchyAttemptedKeyRef.current = null;
    clearAutoSyncReasoner();
    cancelReasonerJobs();
    if (projectId) {
      try {
        await apiClient.post(`/api/ontology/${encodeURIComponent(projectId)}/reasoner/stop`, {});
        await apiClient.post(`/plugin-service/api/reasoner/${encodeURIComponent(projectId)}/stop`, {});
      } catch (error) {
        console.warn("[Dashboard] Stop reasoner API failed (local state cleared):", error);
      }
    }
    setIsReasonerRunning(false);
    setIsReasonerLoading(false);
    setReasonerResults(null);
    notificationService.success("Reasoner Stopped", "Reasoner session has been disposed");
  }, [projectId, clearAutoSyncReasoner, cancelReasonerJobs]);

  const resetReasonerState = useCallback(() => {
    reasonerRunIdRef.current += 1;
    inferredClassHierarchyAttemptedKeyRef.current = null;
    clearAutoSyncReasoner();
    cancelReasonerJobs();
    invalidateReasonerSnapshots();
    explanationDismissedRef.current = true;
    setIsReasonerRunning(false);
    setIsReasonerLoading(false);
    setReasonerResults(null);
    setConsistencyResult(null);
    setExplanationState({ open: false, loading: false, data: null, error: null });
    clearInferredReasonerState();
    setHierarchyViewModes((prev) =>
      Object.values(prev).includes("inferred")
        ? Object.fromEntries(Object.keys(prev).map((key) => [key, "asserted" as const]))
        : prev,
    );
  }, [clearInferredReasonerState, clearAutoSyncReasoner, cancelReasonerJobs]);

  useEffect(() => {
    resetReasonerState();
  }, [projectId, syncMode, resetReasonerState]);

  const toggleReasonerSync = useCallback(() => {
    const newSyncState = !isReasonerSynced;
    clearAutoSyncReasoner();
    setIsReasonerSynced(newSyncState);
    console.log("[Dashboard] Reasoner auto-sync:", newSyncState ? "enabled" : "disabled");
    if (newSyncState) {
      notificationService.success("Auto-sync Enabled", "Reasoner will automatically re-run on changes");
    } else {
      notificationService.info("Auto-sync Disabled", "Reasoner will only run manually");
    }
  }, [isReasonerSynced, clearAutoSyncReasoner]);

  const handleSelectReasoner = useCallback(
    (reasoner: string) => {
      clearAutoSyncReasoner();
      setReasonerAdvice(null);
      invalidateReasonerSnapshots(projectId ? { projectId } : undefined);
      if (isReasonerRunning) {
        reasonerRunIdRef.current += 1;
        setIsReasonerRunning(false);
        setIsReasonerLoading(false);
        setReasonerResults(null);
        notificationService.info("Reasoner Stopped", "Previous reasoner stopped due to type change");
      }

      setSelectedReasoner(reasoner);

      const descriptions: Record<string, string> = {
        HermiT: "Hypertableau-based reasoner with full OWL 2 DL support - best for complex ontologies",
        ELK: "High-performance reasoner optimized for EL++ profile - best for large taxonomies",
        Structural: "Lightweight structural reasoner - fast but limited inference",
      };

      notificationService.info("Reasoner Selected", descriptions[reasoner] || `${reasoner} reasoner is now active`);
    },
    [isReasonerRunning, clearAutoSyncReasoner, projectId],
  );

  const runAutoSyncReasoner = async () => {
    const request = autoSyncReasonerRequestRef.current;
    if (!request) return;
    const isStale = () =>
      !isReasonerSyncedRef.current ||
      reasonerRunIdRef.current !== request.runId ||
      currentProjectIdRef.current !== request.projectId ||
      !isMountedRef.current;
    if (!isReasonerSynced || !isReasonerRunning || isReasonerLoading || projectId !== request.projectId || isStale()) {
      return;
    }
    autoSyncReasonerAbortRef.current?.abort();
    const controller = new AbortController();
    autoSyncReasonerAbortRef.current = controller;
    const isRunStale = () => controller.signal.aborted || isStale();
    try {
      const snapshot = await loadReasonerSnapshot({ signal: controller.signal });
      if (isRunStale()) {
        return;
      }
      const results = snapshot
        ? combineReasonerResults(snapshotToReasonerResults(snapshot))
        : await fetchReasonerBundle(normalizeReasonerType(selectedReasoner), isRunStale, controller.signal);
      if (isRunStale()) {
        return;
      }
      setReasonerResults(results);
      announceReasonerNote(results);

      if ((results as any)?.inconsistent === true) {
        markReasonerResultInconsistent(results, selectedReasoner, request.projectId);
        return;
      }
      setConsistencyResult((prev: any) => (prev?.consistent === false || prev?.isConsistent === false ? null : prev));

      const bundleClassHierarchy = appendUnsatisfiableRoot(
        buildInferredTreeFromFlatList((results as any)?.classHierarchy),
        (results as any)?.unsatisfiableClasses,
      );
      const bundleObjectPropertyHierarchy = buildInferredTreeFromFlatList(
        (results as any)?.objectPropertyHierarchy,
        { id: "http://www.w3.org/2002/07/owl#topObjectProperty", label: "owl:topObjectProperty" },
      );
      const bundleDataPropertyHierarchy = buildInferredTreeFromFlatList(
        (results as any)?.dataPropertyHierarchy,
        { id: "http://www.w3.org/2002/07/owl#topDataProperty", label: "owl:topDataProperty" },
      );
      if (Array.isArray(bundleClassHierarchy) && bundleClassHierarchy.length > 0) {
        inferredClassSnapshotRef.current = snapshot;
        setInferredClassHierarchy(bundleClassHierarchy);
      }
      if (Array.isArray(bundleObjectPropertyHierarchy) && bundleObjectPropertyHierarchy.length > 0) {
        setInferredObjectPropertyHierarchy(bundleObjectPropertyHierarchy);
      }
      if (Array.isArray(bundleDataPropertyHierarchy) && bundleDataPropertyHierarchy.length > 0) {
        setInferredDataPropertyHierarchy(bundleDataPropertyHierarchy);
      }
      if (snapshot) {
        setInferredAxioms(snapshotInferredAxioms(snapshot));
        setInferredAxiomsTotal(snapshotInferredAxiomsTotal(snapshot));
      }
      console.log("[DEBUG] Auto-sync: Reasoner updated successfully");
    } catch (error: any) {
      if (isReasoningJobCancelled(error)) {
        return;
      }
      console.error("[DEBUG] Auto-sync: Reasoner update failed", error);
      if (!isRunStale()) {
        notificationService.warning(
          "Auto-sync Failed",
          error?.message || "The reasoner could not refresh after your last change.",
        );
      }
    } finally {
      if (autoSyncReasonerAbortRef.current === controller) {
        autoSyncReasonerAbortRef.current = null;
      }
    }
  };
  runAutoSyncReasonerRef.current = runAutoSyncReasoner;

  const checkConsistency = useCallback(async () => {
    if (!projectId) {
      notificationService.error("No Ontology Loaded", "Please load an ontology first");
      return;
    }

    const checkedProjectId = projectId;
    try {
      setIsConsistencyLoading(true);
      const reasonerType = normalizeReasonerType(selectedReasoner);
      const encodedProjectId = encodeURIComponent(projectId);
      const snapshot = peekReasonerSnapshot(pageReasonerSnapshotScope(checkedProjectId, selectedReasoner));
      let data: any;
      if (snapshot) {
        data = snapshotToConsistencyResult(snapshot, checkedProjectId);
      } else {
        const resp = await apiClient.post(`/plugin-service/api/reasoner/${encodedProjectId}/consistency`, {
          reasonerType,
          ...draftBodyFields(),
        });
        data = extractResponseData(resp);
        if (data?.async && (data?.jobId || data?.taskId)) {
          data = await pollReasonerWorkerJob(checkedProjectId, data.jobId || data.taskId);
        }
      }
      if (currentProjectIdRef.current !== checkedProjectId || data?.stale) return;
      setConsistencyResult(data);

      const inconsistent = data?.consistent === false || data?.isConsistent === false;
      if (inconsistent) {
        notificationService.error("Ontology Inconsistent", "Open the explanation to inspect the causes.");
      } else {
        notificationService.success("Consistency Checked", `${selectedReasoner} reports the ontology is consistent`);
      }
    } catch (error: any) {
      if (isReasoningJobCancelled(error)) {
        return;
      }
      const backendData = error?.response?.data;
      console.error("[Dashboard] Consistency check failed:", {
        status: error?.response?.status,
        ...backendData,
        rawMessage: error?.message,
      });
      const friendlyMessage =
        backendData?.error || error?.message || "Consistency check failed for an unknown reason.";
      const suggestion = backendData?.suggestion ? ` ${backendData.suggestion}` : "";
      if (currentProjectIdRef.current === checkedProjectId) {
        setConsistencyResult({ error: friendlyMessage });
        notificationService.error("Consistency Check Failed", `${friendlyMessage}${suggestion}`);
      }
    } finally {
      setIsConsistencyLoading(false);
    }
  }, [projectId, selectedReasoner]);

  const explainInconsistency = useCallback(async () => {
    if (!projectId) {
      notificationService.error("No Ontology Loaded", "Please load an ontology first");
      return;
    }

    const checkedProjectId = projectId;
    const requestId = ++explanationRequestIdRef.current;
    const isLatestRequest = () => explanationRequestIdRef.current === requestId;
    const closeExplanation = () => setExplanationState({ open: false, loading: false, data: null, error: null });
    explanationDismissedRef.current = false;
    try {
      setExplanationState({ open: true, loading: true, data: null, error: null });
      const reasonerType = normalizeReasonerType(selectedReasoner);
      const encodedProjectId = encodeURIComponent(projectId);
      const resp = await apiClient.post(`/plugin-service/api/reasoner/${encodedProjectId}/explain-inconsistency`, {
        reasonerType,
        ...draftBodyFields(),
      });
      let data = extractResponseData(resp);
      if (data?.async && (data?.jobId || data?.taskId)) {
        data = await pollReasonerWorkerJob(checkedProjectId, data.jobId || data.taskId);
      }
      if (!isLatestRequest()) return;
      if (currentProjectIdRef.current !== checkedProjectId || data?.stale) {
        closeExplanation();
        return;
      }

      if (data?.isConsistent === true) {
        setReasonerResults(null);
        invalidateReasonerSnapshots({ projectId: checkedProjectId });
        checkConsistency();
      }

      if (explanationDismissedRef.current) return;
      setExplanationState({ open: true, loading: false, data, error: null });
      notificationService.info("Explanation Ready", "Review the inconsistency report.");
    } catch (error: any) {
      const backendData = error?.response?.data;
      console.error("[Dashboard] Explain inconsistency failed:", {
        status: error?.response?.status,
        ...backendData,
        rawMessage: error?.message,
      });
      const friendlyMessage =
        backendData?.error || error?.message || "Failed to explain inconsistency for an unknown reason.";
      const suggestion = backendData?.suggestion ? ` ${backendData.suggestion}` : "";
      if (!isLatestRequest()) return;
      if (currentProjectIdRef.current !== checkedProjectId) {
        closeExplanation();
        return;
      }
      if (!explanationDismissedRef.current) {
        setExplanationState({
          open: true,
          loading: false,
          data: null,
          error: friendlyMessage,
        });
        notificationService.error("Explain Inconsistency Failed", `${friendlyMessage}${suggestion}`);
      }
    }
  }, [projectId, selectedReasoner, checkConsistency]);

  const clearReasonerCache = useCallback(async () => {
    const userId = user?.userId || "system";
    if (!projectId) {
      collaboration.addNotification({
        type: "info",
        message: "Open an ontology first — there is no reasoner cache to clear yet.",
        userId,
        username: "",
        userColor: "#6366f1",
        timestamp: Date.now(),
      });
      return;
    }
    try {
      await apiClient.post(`/plugin-service/api/reasoner/clear-cache/${encodeURIComponent(projectId)}`, {});
      collaboration.addNotification({
        type: "success",
        message: "Reasoner cache cleared — the next run reloads the ontology fresh.",
        userId,
        username: "",
        userColor: "#22c55e",
        timestamp: Date.now(),
      });

      inferredClassHierarchyAttemptedKeyRef.current = null;
      setReasonerResults(null);
      invalidateReasonerSnapshots({ projectId });
      checkConsistency();
    } catch (error: any) {
      const friendlyMessage =
        error?.response?.data?.error || error?.message || "Failed to clear the reasoner cache.";
      collaboration.addNotification({
        type: "error",
        message: `Clear cache failed: ${friendlyMessage}`,
        userId,
        username: "",
        userColor: "#ef4444",
        timestamp: Date.now(),
      });
    }
  }, [user, collaboration, checkConsistency, projectId]);

  const setCurrentHierarchyViewMode = (mode: "asserted" | "inferred") => {
    setHierarchyViewModes((prev) => ({ ...prev, [entitiesTab]: mode }));
  };

  const resolveDatatypeIri = (datatype?: string) => {
    if (!datatype) return undefined;
    return DATATYPE_IRI_MAP[datatype] || datatype;
  };

  const shortenDatatype = (datatype?: string) => {
    if (!datatype) return "xsd:string";
    const entry = Object.entries(DATATYPE_IRI_MAP).find(([, iri]) => iri === datatype);
    if (entry) return entry[0];
    if (datatype.includes("#")) {
      return `xsd:${datatype.split("#").pop()}`;
    }
    return datatype;
  };

  const activeUsersInProject = Array.from(collaboration.state.activeUsers.values()).filter(
    (user) => user.projectId === projectId,
  );
  const hasMultipleActiveUsers = activeUsersInProject.length > 1;


  const runPluginUpdateCheck = useCallback(async (force = false) => {
    try {
      const updates = await checkForPluginUpdates(force);
      setHasPluginUpdates(updates.length > 0);
    } catch {
    }
  }, []);

  useEffect(() => {
    runPluginUpdateCheck();
  }, [runPluginUpdateCheck]);

  const handleInstallPlugin = useCallback(async (pluginId: string, version?: string) => {
    try {
      setPluginLoadingStates((prev) => ({ ...prev, [pluginId]: { loading: true, error: null } }));

      await pluginLoader.installPlugin(pluginId, version);
      await pluginLoader.loadPlugin(pluginId);

      setInstalledPlugins((prev) => new Set([...prev, pluginId]));
      setPluginLoadingStates((prev) => ({ ...prev, [pluginId]: { loading: false, error: null } }));

      const pluginToTabMap: Record<string, string> = {
        "swrl-editor-plugin": "SWRL",
        "graph-view-plugin": "Graph",
        "fuzzy-ontology-plugin": "Fuzzy",
        "change-assistant-plugin": "Changes",
        "sparql-query-plugin": "SPARQL",
        "reasoner-plugin": "Reasoner",
        "spreadsheet-import-plugin": "SpreadsheetImport",
      };

      const tabId = pluginToTabMap[pluginId];
      if (tabId) {
        setVisibleMainTabs((prev) => {
          if (!prev.includes(tabId)) {
            return [...prev, tabId];
          }
          return prev;
        });
      }

      console.log(`[Dashboard] Plugin ${pluginId} installed and loaded`);
      notificationService.success("Plugin Installed", `${pluginId} has been installed successfully`);
      clearPluginUpdateCache();
      setHasPluginUpdates(false);
    } catch (error) {
      console.error(`[Dashboard] Failed to install plugin ${pluginId}:`, error);
      setPluginLoadingStates((prev) => ({
        ...prev,
        [pluginId]: { loading: false, error: error instanceof Error ? error.message : "Unknown error" },
      }));
      notificationService.error(
        "Plugin Installation Failed",
        `Failed to install ${pluginId}. ${error instanceof Error ? error.message : "Please check console for details"}`,
      );

      try {
        await pluginLoader.uninstallPlugin(pluginId);
      } catch (uninstallError) {
        console.error("Failed to cleanup after failed installation:", uninstallError);
      }

      throw error;
    }
  }, []);

  const handleRetryLoadPlugin = useCallback(async (pluginId: string) => {
    try {
      setPluginLoadingStates((prev) => ({ ...prev, [pluginId]: { loading: true, error: null } }));

      const component = await pluginLoader.loadPlugin(pluginId);

      if (component) {
        setPluginLoadingStates((prev) => ({ ...prev, [pluginId]: { loading: false, error: null } }));
        setInstalledPlugins((prev) => new Set([...prev]));
        notificationService.success("Plugin Loaded", `${pluginId} has been loaded successfully`);
      } else {
        throw new Error("Failed to load plugin component");
      }
    } catch (error) {
      console.error(`[Dashboard] Failed to load plugin ${pluginId}:`, error);
      setPluginLoadingStates((prev) => ({
        ...prev,
        [pluginId]: { loading: false, error: error instanceof Error ? error.message : "Unknown error" },
      }));
      notificationService.error(
        "Plugin Load Failed",
        `Failed to load ${pluginId}. ${error instanceof Error ? error.message : "Please try again"}`,
      );
    }
  }, []);

  const handleUninstallPlugin = useCallback(async (pluginId: string) => {
    try {
      await pluginLoader.uninstallPlugin(pluginId);

      setInstalledPlugins((prev) => {
        const newSet = new Set(prev);
        newSet.delete(pluginId);
        return newSet;
      });

      const pluginToTabMap: Record<string, string> = {
        "swrl-editor-plugin": "SWRL",
        "graph-view-plugin": "Graph",
        "fuzzy-ontology-plugin": "Fuzzy",
        "change-assistant-plugin": "Changes",
        "sparql-query-plugin": "SPARQL",
        "reasoner-plugin": "Reasoner",
        "spreadsheet-import-plugin": "SpreadsheetImport",
      };

      const tabId = pluginToTabMap[pluginId];
      if (tabId) {
        setVisibleMainTabs((prev) => prev.filter((t) => t !== tabId));
        setMainTab((current) => (current === tabId ? "Entities" : current));
      }

      console.log(`[Dashboard] Plugin ${pluginId} uninstalled`);
      clearPluginUpdateCache();
      setHasPluginUpdates(false);
    } catch (error) {
      console.error(`[Dashboard] Failed to uninstall plugin ${pluginId}:`, error);
      throw error;
    }
  }, []);

  const waitForProcessingComplete = useCallback(
    async (currentProjectId: string): Promise<{ ready: boolean; error?: string; status?: string }> => {
      const POLL_INTERVAL_MS = 3000;
      const deadline = Date.now() + 15 * 60 * 1000;

      while (true) {
        try {
          const statusRes = await apiClient.get<any>(`/api/ontology/status/${encodeProjectId(currentProjectId)}`);
          const status = statusRes?.data?.status || statusRes?.status;

          console.log(`[Dashboard] Project ${currentProjectId} status:`, status);

          if (status === "COMPLETED") {
            const topLevel = Number(statusRes?.data?.topLevelClasses ?? 0);
            const hierarchyReady = statusRes?.data?.hierarchyReady ?? topLevel > 0;
            const graphReady = statusRes?.data?.graphReady ?? (Number(statusRes?.data?.graphSize ?? 0) > 0);
            if (hierarchyReady || topLevel > 0) {
              setLoadingStatusMessage("");
              return { ready: true, status };
            }
            if (graphReady || statusRes?.data?.hierarchyWarming) {
              setLoadingStatusMessage(
                sanitizeImportMessage(statusRes?.data?.statusMessage) || "Loading class hierarchy…",
              );
              setIsHierarchyLoading(true);
              if (Date.now() >= deadline) {
                return {
                  ready: false,
                  status: "HIERARCHY_WARMING",
                  error: "Class hierarchy is still building. The file is large — try opening it again in a few minutes.",
                };
              }
              await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
              continue;
            }
            setLoadingStatusMessage("");
            return { ready: true, status };
          }

          if (status === "ERROR") {
            console.error("[Dashboard] Project processing failed");
            const errorMessage = statusRes?.data?.errorMessage || statusRes?.data?.error || "Import failed";
            return { ready: false, error: errorMessage, status };
          }

          if (status === "PROCESSING") {
            const stage = statusRes?.data?.stage;
            const progress = statusRes?.data?.progress;
            const label = importStageLabel(stage, statusRes?.data?.statusMessage);
            const progressText = progress != null ? ` (${progress}%)` : "";
            setLoadingStatusMessage(`${label}${progressText}`);
            setIsInitialLoading(true);

            if (Date.now() >= deadline) {
              return {
                ready: false,
                error: "Processing is taking longer than expected. The file is large — please check back in a few minutes.",
                status,
              };
            }
            await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
            continue;
          }

          console.warn("[Dashboard] Unknown status, allowing load attempt:", status);
          return { ready: true, status };
        } catch (error: any) {
          if (error?.status === 404) {
            console.log("[Dashboard] No editor status record yet for", currentProjectId);
            return { ready: true, status: "NOT_REGISTERED" };
          }
          console.error("[Dashboard] Error checking project status:", error);
          return { ready: true };
        }
      }
    },
    [],
  );

  const resolveUserEmail = useCallback(() => {
    if (user?.email) return user.email;
    const token = user?.token || (typeof localStorage !== "undefined" ? localStorage.getItem("authToken") : null);
    return decodeTokenEmail(token);
  }, [user?.email, user?.token]);

  const fetchData = useCallback(
    async (currentProjectId: string, waitForCompletion = false, parentProjectId?: string, forceRefresh = false) => {
      setLoadFailure(null);
      if (!forceRefresh && currentProjectId === projectId && classHierarchy.length > 0 && metadata) {
        console.log("[Dashboard] ⚡ Project already loaded, skipping re-fetch:", currentProjectId);
        setIsInitialLoading(false);
        setIsHierarchyLoading(false);
        setIsMetadataLoading(false);
        setIsPropertiesLoading(false);
        setIsIndividualsLoading(false);
        setIsAnnotationPropertiesLoading(false);
        setIsDatatypesLoading(false);
        setLoadingStatusMessage("");
        void apiClient
          .get<any>(`/api/ontology/metadata/${encodeURIComponent(currentProjectId)}`)
          .then((res: any) => {
            const data = res?.data || res;
            if (data?.filename && data.filename !== activeFileName) {
              setActiveFileName(data.filename);
            }
          })
          .catch(() => {
          });
        return null;
      }

      setSelectedItem(null);
      setSearchQuery("");

      if (waitForCompletion) {
        setIsInitialLoading(true);
      }

      const isAdminFlow = !!parentProjectId;

      if (currentProjectId) {
        const earlySyncModeKey = userScopedKey(`ontocode_sync_mode_${currentProjectId}`);
        const earlySavedSyncMode = localStorage.getItem(earlySyncModeKey);
        {
          const applyDirectly = earlySavedSyncMode === null || earlySavedSyncMode === "public";
          ontologyMutationService.setRealTimeSync(applyDirectly);
          ontologyMutationService.setDraftRequired(false);
          setSyncMode(applyDirectly ? "public" : "private");
          if (!applyDirectly && user && isAdminFlow) {
            startDraftCopySession(currentProjectId, resolveMutationActor(user.userId, user.username).userId, { showModal: true });
          }
          console.log("[Dashboard] 🔍 Early syncMode restore (covers admin flow):", {
            currentProjectId,
            isAdminFlow,
            earlySavedSyncMode,
            applyDirectly,
          });
        }
      }

      console.log(`Loading ontology "${currentProjectId}"...`);
      console.log("[Dashboard] 🔄 Fetching data for project:", currentProjectId);
      console.log("[Dashboard]  Admin flow:", isAdminFlow, "Parent project:", parentProjectId);

      if (window.vscode) {
        window.vscode.postMessage({ type: "requestCollaborationStatus" });
      }

      let loadGeneration = 0;
      let keepInitialLoadingForHierarchy = false;

      try {
        if (!forceRefresh && !isExpectingFileReady) {
          console.log("[Dashboard] ⚡ Skipping status check for existing file - loading directly from GraphDB");
        } else if (!forceRefresh) {
          console.log("[Dashboard] Waiting for file processing to complete...");
          const result = await waitForProcessingComplete(currentProjectId);

          if (!result.ready) {
            if (result.status === "HIERARCHY_WARMING") {
              console.log("[Dashboard] Graph ready, hierarchy still warming — proceeding with retry loop");
              setIsHierarchyLoading(true);
              setLoadingStatusMessage(result.error || "Loading class tree…");
            } else {
              const errorTitle = result.status === "ERROR" ? "Import Failed" : "Loading Failed";
              const errorMessage = result.error || "Unable to load ontology";

              console.error(`[Dashboard] Cannot load project: ${result.status}`, result.error);
              notificationService.error(errorTitle, errorMessage);
              setIsInitialLoading(false);
              return null;
            }
          }
        } else {
          console.log("[Dashboard] ⚡ Force refresh mode - skipping processing status check");
        }

        console.log("[Dashboard] File processing complete, fetching ontology data...");
        console.log("[Dashboard] 📡 Loading data from GraphDB database for:", currentProjectId);

        const encodedProjectId = encodeURIComponent(currentProjectId);

        const cacheBuster = forceRefresh ? `?_t=${Date.now()}` : "";
        const entityDraftScopeQuery = isDraftScopeActive()
          ? (cacheBuster ? "&draft=true" : "?draft=true")
          : "";

        loadGeneration = ++fetchDataGenerationRef.current;
        if (fetchAbortControllerRef.current) {
          fetchAbortControllerRef.current.abort();
        }
        if (isDesktop()) {
          desktopDeferredSectionsLoadedRef.current.clear();
        }
        setIsHierarchyLoading(true);
        setIsMetadataLoading(true);
        setIsPropertiesLoading(true);
        setIsIndividualsLoading(true);
        setIsAnnotationPropertiesLoading(true);
        setIsDatatypesLoading(true);
        setLoadingStatusMessage(
          isDesktop() ? "Loading ontology into memory…" : "Loading classes...",
        );
        const abortController = new AbortController();
        fetchAbortControllerRef.current = abortController;
        const signal = abortController.signal;
        const isStaleLoad = () => signal.aborted || fetchDataGenerationRef.current !== loadGeneration;

        const applyDeclarationCounts = (countsRes: any) => {
          const patch = extractDeclarationCountsPatch(countsRes);
          if (!patch) return;
          setMetadata((prev) => ({
            ...(prev || {}),
            ...patch,
          }) as OntologyMetadata);
        };

        const applyMetadataResponse = (metadataRes: any) => {
          if (!metadataRes) return;
          const metadataData = metadataRes?.data || metadataRes;
          if (!metadataData || typeof metadataData !== "object") return;
          const annotationsData = metadataData?.annotations || [];
          const imports = metadataData?.imports || [];
          const gciAxioms = metadataData?.axioms || [];
          console.log("[Dashboard] 🏷️ metadataData.filename check:", metadataData?.filename, "full metadataData keys:", metadataData ? Object.keys(metadataData) : null);
          if (metadataData?.filename) setActiveFileName(metadataData.filename);
          setMetadata((prev) => ({
            ...metadataData,
            annotations: annotationsData,
            prefixes: metadataData?.prefixes || [],
            classCount: (metadataData?.classCount > 0 ? metadataData.classCount : null)
              ?? (metadataData?.counts?.classes > 0 ? metadataData.counts.classes : null)
              ?? (prev as any)?.classCount
              ?? 0,
            objectPropertyCount: (metadataData?.objectPropertyCount > 0 ? metadataData.objectPropertyCount : null)
              ?? (metadataData?.counts?.objectProperties > 0 ? metadataData.counts.objectProperties : null)
              ?? (prev as any)?.objectPropertyCount
              ?? 0,
            dataPropertyCount: (metadataData?.dataPropertyCount > 0 ? metadataData.dataPropertyCount : null)
              ?? (metadataData?.counts?.dataProperties > 0 ? metadataData.counts.dataProperties : null)
              ?? (prev as any)?.dataPropertyCount
              ?? 0,
            individualCount: (metadataData?.individualCount > 0 ? metadataData.individualCount : null)
              ?? (metadataData?.counts?.individuals > 0 ? metadataData.counts.individuals : null)
              ?? (prev as any)?.individualCount
              ?? 0,
            annotationPropertyCount: (metadataData?.annotationPropertyCount > 0 ? metadataData.annotationPropertyCount : null)
              ?? (metadataData?.counts?.annotationProperties > 0 ? metadataData.counts.annotationProperties : null)
              ?? (prev as any)?.annotationPropertyCount
              ?? 0,
            gciCount: metadataData?.gciCount ?? (prev as any)?.gciCount,
            hiddenGciCount: metadataData?.hiddenGciCount ?? (prev as any)?.hiddenGciCount,
          }) as OntologyMetadata);
          setOntologyImports(Array.isArray(imports) ? imports : []);
          setGeneralClassAxioms(
            Array.isArray(gciAxioms)
              ? gciAxioms.map((axiom: any) => ({
                id: axiom.id,
                value: axiom.value,
                subClass: axiom.subClass || "",
                superClass: axiom.superClass || "",
                definition: axiom.subClass || axiom.definition || "",
                superClassIri: axiom.superClass || axiom.superClassIri || "",
                subExpression: axiom.subClass || axiom.subExpression || "",
                type: axiom.type,
              }))
              : [],
          );
          setOntologyAnnotations(normalizeOntologyAnnotations(annotationsData));
          setPrefixMappings(normalizePrefixMappings(metadataData?.prefixes));
        };

        const applyPropertiesResponse = (propertiesRes: any) => {
          if (!propertiesRes) return;
          const allProps = Array.isArray(propertiesRes?.data)
            ? propertiesRes.data
            : Array.isArray(propertiesRes?.properties)
              ? propertiesRes.properties
              : Array.isArray(propertiesRes)
                ? propertiesRes
                : [];
          const opList = allProps.filter((p: Property) => p.type === "ObjectProperty");
          setObjectProperties(opList);
          const opMap = new Map<string, any>();
          opList.forEach((p: Property) => opMap.set(p.id, { ...p, children: [], hasChildren: false }));
          const topObjectProperty: any = {
            id: "http://www.w3.org/2002/07/owl#topObjectProperty",
            label: "owl:topObjectProperty",
            type: "ObjectProperty" as const,
            children: [] as any[],
            hasChildren: false,
            annotations: {},
          };
          opList.forEach((p: Property) => {
            const node = opMap.get(p.id);
            if (p.superProperties && p.superProperties.length > 0) {
              let added = false;
              p.superProperties.forEach((superId) => {
                if (superId === topObjectProperty.id) {
                  topObjectProperty.children.push(node);
                  topObjectProperty.hasChildren = true;
                  added = true;
                } else if (opMap.has(superId)) {
                  const parent = opMap.get(superId);
                  parent.children.push(node);
                  parent.hasChildren = true;
                  added = true;
                }
              });
              if (!added) {
                topObjectProperty.children.push(node);
                topObjectProperty.hasChildren = true;
              }
            } else {
              topObjectProperty.children.push(node);
              topObjectProperty.hasChildren = true;
            }
          });
          setObjectPropertyHierarchy([topObjectProperty]);
          const dpList = allProps.filter((p: Property) => p.type === "DatatypeProperty");
          setDataProperties(dpList);
          const dpMap = new Map<string, any>();
          dpList.forEach((p: Property) => dpMap.set(p.id, { ...p, children: [], hasChildren: false }));
          const topDataProperty: any = {
            id: "http://www.w3.org/2002/07/owl#topDataProperty",
            label: "owl:topDataProperty",
            type: "DatatypeProperty",
            children: [] as any[],
            hasChildren: false,
            annotations: {},
          };
          dpList.forEach((p: Property) => {
            const node = dpMap.get(p.id);
            if (p.superProperties && p.superProperties.length > 0) {
              let added = false;
              p.superProperties.forEach((superId) => {
                if (superId === topDataProperty.id) {
                  topDataProperty.children.push(node);
                  topDataProperty.hasChildren = true;
                  added = true;
                } else if (dpMap.has(superId)) {
                  const parent = dpMap.get(superId);
                  parent.children.push(node);
                  parent.hasChildren = true;
                  added = true;
                }
              });
              if (!added) {
                topDataProperty.children.push(node);
                topDataProperty.hasChildren = true;
              }
            } else {
              topDataProperty.children.push(node);
              topDataProperty.hasChildren = true;
            }
          });
          setDataPropertyHierarchy([topDataProperty]);
        };

        let desktopOwlapiReady = false;
        if (isDesktop()) {
          const warm = await warmOntologyInMemory(currentProjectId, {
            timeoutMs: 300_000,
            onStatus: (msg) => {
              if (!isStaleLoad()) setLoadingStatusMessage(msg);
            },
          });
          if (isStaleLoad()) return null;
          desktopOwlapiReady = warm.ready;
          if (warm.ready) {
            owlapiReadyHandledRef.current = currentProjectId;
            desktopHierarchyDeferredForProject.current = null;
            console.log("[Dashboard] OWLAPI fast-open ready — using in-memory hierarchy");
            applyDeclarationCounts(warm);
            setLoadingStatusMessage("Loading classes…");
            desktopDeferredSectionsLoadedRef.current.clear();
          } else if (warm.sparqlFallback) {
            console.warn(
              "[Dashboard] OWLAPI fast-open unavailable (no on-disk file or insufficient heap) — SPARQL/snapshot fallback",
            );
            if (isDesktop()) {
              desktopHierarchyDeferredForProject.current = currentProjectId;
              setIsHierarchyLoading(true);
              setLoadingStatusMessage("Opening ontology (fast path)…");
            }
          } else {
            console.log("[Dashboard] OWLAPI warm in progress — deferring hierarchy until fast-open completes");
            desktopHierarchyDeferredForProject.current = currentProjectId;
            setIsHierarchyLoading(true);
            setLoadingStatusMessage("Opening ontology (fast path)…");
          }
        } else {
          console.log("[Dashboard] Web mode — Fuseki/Mongo hierarchy (no auto OWLAPI warm)");
        }

        let instanceCountsData: any = {};
        setClassInstanceCounts({});

        if (!desktopOwlapiReady && desktopHierarchyDeferredForProject.current === currentProjectId) {
          console.log("[Dashboard] Deferring class hierarchy — awaiting OWLAPI fast-open");
          setIsHierarchyLoading(true);
          setLoadingStatusMessage("Opening ontology (fast path)…");
        }

        const hierarchyUserId = resolveMutationActor(user?.userId, user?.username).userId;
        const draftScopeParam = isDraftScopeActive() ? "&draft=true" : "";
        const topLevelClassesRes = (!desktopOwlapiReady && desktopHierarchyDeferredForProject.current === currentProjectId) ? null : await apiClient
          .get<any>(
            `/api/ontology/classes/top-level/${encodedProjectId}?limit=5000&userId=${encodeURIComponent(hierarchyUserId)}${draftScopeParam}${cacheBuster ? "&" + cacheBuster.substring(1) : ""}`,
            undefined,
            { signal },
          )
          .catch((e: any) => {
            if (e?.name === "AbortError" || e?.code === "ERR_CANCELED") throw e;
            const status = e?.status ?? e?.response?.status;
            console.error("[Dashboard] Top-level class fetch failed:", e?.message || e);
            if (status === 503) {
              if (!isStaleLoad()) {
                setIsHierarchyLoading(true);
                setLoadingStatusMessage("Ontology editor is busy — still loading…");
              }
            } else {
              setLoadingStatusMessage("Could not load the class hierarchy. Retrying may help.");
            }
            return null;
          });

        const hierarchyBuilding =
          topLevelClassesRes &&
          (topLevelClassesRes?.hierarchyReady === false ||
            topLevelClassesRes?.status === 202 ||
            topLevelClassesRes?.success === false);
        if (hierarchyBuilding && !isStaleLoad()) {
          setLoadingStatusMessage(
            topLevelClassesRes?.message ||
            "Loading class tree…",
          );
          setIsHierarchyLoading(true);
        }

        let topLevelClasses: any[] = [];
        const tlRes = topLevelClassesRes?.data ?? topLevelClassesRes;
        if (topLevelClassesRes && !hierarchyBuilding) {
          topLevelClasses = Array.isArray(tlRes?.classes)
            ? tlRes.classes
            : Array.isArray(tlRes?.data?.classes)
              ? tlRes.data.classes
              : Array.isArray(tlRes?.data)
                ? tlRes.data
                : Array.isArray(topLevelClassesRes)
                  ? topLevelClassesRes
                  : [];
        }
        const isTruncated = !!(tlRes?.truncated);
        const tlTotal = tlRes?.topLevelTotal !== undefined ? Number(tlRes.topLevelTotal) : undefined;
        if (!isStaleLoad()) {
          setTopLevelTruncated(isTruncated);
          setTopLevelTotal(tlTotal ?? 0);
        }
        const topLevelNodes: TreeNode[] = topLevelClasses.map((c: TopLevelClass) => ({
          ...c,
          label: c.label ?? c.id ?? "",
          children: [],
          hasChildren: c.hasChildren !== false,
          subClassOfAxioms: [
            { id: "http://www.w3.org/2002/07/owl#Thing", type: "SubClassOf", definition: "owl:Thing" },
          ],
        }));
        const resolvedCounts = instanceCountsData && typeof instanceCountsData === "object" ? instanceCountsData : {};
        const sentinelNode: TreeNode = {
          id: "__load_more_top_level__",
          label: `Load more classes…`,
          children: [],
          hasChildren: false,
          annotations: {},
        };
        const owlThingChildren = applyInstanceCountsToTree(topLevelNodes, resolvedCounts);
        if (isTruncated) owlThingChildren.push(sentinelNode);
        const owlThingNode: TreeNode = {
          id: "http://www.w3.org/2002/07/owl#Thing",
          label: "owl:Thing",
          children: owlThingChildren,
          hasChildren: topLevelNodes.length > 0,
          annotations: {},
        };
        const applyTopLevelToHierarchy = (classes: TopLevelClass[], truncated = false, total = 0) => {
          const nodes: TreeNode[] = classes.map((c: TopLevelClass) => ({
            ...c,
            label: c.label ?? c.id ?? "",
            children: [],
            hasChildren: c.hasChildren !== false,
            subClassOfAxioms: [
              { id: "http://www.w3.org/2002/07/owl#Thing", type: "SubClassOf", definition: "owl:Thing" },
            ],
          }));
          const children = applyInstanceCountsToTree(nodes, resolvedCounts);
          if (truncated) {
            children.push({
              id: "__load_more_top_level__",
              label: "Load more classes…",
              children: [],
              hasChildren: false,
              annotations: {},
            });
          }
          setClassHierarchy(
            applyInstanceCountsToTree(
              [
                {
                  id: "http://www.w3.org/2002/07/owl#Thing",
                  label: "owl:Thing",
                  children,
                  hasChildren: nodes.length > 0,
                  annotations: {},
                },
              ],
              resolvedCounts,
            ),
          );
          if (!isStaleLoad()) {
            setTopLevelTruncated(truncated);
            setTopLevelTotal(total);
          }
        };

        if (!hierarchyBuilding) {
          const hierarchyDeferred =
            isDesktop() && desktopHierarchyDeferredForProject.current === currentProjectId;
          if (!hierarchyDeferred) {
            applyTopLevelToHierarchy(topLevelClasses, isTruncated, tlTotal ?? 0);
            if (!isStaleLoad()) {
              if (topLevelClasses.length > 0) {
                setLoadingStatusMessage("");
                setIsHierarchyLoading(false);
                if (showFileLoadingToasts()) notificationService.success("Ready", "Class tree is available.");
              } else if (tlTotal === 0) {
                setLoadingStatusMessage("");
                setIsHierarchyLoading(false);
              }
            }
          }
        }
        applyDeclarationCounts(topLevelClassesRes);

        if (!desktopOwlapiReady && !isStaleLoad()) {
          apiClient
            .get<any>(withDraftScope(`/api/ontology/classes/instance-counts/${encodedProjectId}${cacheBuster}`), undefined, { signal })
            .then((instanceCountsRes: any) => {
              if (isStaleLoad()) return;
              const payload = instanceCountsRes?.data || instanceCountsRes;
              const data = payload?.data || payload || {};
              if (!data || typeof data !== "object") return;
              setClassInstanceCounts(data);
              setClassHierarchy((prev) => (prev.length > 0 ? applyInstanceCountsToTree(prev, data) : prev));
            })
            .catch((e: any) => {
              console.warn("[Dashboard] Instance counts fetch failed (non-blocking):", e?.message);
            });
        }

        const needsHierarchyRetry =
          topLevelClassesRes !== null && !hierarchyBuilding && topLevelClasses.length === 0 && (tlTotal ?? 0) > 0 && !isStaleLoad();
        if (needsHierarchyRetry) {
          setIsHierarchyLoading(true);
          setLoadingStatusMessage("Loading class hierarchy…");
          void (async () => {
            for (let i = 0; i < 300 && !signal.aborted; i++) {
              await new Promise((r) => setTimeout(r, 2000));
              try {
                const retry = await apiClient.get<any>(
                  `/api/ontology/classes/top-level/${encodedProjectId}?limit=5000&userId=${encodeURIComponent(hierarchyUserId)}${draftScopeParam}${cacheBuster ? "&" + cacheBuster.substring(1) : ""}`,
                  undefined,
                  { signal },
                );
                const classes = Array.isArray(retry?.classes)
                  ? retry.classes
                  : Array.isArray(retry?.data?.classes)
                    ? retry.data.classes
                    : [];
                if (classes.length > 0) {
                  applyTopLevelToHierarchy(classes, !!retry?.truncated, Number(retry?.topLevelTotal) || 0);
                  applyDeclarationCounts(retry);
                  setLoadingStatusMessage("");
                  setIsHierarchyLoading(false);
                  setIsInitialLoading(false);
                  if (showFileLoadingToasts()) notificationService.success("Ready", "Class tree is available.");
                  return;
                }
              } catch {
              }
            }
            setIsHierarchyLoading(false);
            setIsInitialLoading(false);
            showToast("Could not load the class hierarchy. The ontology may be too large or the server timed out.", "error");
            onGoToProjectDashboardRef.current?.();
          })();
        } else if (hierarchyBuilding && !isStaleLoad()) {
          void (async () => {
            const maxIter = isDesktop() ? 300 : 120;
            for (let i = 0; i < maxIter && !signal.aborted; i++) {
              await new Promise((r) => setTimeout(r, 2000));
              try {
                const cs = await apiClient.get<any>(
                  `/api/ontology/cache-status/${encodedProjectId}${cacheBuster}`,
                  undefined,
                  { signal },
                );
                applyDeclarationCounts(cs);
                if (cs?.hierarchyReady ?? cs?.owlapiReady) {
                  const retry = await apiClient.get<any>(
                    `/api/ontology/classes/top-level/${encodedProjectId}?limit=5000&userId=${encodeURIComponent(hierarchyUserId)}${draftScopeParam}${cacheBuster ? "&" + cacheBuster.substring(1) : ""}`,
                    undefined,
                    { signal },
                  );
                  const classes = Array.isArray(retry?.classes) ? retry.classes : [];
                  if (classes.length > 0) {
                    applyTopLevelToHierarchy(classes, !!retry?.truncated, Number(retry?.topLevelTotal) || 0);
                    applyDeclarationCounts(retry);
                    setLoadingStatusMessage("");
                    setIsHierarchyLoading(false);
                    setIsInitialLoading(false);
                    return;
                  }
                }
              } catch {
              }
            }
            setIsHierarchyLoading(false);
            setIsInitialLoading(false);
            if (isDesktop()) {
              setLoadFailure({
                message: "Ontology index build timed out. The file may be too large for this machine.",
                projectId: currentProjectId,
              });
            } else {
              showToast("Ontology index build timed out. The file may be too large for the current configuration.", "error");
              onGoToProjectDashboardRef.current?.();
            }
          })();
        }
        if (isDesktop() && !isStaleLoad()) {
          try {
            const cs = await apiClient.get<any>(
              `/api/ontology/cache-status/${encodedProjectId}${cacheBuster}`,
              undefined,
              { signal },
            );
            if (cs?.owlapiReady ?? cs?.data?.owlapiReady) {
              desktopOwlapiReady = true;
            }
            applyDeclarationCounts(cs);
          } catch (e) {
            console.debug("[Dashboard] cache-status after top-level:", e);
          }
        }
        const desktopDeferredHierarchy = isDesktop() && !desktopOwlapiReady;
        const hierarchyVisible = topLevelClasses.length > 0 || tlTotal === 0;
        keepInitialLoadingForHierarchy =
          !hierarchyVisible || hierarchyBuilding || needsHierarchyRetry;
        if (!hierarchyBuilding && !needsHierarchyRetry && hierarchyVisible) {
          setLoadingStatusMessage(desktopDeferredHierarchy ? "Loading ontology into memory…" : "");
          setIsHierarchyLoading(false);
          setIsInitialLoading(false);
        } else if (!hierarchyVisible && !isStaleLoad()) {
          setIsHierarchyLoading(true);
          setLoadingStatusMessage((prev) => prev || "Loading class tree…");
        }

        if (desktopDeferredHierarchy && hierarchyVisible && !isStaleLoad()) {
          void (async () => {
            for (let i = 0; i < 90 && !signal.aborted; i++) {
              await new Promise((r) => setTimeout(r, 2000));
              try {
                const cs = await apiClient.get<any>(
                  `/api/ontology/cache-status/${encodedProjectId}${cacheBuster}`,
                  undefined,
                  { signal },
                );
                applyDeclarationCounts(cs);
                if (cs?.owlapiReady ?? cs?.data?.owlapiReady) {
                  setLoadingStatusMessage("");
                  setIsInitialLoading(false);
                  return;
                }
                if (i === 2) {
                  void warmOntologyInMemory(currentProjectId, {
                    timeoutMs: 120_000,
                    onStatus: (m) => setLoadingStatusMessage(m || "Opening ontology (fast path)…"),
                  });
                }
              } catch {
              }
            }
            setLoadingStatusMessage("");
            setIsInitialLoading(false);
          })();
        }

        if (!isStaleLoad()) {
          setIsMetadataLoading(true);
          setIsPropertiesLoading(true);
          setIsIndividualsLoading(true);
          setIsAnnotationPropertiesLoading(true);
          setIsDatatypesLoading(true);
        }

        const desktopOwlApiGate: Promise<void> = (async () => {
          if (!isDesktop() || signal.aborted) return;
          setLoadingStatusMessage("Opening ontology (fast path)…");
          const warm = await warmOntologyInMemory(currentProjectId, { timeoutMs: 300_000 });
          if (!warm.ready && !signal.aborted) {
            await waitForDesktopOwlApiReady(currentProjectId, {
              timeoutMs: 300_000,
              pollMs: 2000,
              signal,
            });
          }
          if (!isStaleLoad() && !warm.ready) {
            console.warn("[Dashboard] OWLAPI warm still in progress — entity tabs will retry");
          }
          if (!isStaleLoad()) setLoadingStatusMessage("");
        })();

        void (async () => {
          await desktopOwlApiGate;
          if (isStaleLoad()) return;
          try {
            if (isDesktop()) {
              try {
                const cs = await apiClient.get<any>(
                  `/api/ontology/cache-status/${encodedProjectId}${cacheBuster}`,
                  undefined,
                  { signal },
                );
                if (!isStaleLoad()) applyDeclarationCounts(cs);
              } catch (e) {
                console.debug("[Dashboard] cache-status counts:", e);
              }
            }
            let res: any = null;
            try {
              res = await apiClient.get<any>(
                `/api/ontology/metadata/${encodedProjectId}${cacheBuster}${cacheBuster ? "&" : "?"}userId=${encodeURIComponent(hierarchyUserId)}${draftScopeParam}`,
                undefined,
                { signal },
              );
              if (!isStaleLoad()) applyMetadataResponse(res);
            } catch (e: any) {
              if (e?.name === "AbortError" || e?.code === "ERR_CANCELED") throw e;
              console.warn("[Dashboard] Metadata request failed, retrying:", e?.message || e);
            }

            if (!isDesktop() && !isStaleLoad() && metadataStillSettling(res)) {
              await retryUntilSettled(
                () => apiClient.get<any>(
                  `/api/ontology/metadata/${encodedProjectId}?_t=${Date.now()}&userId=${encodeURIComponent(hierarchyUserId)}${draftScopeParam}`,
                  undefined,
                  { signal },
                ),
                (again) => { if (!isStaleLoad()) { applyMetadataResponse(again); } },
                { attempts: 20, waitMs: 3000, stopped: () => signal.aborted || isStaleLoad() },
              );
            }
          } catch (e: any) {
            if (e?.name !== "AbortError" && e?.code !== "ERR_CANCELED") {
              console.error("[Dashboard] Metadata/counts load failed:", e?.message || e);
            }
          } finally {
            if (!isStaleLoad()) setIsMetadataLoading(false);
          }
        })();

        void (async () => {
          await desktopOwlApiGate;
          if (isStaleLoad()) return;
          try {
            const fetchUrl = `/api/ontology/properties/${encodedProjectId}${cacheBuster}${entityDraftScopeQuery}`;
            const res = isDesktop()
              ? await getOntologyListWithRetry<any>(fetchUrl, { signal, maxAttempts: 20, delayMs: 2000 })
              : await apiClient.get<any>(fetchUrl, undefined, { signal });
            if (!isStaleLoad() && res) {
              applyPropertiesResponse(res);
            }
          } catch (e: any) {
            if (e?.name !== "AbortError" && e?.code !== "ERR_CANCELED") {
              console.error("[Dashboard] Properties load failed:", e?.message || e);
            }
          } finally {
            if (!isStaleLoad()) setIsPropertiesLoading(false);
          }
        })();

        void (async () => {
          await desktopOwlApiGate;
          if (isStaleLoad()) return;
          try {
            const individualsBaseUrl = `/api/ontology/individuals/${encodedProjectId}${cacheBuster}${entityDraftScopeQuery}`;
            const fetchUrl = `${individualsBaseUrl}${individualsBaseUrl.includes("?") ? "&" : "?"}limit=10000`;
            const res = isDesktop()
              ? await getOntologyListWithRetry<any>(fetchUrl, { signal, maxAttempts: 20, delayMs: 2000 })
              : await apiClient.get<any>(fetchUrl, undefined, { signal });
            if (!isStaleLoad() && res) {
              setIndividuals(
                Array.isArray(res?.data)
                  ? res.data
                  : Array.isArray(res?.individuals)
                    ? res.individuals
                    : [],
              );
            }
          } catch (e: any) {
            if (e?.name !== "AbortError" && e?.code !== "ERR_CANCELED") {
              console.error("[Dashboard] Individuals load failed:", e?.message || e);
            }
          } finally {
            if (!isStaleLoad()) setIsIndividualsLoading(false);
          }
        })();

        void (async () => {
          await desktopOwlApiGate;
          if (isStaleLoad()) return;
          try {
            const fetchUrl = `/api/ontology/annotation-properties/${encodedProjectId}${cacheBuster}${entityDraftScopeQuery}`;
            const res = isDesktop()
              ? await getOntologyListWithRetry<any>(fetchUrl, { signal, maxAttempts: 20, delayMs: 2000 })
              : await apiClient.get<any>(fetchUrl, undefined, { signal });
            if (!isStaleLoad() && res) {
              const merged = mergeAnnotationProperties(
                (Array.isArray(res?.data)
                  ? res.data
                  : Array.isArray(res?.annotationProperties)
                    ? res.annotationProperties
                    : []
                ).map(mapAnnotationProperty),
              );
              setAnnotationProperties(merged);
              setAnnotationPropertyHierarchy(buildAnnotationPropertyHierarchy(merged));
            }
          } catch (e: any) {
            if (e?.name !== "AbortError" && e?.code !== "ERR_CANCELED") {
              console.error("[Dashboard] Annotation properties load failed:", e?.message || e);
            }
          } finally {
            if (!isStaleLoad()) setIsAnnotationPropertiesLoading(false);
          }
        })();

        void (async () => {
          await desktopOwlApiGate;
          if (isStaleLoad()) return;
          try {
            const fetchUrl = `/api/ontology/datatypes/${encodedProjectId}${cacheBuster}${entityDraftScopeQuery}`;
            const res = isDesktop()
              ? await getOntologyListWithRetry<any>(fetchUrl, { signal, maxAttempts: 20, delayMs: 2000 })
              : await apiClient.get<any>(fetchUrl, undefined, { signal });
            if (!isStaleLoad() && res) {
              setDatatypes(
                Array.isArray(res?.data) ? res.data : Array.isArray(res?.datatypes) ? res.datatypes : [],
              );
            }
          } catch (e: any) {
            if (e?.name !== "AbortError" && e?.code !== "ERR_CANCELED") {
              console.error("[Dashboard] Datatypes load failed:", e?.message || e);
            }
          } finally {
            if (!isStaleLoad()) setIsDatatypesLoading(false);
          }
        })();

        console.log("[Dashboard] 🔍 File loading decision - isAdminFlow:", isAdminFlow);
        if (!isAdminFlow) {
          console.log("[Dashboard] ✅ Non-admin flow - fetching files for user");
          try {
            const lists = await fetchProjects();

            const isNonWorkspaceMode = !initialProjectId && !user?.workspaceId && !isDesktop();

            if (!lists) {
              console.warn("[Dashboard] ?? No project list available");
              setIsCurrentFileShared(false);
              if (isNonWorkspaceMode) {
                ontologyMutationService.setRealTimeSync(true);
                setSyncMode("public");
                console.log("[Dashboard] ?? Non-workspace mode - applying changes directly to GraphDB");
              } else {
                ontologyMutationService.setRealTimeSync(false);
                setSyncMode("private");
                console.log("[Dashboard] ?? File is private - using draft mode (click Save to apply changes)");
              }
            }

            const myProjectsList = Array.isArray(lists?.myFiles) ? lists.myFiles : [];
            const sharedProjectsList = Array.isArray(lists?.sharedFiles) ? lists.sharedFiles : [];

            const isSharedWithMe = sharedProjectsList.some((f: any) => f.id === currentProjectId);
            const isSharedByMe = myProjectsList.some(
              (f: any) => f.id === currentProjectId && f.sharedWith && f.sharedWith.length > 0,
            );
            const hasProjectMembers = myProjectsList.some(
              (f: any) =>
                f.id === currentProjectId &&
                ((f.memberCount && f.memberCount > 1) || (f.members && f.members.length > 1)),
            );
            const isShared = isSharedWithMe || isSharedByMe || hasProjectMembers;
            setIsCurrentFileShared(isShared);

            console.log("[Dashboard] 📊 File shared status:", isShared, "for project:", currentProjectId);
            console.log("[Dashboard] 📥 Shared WITH me:", isSharedWithMe);
            console.log("[Dashboard] 📤 Shared BY me:", isSharedByMe);
            console.log("[Dashboard] 👥 Has project members:", hasProjectMembers);
            console.log(
              "[Dashboard] 📋 Shared files list:",
              sharedProjectsList.map((f: any) => f.id),
            );
            console.log(
              "[Dashboard] 📋 My files list:",
              myProjectsList.map((f: any) => f.id),
            );

            const syncModeKey = currentProjectId ? userScopedKey(`ontocode_sync_mode_${currentProjectId}`) : null;
            const savedSyncMode = syncModeKey ? localStorage.getItem(syncModeKey) : null;
            let shouldApplyDirectly: boolean;
            if (savedSyncMode !== null) {
              shouldApplyDirectly = savedSyncMode === "public";
            } else if (isNonWorkspaceMode) {
              shouldApplyDirectly = true;
            } else if (isShared) {
              shouldApplyDirectly = true;
            } else if (isDesktop()) {
              shouldApplyDirectly = false;
            } else if (currentProjectId) {
              const dbSyncMode = await userPreferencesService.getSyncMode(currentProjectId);
              if (dbSyncMode !== null) {
                shouldApplyDirectly = dbSyncMode === "public";
                if (syncModeKey) localStorage.setItem(syncModeKey, dbSyncMode);
              } else {
                shouldApplyDirectly = true;
              }
            } else {
              shouldApplyDirectly = true;
            }
            ontologyMutationService.setRealTimeSync(shouldApplyDirectly);
            ontologyMutationService.setDraftRequired(false);
            setSyncMode(shouldApplyDirectly ? "public" : "private");

            if (!shouldApplyDirectly && currentProjectId && !isShared && !isNonWorkspaceMode) {
              const effectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;
              startDraftCopySession(currentProjectId, effectiveUserId, { showModal: true });
            }

            if (currentProjectId && !isNonWorkspaceMode) {
              const effectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;
              void loadDraftSettings(currentProjectId, effectiveUserId).then((settings) => {
                if (!settings) return;
                const { requireDraftForMembers: rdm, isOwner } = settings;
                refreshOpenPRCount();
                if ((rdm || isProjectDraftEditorRoleRef.current) && !isOwner && !isProjectViewerRoleRef.current) {
                  if (shouldApplyDirectly) {
                    ontologyMutationService.setDraftRequired(true, () => setShowProPromptType('draftRequired'));
                  }
                }
              });
            } else {
              resetDraftSettings();
            }

            if (isDesktop() && !isShared) {
              console.log("[Dashboard] 📝 Desktop private draft mode (Save to publish)");
            } else if (isNonWorkspaceMode && !isShared) {
              console.log("[Dashboard] 📝 Non-workspace mode - mutations apply directly to GraphDB");
            }

            if (isShared) {
              console.log("[Dashboard] 📤 File is shared - enabling real-time collaboration");

              const handleDataChanged = async (changedProjectId: string) => {
                if (changedProjectId.startsWith("__deleted__:")) {
                  const deletedId = changedProjectId.replace("__deleted__:", "");
                  console.log("[Dashboard] ⚠️ Project deleted by another user:", deletedId);
                  notificationService.error("Project Deleted", "This project has been deleted by another user.");
                  return;
                }

                console.log("[Dashboard] 🔄 Change detected from another user! Refreshing data...");
                notificationService.info("New Changes Available", "Another user saved changes. Refreshing data...");

                await fetchData(changedProjectId, false, undefined, true);
                console.log("[Dashboard] ✅ Refresh complete, monitoring restarted");
              };

              try {
                const timestampData = await apiClient.get<{ updatedAt: string }>(
                  `/api/ontology/metadata/${currentProjectId}/timestamp`,
                );
                if (timestampData && timestampData.updatedAt) {
                  const currentTimestamp = new Date(timestampData.updatedAt).getTime();
                  syncService.startMonitoring(currentProjectId, handleDataChanged, currentTimestamp);
                  console.log("[Dashboard] 🔍 Started monitoring for changes (5 minutes)");
                }
              } catch (error) {
                console.warn("[Dashboard] Could not start change monitoring:", error);
              }
            } else {
              console.log("[Dashboard] 📝 File is private - using draft mode (click Save to apply changes)");
            }
          } catch (fileError) {
            console.error("[Dashboard] ❌ Failed to fetch files:", fileError);
            console.error(
              "[Dashboard] ❌ File error details:",
              fileError instanceof Error ? fileError.message : fileError,
            );
            setListOfFiles([]);
            setMyFiles([]);
            setSharedFiles([]);
          }
        } else {
          console.log("[Dashboard] ℹ️ Admin flow detected - skipping user file fetch (will use project files)");
          if (!isDesktop()) {
            const effectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;
            void loadDraftSettings(currentProjectId, effectiveUserId);
          }
        }

        syncService.stopMonitoring(currentProjectId);

        if (isAdminFlow && parentProjectId) {
          console.log("[Dashboard] 📂 Admin flow - Fetching files from project:", parentProjectId);
          await fetchProjectFiles(parentProjectId);
        } else {
          console.log("[Dashboard] ℹ️ Regular user flow - files already loaded from user email query");
        }

        if (isDesktop() && !isStaleLoad()) {
          scheduleSilentDesktopFusekiSync(currentProjectId);
        }

      } catch (error: any) {
        if (error?.name === "AbortError" || error?.code === "ERR_CANCELED" || error?.message?.includes("aborted")) {
          console.log("[Dashboard] fetchData cancelled (user switched files)");
          if (fetchDataGenerationRef.current === loadGeneration) {
            setIsInitialLoading(false);
            setIsHierarchyLoading(false);
            setIsMetadataLoading(false);
            setIsPropertiesLoading(false);
            setIsIndividualsLoading(false);
            setIsAnnotationPropertiesLoading(false);
            setIsDatatypesLoading(false);
            setLoadingStatusMessage("");
          }
          return null;
        }
        console.error("Failed to fetch data:", error);

        notificationService.error("Loading Failed", `Failed to load ontology "${currentProjectId}". Please try again.`);
        if (fetchDataGenerationRef.current === loadGeneration) {
          setIsHierarchyLoading(false);
          setIsMetadataLoading(false);
          setIsPropertiesLoading(false);
          setIsIndividualsLoading(false);
          setIsAnnotationPropertiesLoading(false);
          setIsDatatypesLoading(false);
        }
      } finally {
        if (fetchDataGenerationRef.current === loadGeneration && !keepInitialLoadingForHierarchy) {
          setIsInitialLoading(false);
        }
      }
    },
    [waitForProcessingComplete, applyInstanceCountsToTree, user, fetchProjectFiles, resolveUserEmail],
  );

  useEffect(() => {
    if (metadata?.ontologyIRI) {
      setOntologyIriDraft(metadata.ontologyIRI);
    }
    if (metadata?.versionIRI !== undefined) {
      setVersionIriDraft(metadata.versionIRI || "");
    }
  }, [metadata?.ontologyIRI, metadata?.versionIRI]);

  const refreshOntologyAnnotations = async () => {
    if (!projectId) return;
    try {
      console.log("[Dashboard] 🔄 Refreshing ontology annotations for project:", projectId);
      const response = await apiClient.get<any>(withDraftScope(`/api/ontology/metadata/${encodeProjectId(projectId)}/annotations`));
      const payload = response?.data || response;
      const data = payload?.data || payload || [];
      console.log("[Dashboard] 📥 Raw annotations data received:", data);
      const validAnnotations = normalizeOntologyAnnotations(data);
      console.log("[Dashboard] ✅ Valid annotations after filtering:", validAnnotations);

      setOntologyAnnotations(validAnnotations);
    } catch (error) {
      console.error("[Dashboard] Failed to refresh ontology annotations:", error);
    }
  };

  const refreshOntologyImports = async (attempt = 0) => {
    if (!projectId) return;
    try {
      const response = await apiClient.get<any>(withDraftScope(`/api/ontology/metadata/${encodeProjectId(projectId)}/imports`));
      if (response?.warming || response?.data?.warming) {
        if (attempt < 20) window.setTimeout(() => void refreshOntologyImports(attempt + 1), 1500);
        return;
      }
      const payload = response?.data || response;
      const data = payload?.data || payload || [];
      const validImports = Array.isArray(data) ? data : [];
      console.log("[Dashboard] 📥 Loaded imports from backend:", validImports);
      console.log(
        "[Dashboard] Local imports:",
        validImports.filter((imp: string) => !imp.startsWith("http://") && !imp.startsWith("https://")),
      );

      setOntologyImports(validImports);
    } catch (error) {
      console.error("[Dashboard] Failed to refresh ontology imports:", error);
    }
  };

  const refreshPrefixes = async () => {
    if (!projectId) return;
    try {
      const response = await apiClient.get<any>(withDraftScope(`/api/ontology/metadata/${encodeProjectId(projectId)}/prefixes`));
      const payload = response?.data || response;
      const data = payload?.data || payload || {};
      setPrefixMappings(normalizePrefixMappings(data));
    } catch (error) {
      console.error("[Dashboard] Failed to refresh prefixes:", error);
    }
  };

  useCommittedChangeRefresh(projectId, () => {
    void refreshOntologyAnnotations();
    void refreshOntologyImports();
    void refreshPrefixes();
    void apiClient.get(withDraftScope(`/api/ontology/metadata/${encodeProjectId(projectId || "")}`))
      .then((res: any) => setMetadata((prev: any) => ({ ...(prev || {}), ...(res?.data || res) })))
      .catch(() => undefined);
  });

  const [deprecatedIds, setDeprecatedIds] = useState<Set<string>>(() => new Set());
  const loadDeprecatedIds = useCallback(async () => {
    if (!projectId) {
      setDeprecatedIds(new Set());
      return;
    }
    try {
      const res: any = await apiClient.get(withDraftScope(`/api/ontology/deprecated/${encodeProjectId(projectId)}`));
      const list = res?.data?.data || res?.data || [];
      setDeprecatedIds(new Set(Array.isArray(list) ? list : []));
    } catch (error) {
      console.warn("[Dashboard] Could not load deprecated terms:", error);
    }
  }, [projectId, syncMode]);
  useEffect(() => {
    setDeprecatedIds(new Set());
    void loadDeprecatedIds();
  }, [loadDeprecatedIds]);
  useCommittedChangeRefresh(projectId, () => void loadDeprecatedIds(), ["APPLY", "UNDO", "REDO"]);
  useEffect(() => {
    if (!deprecateItem || !projectId) return;
    let cancelled = false;
    setDeprecateReplacedBy(undefined);
    apiClient.get<any>(deprecationSettingsUrl(projectId))
      .then((response) => {
        const data = response?.data || response;
        if (!cancelled) setDeprecateReplacedBy(data?.replacedByProperty || DEFAULT_REPLACED_BY);
      })
      .catch(() => {
        if (!cancelled) setDeprecateReplacedBy(null);
      });
    return () => {
      cancelled = true;
    };
  }, [deprecateItem, projectId]);
  useEffect(() => {
    const reloadAfterRollback = () => {
      window.setTimeout(() => void loadDeprecatedIds(), ROLLBACK_REFRESH_DELAY_MS);
    };
    window.addEventListener("ontologyRollback", reloadAfterRollback);
    return () => window.removeEventListener("ontologyRollback", reloadAfterRollback);
  }, [loadDeprecatedIds]);

  const handleSaveOntologyId = async () => {
    if (!projectId || !ontologyIriDraft.trim()) return;
    try {
      await apiClient.put(withDraftScope(`/api/ontology/metadata/${projectId}/iri`), {
        ontologyIri: ontologyIriDraft.trim(),
        versionIri: versionIriDraft.trim(),
        ...draftBodyFields(),
      });
      setIsEditingOntologyId(false);
      await apiClient
        .get(withDraftScope(`/api/ontology/metadata/${projectId}`))
        .then((res) => {
          const data = res?.data || res;
          setMetadata({ ...(metadata || {}), ...data });
        })
        .catch(() => { });
    } catch (error) {
      console.error("[Dashboard] Failed to update ontology ID:", error);
      notificationService.error("Update Failed", "Could not update ontology IRI/version.");
    }
  };

  const handleAddOntologyAnnotation = async (
    propertyIri: string,
    value: string,
    datatype?: string,
    language?: string,
  ) => {
    if (!projectId) return;
    try {
      const payload: any = {
        propertyIri,
        value,
      };

      if (language && language.trim()) {
        payload.language = language.trim();
      }
      else if (datatype && datatype.trim()) {
        if (/^[a-z]{2}(-[A-Z]{2})?$/.test(datatype)) {
          payload.language = datatype;
        } else {
          payload.datatype = datatype;
        }
      }

      console.log("[Dashboard] Adding annotation with payload:", payload);
      await apiClient.post(withDraftScope(`/api/ontology/metadata/${projectId}/annotations`), { ...payload, ...draftBodyFields() });

      const newAnnotation: any = {
        propertyIri,
        value,
        datatype: payload.datatype || datatype,
        language: payload.language || language,
      };
      setOntologyAnnotations((prev) => [...prev, newAnnotation]);
      console.log("[Dashboard] ✅ Annotation added, optimistically updated UI");

      setTimeout(() => {
        refreshOntologyAnnotations();
      }, 300);
      notificationService.success("Annotation Added", "Ontology annotation added successfully.");
    } catch (error) {
      console.error("[Dashboard] Failed to add ontology annotation:", error);
      notificationService.error("Annotation Failed", "Could not add ontology annotation.");
    }
  };

  const handleUpdateOntologyAnnotation = async (
    propertyIri: string,
    oldValue: string,
    newValue: string,
    oldDatatype?: string,
    newDatatype?: string,
    newLanguage?: string,
  ) => {
    if (!projectId) return;
    try {
      const payload: any = {
        propertyIri,
        oldValue,
        newValue,
      };

      if (newLanguage && newLanguage.trim()) {
        payload.language = newLanguage.trim();
      }
      else if (newDatatype) {
        if (/^[a-z]{2}(-[A-Z]{2})?$/.test(newDatatype)) {
          payload.language = newDatatype;
        } else {
          payload.datatype = newDatatype;
        }
      }

      console.log("[Dashboard] Updating annotation with payload:", payload);
      await apiClient.put(withDraftScope(`/api/ontology/metadata/${projectId}/annotations`), { ...payload, ...draftBodyFields() });

      setOntologyAnnotations((prev) =>
        prev.map((ann) =>
          ann.propertyIri === propertyIri && ann.value === oldValue && ann.datatype === oldDatatype
            ? {
              ...ann,
              value: newValue,
              datatype: payload.datatype || newDatatype,
              language: payload.language || newLanguage,
            }
            : ann,
        ),
      );
      console.log("[Dashboard] ✅ Annotation updated, optimistically updated UI");

      await refreshOntologyAnnotations();
      notificationService.success("Annotation Updated", "Ontology annotation updated successfully.");
    } catch (error) {
      console.error("[Dashboard] Failed to update ontology annotation:", error);
      notificationService.error("Annotation Failed", "Could not update ontology annotation.");
    }
  };

  const handleDeleteOntologyAnnotation = async (propertyIri: string, value: string, datatype?: string) => {
    if (!projectId) return;
    try {
      let queryString = `propertyIri=${encodeURIComponent(propertyIri)}&value=${encodeURIComponent(value)}`;

      if (datatype) {
        if (/^[a-z]{2}(-[A-Z]{2})?$/.test(datatype)) {
          queryString += `&language=${encodeURIComponent(datatype)}`;
        } else {
          queryString += `&datatype=${encodeURIComponent(datatype)}`;
        }
      }

      await apiClient.delete(withDraftAndUser(`/api/ontology/metadata/${projectId}/annotations?${queryString}`));

      setOntologyAnnotations((prev) =>
        prev.filter((ann) => !(ann.propertyIri === propertyIri && ann.value === value && ann.datatype === datatype)),
      );

      setTimeout(() => {
        refreshOntologyAnnotations();
      }, 100);

      notificationService.success("Annotation Deleted", "Ontology annotation deleted successfully.");
    } catch (error: any) {
      console.error("[Dashboard] Failed to delete ontology annotation:", error);
      console.error("[Dashboard] Error details:", {
        message: error?.message,
        status: error?.status || error?.response?.status,
        data: error?.data || error?.response?.data,
        code: error?.code,
      });
      const errorMsg =
        error?.data?.message ||
        error?.response?.data?.message ||
        error?.message ||
        "Could not delete ontology annotation.";
      notificationService.error("Annotation Failed", errorMsg);
    }
  };

  const handleAddImport = async () => {
    if (!projectId || !importDraft.trim()) return;
    try {
      await apiClient.post(withDraftScope(`/api/ontology/metadata/${projectId}/imports`), {
        importIri: importDraft.trim(),
        ...draftBodyFields(),
      });
      setImportDraft("");
      setEditingImportIndex(null);
      await refreshOntologyImports();
    } catch (error) {
      console.error("[Dashboard] Failed to add import:", error);
      notificationService.error("Import Failed", "Could not add import.");
    }
  };

  const handleAddImportDialog = () => {
    setImportDialogData({ iri: "", isEdit: false, originalIri: "" });
    setIsImportDialogOpen(true);
  };

  const handleEditImportDialog = (iri: string) => {
    setImportDialogData({ iri, isEdit: true, originalIri: iri });
    setIsImportDialogOpen(true);
  };

  const handleSaveImport = async (iri: string, isEdit: boolean, originalIri: string) => {
    if (isSavingImport || !iri.trim()) return;
    if (!projectId) {
      notificationService.error("Import Failed", "Open an ontology before adding an import.");
      return;
    }
    setIsSavingImport(true);
    let importResolution: { status?: string; tripleCount?: number; reason?: string } | null = null;
    try {
      const { isLocalFile, hasActualPath, backendIri: importIriForBackend } = classifyImportInput(iri);

      if (isEdit && originalIri !== importIriForBackend) {
        await apiClient.delete(
          withDraftAndUser(`/api/ontology/metadata/${projectId}/imports?importIri=${encodeURIComponent(originalIri)}`),
        );
      }

      if (!isEdit || originalIri !== importIriForBackend) {
        console.log("[Dashboard] Posting import IRI to backend:", importIriForBackend);

        const addImportRes = await apiClient.post(withDraftScope(`/api/ontology/metadata/${projectId}/imports`), {
          importIri: importIriForBackend,
          ...draftBodyFields(),
        });
        if (addImportRes?.success === false) throw new Error(addImportRes.error || "Could not save import.");
        setOntologyImports(prev => [...new Set([...prev.filter(value => !isEdit || value !== originalIri), importIriForBackend])]);
        importResolution = addImportRes?.resolution ?? null;
        const badge = badgeFromAddResult(importResolution);
        if (badge) setSessionImportBadges((prev) => ({ ...prev, [importIriForBackend]: badge }));
      }

      if (isLocalFile && hasActualPath && window.vscode) {
        console.log("[Dashboard] Local file with actual path detected, requesting upload:", iri);
        const cleanPath = iri.startsWith("file://") ? iri.replace("file:///", "").replace("file://", "") : iri;
        window.vscode.postMessage({
          type: "importLocalFile",
          filePath: cleanPath,
          currentProjectId: projectId,
        });
      } else if (isLocalFile && !hasActualPath) {
        console.log("[Dashboard] Local file is a relative reference (filename only), skipping upload:", iri);
      }

      setIsImportDialogOpen(false);

      setTimeout(() => {
        refreshOntologyImports();
      }, 100);

      const verb = isEdit ? "updated" : "added";
      if (importResolution?.status === "loaded") {
        notificationService.success(
          isEdit ? "Import Updated" : "Import Added",
          `Import ${verb} and merged (${importResolution.tripleCount ?? 0} triples).`,
        );
      } else if (importResolution?.status === "tooLarge" || importResolution?.status === "declaredOnly") {
        notificationService.warning(
          isEdit ? "Import Updated" : "Import Added",
          importResolution.reason || `Import ${verb}, but its content could not be fetched automatically.`,
        );
      } else if (importResolution?.status === "failed") {
        notificationService.warning(
          isEdit ? "Import Updated" : "Import Added",
          `Import ${verb}, but fetching its content failed: ${importResolution.reason || "unknown error"}.`,
        );
      } else {
        notificationService.success(
          isEdit ? "Import Updated" : "Import Added",
          isEdit ? "Import updated successfully." : "Import added successfully.",
        );
      }

      if (isLocalFile) {
        notificationService.info("File Upload", "Local file reference added to imports.");
      }
    } catch (error: any) {
      console.error("[Dashboard] ❌ Failed to save import:", error);
      console.error("[Dashboard] ❌ Error details:", {
        message: error?.message,
        response: error?.response?.data,
        status: error?.response?.status,
        statusText: error?.response?.statusText,
      });
      const errorMsg = error?.response?.data?.message || error?.message || "Could not save import.";
      notificationService.error("Import Failed", errorMsg);
      void refreshOntologyImports();
    } finally {
      setIsSavingImport(false);
    }
  };

  const handleEditImport = (index: number) => {
    setEditingImportIndex(index);
    setImportDraft(ontologyImports[index]);
  };

  const handleUpdateImport = async (oldIri: string) => {
    if (!projectId || !importDraft.trim()) return;
    try {
      await apiClient.delete(withDraftAndUser(`/api/ontology/metadata/${projectId}/imports?importIri=${encodeURIComponent(oldIri)}`));
      await apiClient.post(withDraftScope(`/api/ontology/metadata/${projectId}/imports`), {
        importIri: importDraft.trim(),
        ...draftBodyFields(),
      });
      setImportDraft("");
      setEditingImportIndex(null);
      await refreshOntologyImports();
    } catch (error) {
      console.error("[Dashboard] Failed to update import:", error);
      notificationService.error("Import Failed", "Could not update import.");
    }
  };

  const handleRemoveImport = async (iri: string) => {
    if (!projectId) return;
    try {
      await apiClient.delete(withDraftAndUser(`/api/ontology/metadata/${projectId}/imports?importIri=${encodeURIComponent(iri)}`));

      setOntologyImports((prev) => prev.filter((i) => i !== iri));

      setTimeout(() => {
        refreshOntologyImports();
      }, 100);

      notificationService.success("Import Removed", "Import removed successfully.");
    } catch (error) {
      console.error("[Dashboard] Failed to remove import:", error);
      notificationService.error("Import Failed", "Could not remove import.");
    }
  };

  const handleEditPrefix = (index: number) => {
    setEditingPrefixIndex(index);
  };

  const handleAddPrefixDialog = () => {
    setPrefixDialogData({ prefix: "", namespace: "", isEdit: false, originalPrefix: "" });
    setIsPrefixDialogOpen(true);
  };

  const handleEditPrefixDialog = (prefix: string, namespace: string) => {
    setPrefixDialogData({ prefix, namespace, isEdit: true, originalPrefix: prefix });
    setIsPrefixDialogOpen(true);
  };

  const handleSavePrefix = async (prefix: string, namespace: string, isEdit: boolean, originalPrefix: string) => {
    if (!projectId) return;
    try {
      const cleanedPrefix = prefix.endsWith(":") ? prefix.slice(0, -1) : prefix;
      const cleanedOriginal = originalPrefix.endsWith(":") ? originalPrefix.slice(0, -1) : originalPrefix;

      const payload: any = {
        prefix: cleanedPrefix,
        iri: namespace,
      };

      if (isEdit) {
        payload.oldPrefix = cleanedOriginal;
      }

      console.log("[Dashboard] Saving prefix:", payload);
      const actor = resolveMutationActor(user?.userId, user?.username);
      await apiClient.post(withDraftScope(`/api/ontology/metadata/${projectId}/prefixes`), {
        ...payload,
        ...draftBodyFields(),
        actorUserId: actor.userId,
        actorUsername: actor.username,
      });

      await refreshPrefixes();
      void silentRefreshMetadata();
      void fetchCodeViewContent(codeViewFormat, false, true);

      notificationService.success(
        isEdit ? "Prefix Updated" : "Prefix Added",
        isEdit ? "Prefix updated successfully." : "Prefix added successfully.",
      );
      setIsPrefixDialogOpen(false);
    } catch (error) {
      console.error("[Dashboard] Failed to save prefix:", error);
      notificationService.error("Prefix Failed", "Could not save prefix.");
    }
  };

  const handleDeletePrefix = async (prefix: string) => {
    if (!projectId) return;
    try {
      const cleanedPrefix = prefix.endsWith(":") ? prefix.slice(0, -1) : prefix;

      console.log("[Dashboard] Deleting prefix:", cleanedPrefix);
      const actor = resolveMutationActor(user?.userId, user?.username);
      await apiClient.delete(
        withDraftAndUser(
          `/api/ontology/metadata/${projectId}/prefixes?prefix=${encodeURIComponent(cleanedPrefix)}` +
            `&actorUserId=${encodeURIComponent(actor.userId)}&actorUsername=${encodeURIComponent(actor.username)}`,
        ),
      );

      await refreshPrefixes();
      void silentRefreshMetadata();
      void fetchCodeViewContent(codeViewFormat, false, true);

      notificationService.success("Prefix Deleted", "Prefix deleted successfully.");
    } catch (error) {
      console.error("[Dashboard] Failed to delete prefix:", error);
      notificationService.error("Prefix Failed", "Could not delete prefix.");
    }
  };

  const handleAddAxiom = async (definition?: string, superClassIri?: string) => {
    if (!projectId) return;

    const axiomDefinition = definition || axiomDraft.definition;
    const axiomSuperClass = superClassIri !== undefined ? superClassIri : axiomDraft.superClassIri;

    if (!axiomDefinition) return;

    const trimmed = axiomDefinition.trim();
    if (trimmed.length === 0) {
      notificationService.error("Invalid Axiom", "Axiom definition cannot be empty.");
      return;
    }
    let parenDepth = 0;
    for (const ch of trimmed) {
      if (ch === "(") parenDepth++;
      else if (ch === ")") parenDepth--;
      if (parenDepth < 0) break;
    }
    if (parenDepth !== 0) {
      notificationService.error("Invalid Axiom", "Axiom definition has unbalanced parentheses.");
      return;
    }
    if (axiomSuperClass && axiomSuperClass.trim().length === 0) {
      notificationService.error("Invalid Axiom", "Super class IRI cannot be blank.");
      return;
    }

    try {
      console.log("[Dashboard] Adding general class axiom:", {
        projectId,
        subClass: axiomDefinition,
        superClass: axiomSuperClass,
      });
      await apiClient.post(withDraftScope(`/api/ontology/metadata/${projectId}/gci`), {
        subClass: axiomDefinition,
        superClass: axiomSuperClass || "",
        draft: ontologyMutationService.resolveUseDraft(),
        userId: resolveMutationActor(user?.userId, user?.username).userId,
      });

      const newAxiom = {
        value: `${axiomDefinition} SubClassOf ${axiomSuperClass}`,
        subClass: axiomDefinition,
        superClass: axiomSuperClass || "",
        definition: axiomDefinition,
        superClassIri: axiomSuperClass || "",
        subExpression: axiomDefinition,
      };
      setGeneralClassAxioms([...generalClassAxioms, newAxiom]);

      setAxiomDraft({ definition: "", superClassIri: "" });
      setAxiomDialogOpen(false);
      setEditingAxiomIndex(null);

      setTimeout(() => refreshGeneralClassAxioms(), 100);

      notificationService.success("Axiom Added", "General class axiom added successfully.");
    } catch (error: any) {
      console.error("[Dashboard] Failed to add axiom:", error);
      console.error("[Dashboard] Error details:", {
        message: error?.message,
        status: error?.status || error?.response?.status,
        data: error?.data || error?.response?.data,
        code: error?.code,
      });
      const errorMsg =
        error?.data?.message ||
        error?.response?.data?.message ||
        error?.message ||
        "Could not add general class axiom.";
      notificationService.error("Axiom Failed", errorMsg);
    }
  };

  const handleEditAxiom = (index: number) => {
    const axiom = generalClassAxioms[index];
    setEditingAxiomIndex(index);
    setAxiomDraft({
      definition: axiom.subExpression || axiom.definition || "",
      superClassIri: axiom.superClassIri || "",
    });
    setAxiomDialogOpen(true);
  };

  const handleUpdateAxiom = async (newSubClass?: string, newSuperClass?: string) => {
    if (!projectId || editingAxiomIndex === null) return;
    try {
      const oldAxiom = generalClassAxioms[editingAxiomIndex] as {
        id?: string;
        value?: string;
        subClass?: string;
        superClass?: string;
        subExpression?: string;
        definition?: string;
      };
      const subClass = newSubClass !== undefined ? newSubClass : axiomDraft.definition;
      const superClass = newSuperClass !== undefined ? newSuperClass : axiomDraft.superClassIri;
      const oldValue =
        oldAxiom.id ||
        oldAxiom.value ||
        (oldAxiom.subClass && oldAxiom.superClass
          ? `${oldAxiom.subClass} SubClassOf ${oldAxiom.superClass}`
          : "") ||
        oldAxiom.subExpression ||
        oldAxiom.definition ||
        "";
      console.log("[Dashboard] Updating general class axiom:", {
        projectId,
        oldAxiom,
        oldValue,
        newAxiom: { subClass, superClass },
      });

      await apiClient.put(withDraftScope(`/api/ontology/metadata/${projectId}/gci/${editingAxiomIndex}`), {
        oldValue,
        subClass,
        superClass: superClass || "",
        draft: ontologyMutationService.resolveUseDraft(),
        userId: resolveMutationActor(user?.userId, user?.username).userId,
      });

      const updatedAxioms = [...generalClassAxioms];
      updatedAxioms[editingAxiomIndex] = {
        definition: subClass,
        superClassIri: superClass || "",
        subExpression: subClass,
      };
      setGeneralClassAxioms(updatedAxioms);

      setAxiomDraft({ definition: "", superClassIri: "" });
      setEditingAxiomIndex(null);
      setAxiomDialogOpen(false);

      setTimeout(() => refreshGeneralClassAxioms(), 100);

      notificationService.success("Axiom Updated", "General class axiom updated successfully.");
    } catch (error) {
      console.error("[Dashboard] Failed to update axiom:", error);
      notificationService.error("Axiom Failed", "Could not update general class axiom.");
    }
  };

  const handleDeleteAxiom = async (index: number) => {
    if (!projectId) return;
    try {
      const axiom = generalClassAxioms[index] as {
        id?: string;
        value?: string;
        subClass?: string;
        superClass?: string;
        subExpression?: string;
        definition?: string;
      };
      const value =
        axiom.id ||
        axiom.value ||
        (axiom.subClass && axiom.superClass
          ? `${axiom.subClass} SubClassOf ${axiom.superClass}`
          : "") ||
        axiom.subExpression ||
        axiom.definition ||
        "";
      console.log("[Dashboard] Deleting general class axiom:", { projectId, axiom, value });

      if (!value) {
        notificationService.error("Axiom Failed", "Cannot delete axiom without a value.");
        return;
      }

      const gciDeleteActorId = resolveMutationActor(user?.userId, user?.username).userId;
      await apiClient.delete(
        `/api/ontology/metadata/${projectId}/gci?value=${encodeURIComponent(value)}` +
        `&draft=${ontologyMutationService.resolveUseDraft()}&userId=${encodeURIComponent(gciDeleteActorId)}`,
      );

      const updatedAxioms = generalClassAxioms.filter((_, idx) => idx !== index);
      setGeneralClassAxioms(updatedAxioms);

      setTimeout(() => refreshGeneralClassAxioms(), 100);

      notificationService.success("Axiom Deleted", "General class axiom deleted successfully.");
    } catch (error) {
      console.error("[Dashboard] Failed to delete axiom:", error);
      notificationService.error("Axiom Failed", "Could not delete general class axiom.");
    }
  };

  const refreshGeneralClassAxioms = async () => {
    if (!projectId) return;
    try {
      const response = await apiClient.get<any>(withDraftScope(`/api/ontology/metadata/${projectId}/gci`));
      const payload = response?.data || response;
      const data = payload?.data || payload || [];
      const mappedData = Array.isArray(data)
        ? data.map((axiom: any) => ({
          id: axiom.id || axiom.subClass || "",
          value: axiom.value,
          subClass: axiom.subClass || "",
          superClass: axiom.superClass || "",
          definition: axiom.subClass || axiom.definition || "",
          superClassIri: axiom.superClass || axiom.superClassIri || "",
          subExpression: axiom.subClass || axiom.subExpression || "",
          type: axiom.type,
        }))
        : [];
      setGeneralClassAxioms(mappedData);
    } catch (error) {
      console.error("[Dashboard] Failed to refresh general class axioms:", error);
    }
  };

  const handleSavePrefixes = async () => {
    if (!projectId) return;
    try {
      setIsPrefixEditing(false);
      await refreshPrefixes();
      notificationService.info("Prefixes", "Edit mode disabled. Use individual add/edit/delete operations.");
    } catch (error) {
      console.error("[Dashboard] Failed to save prefixes:", error);
      notificationService.error("Prefixes Failed", "Could not save prefixes.");
    }
  };

  useEffect(() => {
    if (!projectId || !user) return;

    const broadcastCursor = (e: MouseEvent | PointerEvent) => {
      const newCursor = { x: e.clientX, y: e.clientY };
      setMyLocalCursor(newCursor);

      if (window.vscode) {
        window.vscode.postMessage({
          type: "broadcastCursor",
          projectId,
          userId: user.userId,
          userName: user.username || user.email || "Anonymous",
          position: newCursor,
          timestamp: Date.now(),
        });
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      broadcastCursor(e);
    };

    const handleClick = (e: MouseEvent) => {
      broadcastCursor(e);
    };

    const throttledMouseMove = throttle(handleMouseMove, 50);

    document.addEventListener("mousemove", throttledMouseMove);
    document.addEventListener("click", handleClick);

    return () => {
      document.removeEventListener("mousemove", throttledMouseMove);
      document.removeEventListener("click", handleClick);
    };
  }, [projectId, user]);

  useEffect(() => {
    if (!projectId) return;

    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedMessage(event)) return;
      const message = event.data;

      if (message.type === "cursorUpdate" && message.userId !== user?.userId) {
        const color = getUserColor(message.userId);

        setCollaboratorCursors((prev) => {
          const updated = new Map(prev);
          updated.set(message.userId, {
            x: message.position.x,
            y: message.position.y,
            userName: message.userName,
            color,
            timestamp: message.timestamp,
          });
          return updated;
        });
      }
    };

    window.addEventListener("message", handleMessage);

    const cleanupInterval = setInterval(() => {
      const now = Date.now();
      setCollaboratorCursors((prev) => {
        const updated = new Map(prev);
        let hasChanges = false;

        for (const [userId, cursor] of updated.entries()) {
          if (
            now - (cursor as { x: number; y: number; userName: string; color: string; timestamp: number }).timestamp >
            3000
          ) {
            updated.delete(userId);
            hasChanges = true;
          }
        }

        return hasChanges ? updated : prev;
      });
    }, 3000);

    return () => {
      window.removeEventListener("message", handleMessage);
      clearInterval(cleanupInterval);
    };
  }, [projectId, user]);

  const getUserColor = (userId: string): string => {
    const colors = [
      "#FF6B6B",
      "#4ECDC4",
      "#45B7D1",
      "#FFA07A",
      "#98D8C8",
      "#F7DC6F",
      "#BB8FCE",
      "#85C1E2",
      "#F8B739",
      "#52C5B6",
    ];
    const hash = userId.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return colors[hash % colors.length];
  };

  const throttle = (func: Function, delay: number) => {
    let lastCall = 0;
    return (...args: any[]) => {
      const now = Date.now();
      if (now - lastCall >= delay) {
        lastCall = now;
        func(...args);
      }
    };
  };

  const refreshSelectedClassIndividualDetails = useCallback(async (afterMutation?: boolean) => {
    if (!projectId || !selectedClassIndividual?.id) {
      setSelectedClassIndividualDetails(null);
      return;
    }
    setSelectedClassIndividualLoading(true);
    try {
      if (afterMutation) {
        if (isDesktop()) {
          await waitForDesktopOwlApiReady(projectId);
        } else {
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
      const detailsUrl = `/api/ontology/individual-details/${projectId}?individualIri=${encodeURIComponent(selectedClassIndividual.id)}`;
      let response = await apiClient.get<any>(detailsUrl);
      if (afterMutation && isOwlApiWarmingResponse(response)) {
        await waitForDesktopOwlApiReady(projectId);
        response = await apiClient.get<any>(detailsUrl);
      }
      const details = response?.data || response;
      if (details) {
        setSelectedClassIndividualDetails({
          ...selectedClassIndividual,
          types: details.types || selectedClassIndividual.types,
          annotations: details.annotations || selectedClassIndividual.annotations,
          propertyAssertions: details.propertyAssertions || [],
          sameIndividualAs: details.sameIndividualAs || selectedClassIndividual.sameIndividualAs,
          differentIndividualFrom: details.differentIndividualFrom || selectedClassIndividual.differentIndividualFrom,
        });
      }
    } catch (error) {
      console.error("[Dashboard] Failed to load individual details:", error);
      setSelectedClassIndividualDetails(null);
    } finally {
      setSelectedClassIndividualLoading(false);
    }
  }, [projectId, selectedClassIndividual]);

  useEffect(() => {
    refreshSelectedClassIndividualDetails();
  }, [refreshSelectedClassIndividualDetails]);

  const openClassIndividualSameDiffDialog = useCallback(
    async (mode: "same" | "different") => {
      setClassIndividualSameDiffDialog({ mode });
      try {
        if (!projectId) return;
        const response = await apiClient.get<any>(withDraftScope(`/api/ontology/individuals/${projectId}?limit=10000`));
        const loadedIndividuals = Array.isArray(response?.data)
          ? response.data
          : response?.data?.individuals || response?.individuals || [];
        setClassIndividualCandidateIndividuals(loadedIndividuals);
      } catch (error) {
        console.error("[Dashboard] Failed to load individuals for same/different dialog:", error);
        setClassIndividualCandidateIndividuals([]);
      }
    },
    [projectId],
  );

  const deleteClassIndividualSameDifferent = useCallback(
    async (mode: "same" | "different", targetIri: string) => {
      if (!projectId || !selectedClassIndividualDetails) return;
      try {
        if (mode === "same") {
          await ontologyMutationService.deleteSameIndividual(projectId, selectedClassIndividualDetails.id, targetIri);
        } else {
          await ontologyMutationService.deleteDifferentIndividual(projectId, selectedClassIndividualDetails.id, targetIri);
        }
        await refreshSelectedClassIndividualDetails(true);
      } catch (error) {
        console.error("[Dashboard] Failed to remove same/different individual assertion:", error);
        notificationService.error("Remove Failed", "Could not remove same/different individual assertion.");
      }
    },
    [projectId, selectedClassIndividualDetails, refreshSelectedClassIndividualDetails],
  );

  useEffect(() => {
    if (!projectId || !selectedClassIndividual?.id) {
      setClassIndividualUsages([]);
      return;
    }

    let alive = true;
    setClassIndividualUsageLoading(true);

    (async () => {
      try {
        const response = await apiClient.get<any>(
          withDraftScope(`/api/ontology/individuals/usage/${projectId}?individualIri=${encodeURIComponent(selectedClassIndividual.id)}`),
        );
        const usageData = response?.data?.data || response?.data || response || [];
        if (alive) setClassIndividualUsages(Array.isArray(usageData) ? usageData : []);
      } catch (error) {
        console.error("[Dashboard] Failed to load individual usage:", error);
        if (alive) setClassIndividualUsages([]);
      } finally {
        if (alive) setClassIndividualUsageLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [projectId, selectedClassIndividual?.id]);

  const decodeTokenEmail = (token?: string | null) => {
    if (!token) return null;
    try {
      const parts = token.split(".");
      if (parts.length !== 3) return null;
      const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
      return payload.email || null;
    } catch (error) {
      console.warn("[Dashboard] Failed to decode token for email:", error);
      return null;
    }
  };

  const fetchProjects = useCallback(async (): Promise<{ myFiles: any[]; sharedFiles: any[] } | null> => {
    try {
      const isWorkspaceMode = !!user?.workspaceId;
      const primaryEndpoint = isWorkspaceMode ? "/api/projects" : "/api/ontology/projects";
      const fallbackEndpoint = isWorkspaceMode ? "/api/ontology/projects" : "/api/projects";
      const projectsUrl = primaryEndpoint;
      console.log("[Dashboard] 📂 fetchProjects called");
      console.log("[Dashboard] 📂 Fetching from:", projectsUrl);

      let response;
      try {
        response = await apiClient.get<any>(projectsUrl);
        console.log("[Dashboard] 📥 Primary endpoint response:", response);
      } catch (error: any) {
        console.error("[Dashboard] ❌ Primary endpoint error:", error);
        const status = error?.status || error?.response?.status;
        const allowFallback = primaryEndpoint === "/api/projects";
        if (status === 404 && fallbackEndpoint !== primaryEndpoint && allowFallback) {
          const fallbackUrl = fallbackEndpoint;
          console.warn("[Dashboard] ⚠️ Projects endpoint missing, falling back to:", fallbackUrl);
          response = await apiClient.get<any>(fallbackUrl);
          console.log("[Dashboard] 📥 Fallback endpoint response:", response);
        } else {
          throw error;
        }
      }

      console.log("[Dashboard] 📥 fetchProjects RAW response:", response);
      console.log("[Dashboard] 📥 fetchProjects response type:", typeof response);
      console.log("[Dashboard] 📥 fetchProjects response keys:", response ? Object.keys(response) : "null");

      const data = response?.data || response;

      console.log("[Dashboard] 📥 fetchProjects processed data:", {
        success: data?.success,
        hasMyFiles: data?.myFiles !== undefined,
        myFilesCount: data?.myFiles?.length || 0,
        hasSharedFiles: data?.sharedFiles !== undefined,
        sharedFilesCount: data?.sharedFiles?.length || 0,
        hasProjects: data?.projects !== undefined,
        projectsCount: data?.projects?.length || 0,
        myFilesData: data?.myFiles,
        sharedFilesData: data?.sharedFiles,
      });
      setHasFetchedProjects(true);

      if (data?.success) {
        if (data.myFiles !== undefined && data.sharedFiles !== undefined) {
          const mapFileToProject = (p: any) => {
            if (p.contentType && p.length && !p.name && !p.filename) {
              console.warn("[Dashboard] ⚠️ Skipping raw GridFS file entry:", p.id);
              return null;
            }
            return {
              ...p,
              id: p.id || p.projectId || p._id,
              filename: p.filename || p.name || p.id,
              name: p.name || p.filename || p.id,
              status: p.status,
              updatedAt: p.updatedAt,
              ownerEmail: p.ownerEmail,
              metadata: p.metadata,
            };
          };

          const myFilesWithNames = (data.myFiles || []).map(mapFileToProject).filter(Boolean);
          const sharedFilesWithNames = (data.sharedFiles || []).map(mapFileToProject).filter(Boolean);
          const allProjects = [...myFilesWithNames, ...sharedFilesWithNames];

          setAvailableProjects(allProjects);
          setMyFiles(myFilesWithNames);
          setSharedFiles(sharedFilesWithNames);
          setListOfFiles(allProjects);

          console.log(
            "[Dashboard] ✅ Files loaded - My Files:",
            myFilesWithNames.length,
            "Shared:",
            sharedFilesWithNames.length,
          );
          console.log("[Dashboard] 📋 Sample myFile:", myFilesWithNames[0]);
          console.log("[Dashboard] 📋 Sample sharedFile:", sharedFilesWithNames[0]);

          return { myFiles: myFilesWithNames, sharedFiles: sharedFilesWithNames };
        } else if (data.projects) {
          const mapFileToProject = (p: any) => {
            if (p.contentType && p.length && !p.name && !p.filename) {
              console.warn("[Dashboard] ⚠️ Skipping raw GridFS file entry:", p.id);
              return null;
            }
            return {
              ...p,
              id: p.id || p.projectId || p._id,
              filename: p.filename || p.name || p.id,
              name: p.name || p.filename || p.id,
              status: p.status,
              updatedAt: p.updatedAt,
              ownerEmail: p.ownerEmail,
              metadata: p.metadata,
            };
          };

          const projectsWithNames = (data.projects || []).map(mapFileToProject).filter(Boolean);
          setAvailableProjects(projectsWithNames);

          const myFilesList = projectsWithNames.filter((p: any) => !p.sharedBy);
          const sharedFilesList = projectsWithNames.filter((p: any) => p.sharedBy);

          setMyFiles(myFilesList);
          setSharedFiles(sharedFilesList);
          setListOfFiles(projectsWithNames);

          console.log(
            "[Dashboard] ✅ Files loaded (legacy format) - My Files:",
            myFilesList.length,
            "Shared:",
            sharedFilesList.length,
          );
          console.log("[Dashboard] 📋 Sample project:", projectsWithNames[0]);

          return { myFiles: myFilesList, sharedFiles: sharedFilesList };
        } else {
          console.log("[Dashboard] ⚠️ No myFiles/sharedFiles or projects in response - setting empty arrays");
          console.log("[Dashboard] ⚠️ Full response data:", data);
          setMyFiles([]);
          setSharedFiles([]);
          setListOfFiles([]);
          return { myFiles: [], sharedFiles: [] };
        }
      } else {
        console.log("[Dashboard] ⚠️ Response not successful:", data);
        setMyFiles([]);
        setSharedFiles([]);
        setListOfFiles([]);
        return null;
      }
    } catch (error: any) {
      console.error("[Dashboard] ❌ Failed to fetch projects:", error);
      console.error("[Dashboard] ❌ Error details:", error?.response?.data || error?.message || error);
      setMyFiles([]);
      setSharedFiles([]);
      setListOfFiles([]);
      setIsInitialLoading(false);
      return null;
    }
  }, [user?.email, user?.workspaceId, resolveUserEmail]);

  const handleProjectSelection = useCallback((selectedProjectId: string) => {
    const importState = projectImportStatuses[selectedProjectId];
    if (!isDesktop() && importState &&
      importState.type !== "IMPORT_COMPLETED" && importState.type !== "IMPORT_FAILED") {
      return;
    }

    setHasUserSelectedFile(true);
    setProjectId(selectedProjectId);
    if (!initialProjectId) {
      setActiveFileId(selectedProjectId);
    } else {
      setActiveFileId(null);
    }
    setActiveFileName(null);
    setShowProjectSelector(false);
    fetchData(selectedProjectId);
  }, [projectImportStatuses]);

  const handleDeleteFile = useCallback((projectIdToDelete: string, fileName: string) => {
    setDeleteFileDialog({ isOpen: true, projectId: projectIdToDelete, fileName });
  }, []);

  const confirmDeleteFile = useCallback(async () => {
    const targetProjectId = deleteFileDialog.projectId;
    const targetFileName = deleteFileDialog.fileName;
    setDeleteFileDialog({ isOpen: false, projectId: "", fileName: "" });

    if (!targetProjectId) {
      return;
    }

    try {
      const isWorkspaceMode = !!user?.workspaceId;
      const deleteEndpoint = isWorkspaceMode ? "/api/projects" : "/api/ontology/projects";
      await apiClient.delete(`${deleteEndpoint}/${encodeURIComponent(targetProjectId)}`);
      notificationService.success("File Deleted", `"${targetFileName}" deleted successfully.`);
      await fetchProjects();

      if (projectId === targetProjectId) {
        setProjectId(null);
        setActiveFileId(null);
        setActiveFileName(null);
        setSelectedItem(null);
        setHasUserSelectedFile(false);
      }
    } catch (error: any) {
      console.error("[Dashboard] Failed to delete file:", error);
      notificationService.error("Delete Failed", error?.message || "Could not delete the file.");
    }
  }, [
    deleteFileDialog.projectId,
    deleteFileDialog.fileName,
    fetchProjects,
    projectId,
    user?.workspaceId,
    resolveUserEmail,
  ]);

  const handleOpenProjectSelector = useCallback(() => {
    fetchProjects();
    setShowProjectSelector(true);
  }, [fetchProjects]);

  const handleLoadOpenAnother = useCallback(() => {
    setLoadFailure(null);
    setIsInitialLoading(false);
    setShowLoadingChoice(false);
    setIsExpectingFileReady(false);
    loadingPromiseRef.current = null;
    fetchProjects();
    if (isDesktop()) {
      setShowOpenDialog(true);
    } else {
      setShowProjectSelector(true);
    }
  }, [fetchProjects]);

  const handleLoadRetry = useCallback(async () => {
    const pid = loadFailure?.projectId || projectId;
    if (!pid) return;
    setLoadFailure(null);
    setIsInitialLoading(true);
    setIsExpectingFileReady(false);
    setLoadingStatusMessage("Retrying…");
    loadingPromiseRef.current = null;
    try {
      if (pid.includes("--")) {
        await apiClient.post(`/api/ontology/reload/${encodeProjectId(pid)}`, {});
        const poll = (window as any).electronAPI?.pollImportStatus;
        if (isDesktop() && poll) poll(pid);
      }
      loadingPromiseRef.current = fetchData(pid, true, initialProjectId, true);
      await loadingPromiseRef.current;
    } catch (e: any) {
      setLoadFailure({
        message: e?.message || "Retry failed. Try opening the file again.",
        projectId: pid,
      });
      setIsInitialLoading(false);
    }
  }, [loadFailure, projectId, fetchData, initialProjectId]);

  useEffect(() => {
    if (classHierarchy.length > 0 && classHierarchy[0].id === "http://www.w3.org/2002/07/owl#Thing") {
      const owlThingId = classHierarchy[0].id;
      const childCount = classHierarchy[0].children?.length || 0;
      console.log("[Dashboard] Class hierarchy loaded, owl:Thing has", childCount, "top-level children");

      if (!isHierarchyLoading) {
        setIsInitialLoading(false);
      }

      if (childCount > 0 && !expandedNodes.includes(owlThingId)) {
        console.log("[Dashboard] Auto-expanding owl:Thing (preserving existing expanded nodes)");
        console.log("[DEBUG] useEffect[classHierarchy] triggering setExpandedNodes");
        setExpandedNodes((prev) => (prev.includes(owlThingId) ? prev : [...prev, owlThingId]));
      }
    }
  }, [classHierarchy]);

  useEffect(() => {
    const open = isInitialLoading || showLoadingChoice || isExpectingFileReady;
    if (!open || !projectId || !projectId.includes("--")) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    const HARD_CAP_MS = isDesktop() ? 180_000 : 600_000;

    const closeSpinner = (reason: string) => {
      if (cancelled) return;
      console.warn("[Dashboard] Loading watchdog closing modal spinner:", reason);
      setIsInitialLoading(false);
      setShowLoadingChoice(false);
      setIsExpectingFileReady(false);
      setLoadingStatusMessage("");
      loadingPromiseRef.current = null;
    };

    const failAndRedirect = (msg: string) => {
      if (cancelled) return;
      closeSpinner(msg);
      if (isDesktop()) {
        setLoadFailure({ message: msg, projectId: projectId || undefined });
      } else {
        showToast(msg, "error");
        onGoToProjectDashboardRef.current?.();
      }
    };

    const tick = async () => {
      if (cancelled) return;
      if (Date.now() - startedAt > HARD_CAP_MS) {
        failAndRedirect(
          isDesktop()
            ? "Loading timed out. OWLAPI could not open this file in time. Try again or choose another file."
            : "Loading timed out. The ontology may be too large or the server is busy. Please try again.",
        );
        return;
      }
      try {
        if (isDesktop()) {
          const cs = await apiClient.get<any>(`/api/ontology/cache-status/${encodeProjectId(projectId)}`);
          if (cs?.owlapiReady ?? cs?.data?.owlapiReady) {
            setImportReadyToBrowse(true);
            setLoadingStatusMessage("OWLAPI ready — opening editor…");
            closeSpinner("desktop owlapi ready");
            return;
          }
        }
        const res = await apiClient.get<any>(`/api/ontology/status/${encodeProjectId(projectId)}`);
        const status = res?.data?.status || res?.status;
        if (status === "ERROR") {
          const errMsg = res?.data?.error || res?.error || "Failed to load ontology. Please check the file and try again.";
          failAndRedirect(errMsg);
          setImportReadyToBrowse(false);
          return;
        }
        if (status === "COMPLETED") {
          setImportReadyToBrowse(true);
          setLoadingStatusMessage("Ready to browse — class tree and annotations available");
          closeSpinner(`backend status=${status} — ready to browse`);
          return;
        }
      } catch (error: any) {
        const status = error?.status ?? error?.response?.status;
        if (status === 404) {
          failAndRedirect(
            "This file could not be found on the server. The upload may not have completed — please try again.",
          );
          return;
        }
      }
      if (!cancelled) timer = setTimeout(tick, 3000);
    };

    timer = setTimeout(tick, 3000);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [isInitialLoading, showLoadingChoice, isExpectingFileReady, projectId, showToast]);

  useEffect(() => {
    if (!projectId || !showImportClosure) return;
    const loadImportClosure = async () => {
      try {
        const res = await apiClient.get<any>(
          withDraftScope(`/api/ontology/metadata/${encodeProjectId(projectId)}/imports/closure`),
        );
        const payload = res?.data || res;
        if (payload?.closure && typeof payload.closure === "object") {
          setImportClosureMap(payload.closure);
        }
      } catch (error) {
        console.warn("[Dashboard] Failed to load import closure:", error);
      }
    };
    void loadImportClosure();
  }, [projectId, showImportClosure, ontologyImports]);

  useEffect(() => {
    if (!user) {
      console.log("[Dashboard] Skipping initial fetch - user not available");
      return;
    }

    console.log("[Dashboard] Initial mount - fetching projects list");
    console.log("[Dashboard] Component props:", {
      initialProjectId,
      projectId,
      onBackToProjects: !!onBackToProjects,
    });

    fetchProjects();

const hasUrlResolvedFile = Boolean(selectedFileId && selectedFileId !== "__editor__");
if (shouldRestoreLastOpenedFile && storedProjectId && !hasUserSelectedFileRef.current && !hasUrlResolvedFile) {
      console.log("[Dashboard] 🔄 Restoring last opened ontology:", storedProjectId);
      hasUserSelectedFileRef.current = true;
      setHasUserSelectedFile(true);
      setProjectId(storedProjectId);
      if (!initialProjectId) {
        setActiveFileId(storedProjectId);
      }
      
      fetchData(storedProjectId, false)
        .then(() => {
          console.log("[Dashboard] ✅ Last file restored:", storedProjectId);
        })
        .catch((err) => {
          console.warn("[Dashboard] ⚠️ Failed to restore last file:", storedProjectId, err);
          localStorage.removeItem("ontocode_lastProjectId");
          setProjectId(null);
          setHasUserSelectedFile(false);
          hasUserSelectedFileRef.current = false;
        });
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.email, user?.workspaceId, resolveUserEmail]);

  useEffect(() => {
    setActiveFileId(null);
    setActiveFileName(null);
    setProjectFiles([]);
  }, [initialProjectId]);

  useEffect(() => {
    if (!initialProjectId || (selectedFileId && selectedFileId !== "__editor__")) return;
    if (autoCreateRanForProjectRef.current === initialProjectId) return;
    autoCreateRanForProjectRef.current = initialProjectId;

    fetchProjectFiles(initialProjectId).then(async (files) => {
      const existingFile = pickFileToOpen(files, initialProjectId, localStorage.getItem("ontocode_lastProjectId"));
      if (existingFile) {
        autoCreateRanForProjectRef.current = null;
        handleLoadProjectFile(existingFile.id, existingFile.filename);
        return;
      }
      const { fileName, content } = starterOntology(initialProjectName, files.map((f) => f.filename));
      const file = new File([content], fileName, { type: "application/rdf+xml" });
      const formData = new FormData();
      formData.append("file", file, fileName);
      formData.append("fileName", fileName);
      formData.append("fileType", "application/rdf+xml");
      try {
        const uploadResult = await apiClient.post<{ fileId?: string; filename?: string }>(
          `/api/projects/${initialProjectId}/files`,
          formData,
          { headers: { "Content-Type": "multipart/form-data" } },
        );
        if (uploadResult?.fileId) {
          handleLoadProjectFile(uploadResult.fileId, uploadResult.filename || fileName);
        } else {
          setShowOpenDialog(true);
        }
      } catch (error) {
        console.error("[Dashboard] Failed to auto-create file:", error);
        setShowOpenDialog(true);
      } finally {
        if (autoCreateRanForProjectRef.current === initialProjectId) {
          autoCreateRanForProjectRef.current = null;
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProjectId]);

  const projectIdRef = useRef(projectId);
  useEffect(() => {
    projectIdRef.current = projectId;
  }, [projectId]);

  const fileLoadingRef = useRef(false);
  const lastLoadedFileRef = useRef<string | null>(null);
  const directEditorLoadRequestedRef = useRef(false);
  const autoCreateRanForProjectRef = useRef<string | null>(null);

  const shouldDeferHierarchyDuringFileOpen = useCallback(() => {
    if (fileLoadingRef.current) return true;
    if (initialProjectId && projectId === initialProjectId && (activeFileId || !selectedFileId || selectedFileId === "__editor__")) return true;
    return false;
  }, [initialProjectId, activeFileId, projectId, selectedFileId]);

  const fetchAbortControllerRef = useRef<AbortController | null>(null);
  const fetchDataGenerationRef = useRef(0);
  const desktopDeferredSectionsLoadedRef = useRef<Set<string>>(new Set());

  const autoLoadTriggeredForRef = useRef<string | null>(null);

  useEffect(() => {
    if (selectedFileId && selectedFileName && initialProjectId) {
      const autoLoadKey = `${selectedFileId}::${selectedFileName}`;
      if (autoLoadTriggeredForRef.current === autoLoadKey) {
        console.log("[Dashboard] Skipping duplicate auto-load trigger for:", selectedFileId, selectedFileName);
        return;
      }
      autoLoadTriggeredForRef.current = autoLoadKey;
      console.log("[Dashboard] Auto-loading selected file:", selectedFileId, selectedFileName);
      console.log("[Dashboard] Parent project for file menu:", initialProjectId);

      console.log("[Dashboard] 🧹 Cleaning up previous file state...");
      setIsInitialLoading(true);
      const demoTab = isDemoBuild() ? pickDemoTab(window.location.search, sessionStorage.getItem("ontocodeDemoTab")) : null;
      setMainTab(demoTab ?? "Entities");
      setEntitiesTab("Classes");

      setHasUserSelectedFile(true);

      handleLoadProjectFile(selectedFileId, selectedFileName);
    }

    return () => {
      console.log("[Dashboard] 🧹 Cleanup on unmount");
    };
  }, [selectedFileId, selectedFileName, initialProjectId]);

  useEffect(() => {
    if (collaboration?.setCurrentProject) {
      collaboration.setCurrentProject(projectId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const isMountedRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      reasonerRunIdRef.current += 1;
      autoSyncReasonerAbortRef.current?.abort();
      cancelReasonerSnapshots();
      invalidateReasonerSnapshots();
      reasonerJobAbortRef.current.abort();
      if (autoDraftPollRef.current) clearInterval(autoDraftPollRef.current);
      if (draftCopyPollRef.current) clearInterval(draftCopyPollRef.current);
      if (conflictCheckTimerRef.current) clearTimeout(conflictCheckTimerRef.current);
      autoSyncSettleRef.current?.cancel();
    };
  }, []);

  useEffect(() => watchReasonerSnapshotInvalidation(window), []);

  const getLocalName = (iri?: string) => {
    if (!iri) return "";
    if (iri.includes("#")) {
      return iri.split("#").pop() || iri;
    }
    const parts = iri.split("/");
    return parts[parts.length - 1] || iri;
  };

  const getImportResolutionStatus = (iri: string): ImportBadge => {
    if (sessionImportBadges[iri]) return sessionImportBadges[iri];
    const resolution = (metadata as any)?.importResolution || {};
    const loaded = Array.isArray(resolution.loaded) ? resolution.loaded : [];
    const declaredOnly = Array.isArray(resolution.declaredOnly) ? resolution.declaredOnly : [];
    const failed = resolution.failed && typeof resolution.failed === "object" ? resolution.failed : {};

    if (loaded.includes(iri)) {
      return { label: "Loaded", tone: "success", detail: "Imported ontology content was resolved and loaded into this project graph." };
    }
    if (Object.prototype.hasOwnProperty.call(failed, iri)) {
      return { label: "Failed", tone: "error", detail: String(failed[iri] || "Import could not be loaded.") };
    }
    if (declaredOnly.includes(iri)) {
      return { label: "Declared only", tone: "warning", detail: "The owl:imports declaration exists, but content was not resolved on the server." };
    }
    return { label: "Declared", tone: "neutral", detail: "Declared by owl:imports. Load status is unknown until import resolution runs." };
  };

  const resolvePropertyIriByLabel = (labelOrIri: string, properties: Property[]) => {
    if (!labelOrIri) return undefined;
    if (labelOrIri.startsWith("http://") || labelOrIri.startsWith("https://")) return labelOrIri;
    const normalized = labelOrIri.toLowerCase();
    const found = properties.find((prop) => (prop.label || getLocalName(prop.id)).toLowerCase() === normalized);
    return found?.id;
  };

  const resolveIndividualIriByLabel = (labelOrIri: string) => {
    if (!labelOrIri) return undefined;
    if (labelOrIri.startsWith("http://") || labelOrIri.startsWith("https://")) return labelOrIri;
    const normalized = labelOrIri.toLowerCase();
    const found = individuals.find((ind) => (ind.label || getLocalName(ind.id)).toLowerCase() === normalized);
    return found?.id;
  };

  const buildDefaultCopyName = (fileName: string, copyIndex: number = 1) => {
    const dotIndex = fileName.lastIndexOf(".");
    if (dotIndex > 0) {
      const baseName = fileName.substring(0, dotIndex);
      const extension = fileName.substring(dotIndex);
      return `${baseName}-copy-${copyIndex}${extension}`;
    }
    return `${fileName}-copy-${copyIndex}`;
  };

  const extractExtension = (fileName: string) => {
    const dotIndex = fileName.lastIndexOf(".");
    return dotIndex > 0 ? fileName.substring(dotIndex) : "";
  };

  const isSupportedOntologyExtension = (fileName: string) => {
    return /\.(owl|rdf|ttl|n3|nt|jsonld)$/i.test(fileName);
  };

  const sendDuplicatePromptResponse = useCallback(
    (action: "open_existing" | "replace" | "create_copy" | "cancel", copyName?: string) => {
      if (!window.vscode || !duplicatePrompt.requestId) {
        setDuplicatePrompt((prev) => ({ ...prev, isOpen: false, requestId: null }));
        return;
      }
      window.vscode.postMessage({
        type: "duplicateFilePromptResponse",
        requestId: duplicatePrompt.requestId,
        action,
        copyName,
      });
      setDuplicatePrompt((prev) => ({ ...prev, isOpen: false, requestId: null }));
      setDuplicateCopyError(null);
      setDuplicateCopyName("");
    },
    [duplicatePrompt.requestId],
  );

  const handleDuplicatePromptCancel = useCallback(() => {
    sendDuplicatePromptResponse("cancel");
  }, [sendDuplicatePromptResponse]);

  const handleDuplicateCreateCopy = useCallback(async () => {
    if (!duplicatePrompt.isOpen) {
      return;
    }
    setDuplicateCopyError(null);
    const originalExt = extractExtension(duplicatePrompt.fileName);
    let candidateName = duplicateCopyName.trim();
    if (!candidateName) {
      setDuplicateCopyError("Name is required.");
      return;
    }

    if (originalExt && !candidateName.toLowerCase().endsWith(originalExt.toLowerCase())) {
      candidateName = `${candidateName}${originalExt}`;
    }

    if (!isSupportedOntologyExtension(candidateName)) {
      setDuplicateCopyError("Unsupported file type.");
      return;
    }

    try {
      setDuplicateCopySubmitting(true);
      if (duplicatePrompt.context === "project" && duplicatePrompt.projectId) {
        const checkResponse = await apiClient.get(
          `/api/projects/${duplicatePrompt.projectId}/files/check?fileName=${encodeURIComponent(candidateName)}`,
        );
        const checkData = (checkResponse as any)?.data || checkResponse;
        if (checkData?.exists) {
          setDuplicateCopyError(`"${candidateName}" already exists. Please choose a different name.`);
          return;
        }
      } else {
        sendDuplicatePromptResponse("create_copy", candidateName);
        return;
      }

      sendDuplicatePromptResponse("create_copy", candidateName);
    } catch (error) {
      console.error("[Dashboard] Copy name duplicate check failed:", error);
      setDuplicateCopyError("Unable to validate copy name. Please try again.");
    } finally {
      setDuplicateCopySubmitting(false);
    }
  }, [duplicatePrompt, duplicateCopyName, sendDuplicatePromptResponse, resolveUserEmail]);

  const handleWaitForLoading = useCallback(() => {
    userLoadingChoice.current = "wait";
    console.log("[Dashboard] Wait for Loading clicked - keeping dialog open");
  }, []);

  const handleContinueWorking = useCallback(() => {
    userLoadingChoice.current = "continue";
    setShowLoadingChoice(false);
    setBackgroundImportActive(true);
    console.log("[Dashboard] Continue Working clicked - closing dialog, showing persistent progress banner");
    setTimeout(() => {
      userLoadingChoice.current = null;
    }, 100);
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedMessage(event)) return;
      const message = event.data;
      console.log(message, "message");
      if (message.type === "uploadProgress") {
        const targetProject = message.projectId;
        const isRelevant =
          targetProject === projectId ||
          targetProject === pendingImportProjectIdRef.current ||
          hasUserSelectedFileRef.current;
        if (isRelevant) {
          setBackgroundImportProgress(message.percent);
          setLoadingStatusMessage(message.message || `Uploading: ${message.percent}%`);
        }
        return;
      }

      if (message.type === "showLoading") {
        console.log("[Dashboard] showLoading received - file upload starting for project:", message.projectId);
        const wasAlreadySelectedBefore = hasUserSelectedFileRef.current;
        setHasUserSelectedFile(true);
        hasUserSelectedFileRef.current = true;
        pendingImportProjectIdRef.current = message.projectId;
        setPendingImportProjectId(message.projectId);
        console.log("[Dashboard] Set pendingImportProjectIdRef.current to:", pendingImportProjectIdRef.current);
        setImportReadyToBrowse(false);
        setLoadingProjectName(message.fileName || message.projectId || "Processing file upload...");
        setBackgroundImportProgress(0);
        setLoadingStatusMessage("Preparing upload...");
        if (window.vscode && message.projectId) {
          window.vscode.postMessage({ type: "getQueueStatus", projectId: message.projectId });
        }
        setIsExpectingFileReady(true);
        if (isDesktop()) {
          setShowLoadingChoice(true);
        } else if (!wasAlreadySelectedBefore) {
          setShowProjectSelector(true);
        }
        return;
      }

      if (!isMountedRef.current) {
        console.log("[Dashboard] Ignoring message before mount:", event.data.type);
        return;
      }

      console.log("[Dashboard] Received message:", message.type, message);
      switch (message.type) {
        case "duplicateFilePrompt": {
          const defaultCopyName = message.defaultCopyName || buildDefaultCopyName(message.fileName, 1);
          setDuplicatePrompt({
            isOpen: true,
            requestId: message.requestId,
            fileName: message.fileName,
            context: message.context || "project",
            projectId: message.projectId,
            ownerEmail: message.ownerEmail,
            defaultCopyName,
            detail: message.detail,
            allowOpenExisting: message.allowOpenExisting !== false,
            error: message.error,
          });
          setDuplicateCopyName(defaultCopyName);
          setDuplicateCopyError(message.error || null);
          break;
        }
        case "openProjectFile":
          if (initialProjectId) {
            console.log("[Dashboard] 📋 Refreshing file list before opening project file");
            fetchProjectFiles(initialProjectId).then(() => {
              console.log("[Dashboard] ✅ File list refreshed, proceeding to open file");
            });
          }

          if (initialProjectId && message.projectId && message.projectId !== initialProjectId) {
            console.warn(
              "[Dashboard] openProjectFile project mismatch:",
              message.projectId,
              "expected",
              initialProjectId,
            );
            notificationService.error("Open Failed", "Selected file belongs to a different project.");
            break;
          }
          if (message.fileId && message.fileName) {
            setActiveFileId(message.fileId);
            setActiveFileName(message.fileName);
            if (onFileSelected) onFileSelected(message.fileId, message.fileName);
            handleLoadProjectFile(message.fileId, message.fileName);
          }
          break;
        case "fileReady":
        case "fileLoaded":
          if (initialProjectId) {
            console.log(
              "[Dashboard] 📋 File list refresh triggered by fileReady, initialProjectId:",
              initialProjectId,
              "message.projectId:",
              message.projectId,
              "uploadedFileId:",
              message.uploadedFileId,
              "uploadedFileName:",
              message.uploadedFileName,
            );
            console.log("[Dashboard] 📋 Current projectFiles count before refresh:", projectFiles.length);

            const fetchWithRetry = async (retries = 3, delay = 300) => {
              for (let attempt = 1; attempt <= retries; attempt++) {
                console.log(`[Dashboard] 📋 Fetch attempt ${attempt}/${retries}...`);
                const fetchedFiles = await fetchProjectFiles(initialProjectId);

                if (message.uploadedFileId) {
                  const found = fetchedFiles.some((f) => f.id === message.uploadedFileId);
                  console.log(
                    `[Dashboard] 📋 Looking for file ${message.uploadedFileId} (${message.uploadedFileName}) in ${fetchedFiles.length} files, found: ${found}`,
                  );
                  console.log(
                    `[Dashboard] 📋 File IDs in list:`,
                    fetchedFiles.map((f) => f.id),
                  );

                  if (found) {
                    console.log(`[Dashboard] ✅ File found in list after ${attempt} attempt(s)!`);
                    return true;
                  }

                  if (attempt < retries) {
                    console.log(`[Dashboard] ⏳ File not found, waiting ${delay}ms before retry ${attempt + 1}...`);
                    await new Promise((resolve) => setTimeout(resolve, delay));
                  } else {
                    console.warn(`[Dashboard] ⚠️ File ${message.uploadedFileId} not found after ${retries} attempts`);
                    console.warn(`[Dashboard] ⚠️ This may indicate a database synchronization delay`);
                    return false;
                  }
                } else {
                  console.log("[Dashboard] ✅ File list refreshed (no specific file verification)");
                  return true;
                }
              }
              return false;
            };

            fetchWithRetry()
              .then((success) => {
                console.log("[Dashboard] ✅ File list refresh complete, success:", success);
                console.log("[Dashboard] 📋 ProjectFiles count after refresh:", projectFiles.length);
              })
              .catch((err) => {
                console.error("[Dashboard] ❌ Failed to refresh file list:", err);
              });
          } else {
            console.log("[Dashboard] ⚠️ fileReady received but no initialProjectId, cannot refresh");
          }
          if (initialProjectId && message.projectId === initialProjectId) {
            const alreadyHandling =
              !!message.uploadedFileId &&
              fileLoadingRef.current &&
              lastLoadedFileRef.current === message.uploadedFileId;

            if (!alreadyHandling) {
              if (message.uploadedFileId && message.uploadedFileName) {
                console.log(
                  "[Dashboard] 📂 New file created in project, auto-loading:",
                  message.uploadedFileId,
                  message.uploadedFileName,
                );
                fetchProjects();
                setTimeout(() => {
                  if (!isMountedRef.current) return;
                  handleLoadProjectFile(message.uploadedFileId, message.uploadedFileName);
                }, 200);
              } else {
                console.log("[Dashboard] File list updated for project, skipping ontology load:", message.projectId);
                fetchProjects();
              }
              break;
            }

            console.log(
              "[Dashboard] fileReady for a file already being loaded via handleLoadProjectFile — " +
                "not double-triggering, falling through so the pendingImportProjectIdRef branch below can complete it:",
              message.uploadedFileId,
            );
          }
          if (
            initialProjectId &&
            pendingImportProjectIdRef.current &&
            message.projectId === pendingImportProjectIdRef.current
          ) {
            console.log("[Dashboard] FileReady for project file import:", message);
            setHasUserSelectedFile(true);
            hasUserSelectedFileRef.current = true;
            setProjectId(message.projectId);
            setSelectedItem(null);
            setLoadingProjectName(message.uploadedFileName);

            if (loadingPromiseRef.current) {
              console.log("[Dashboard] Already loading, skipping duplicate fetchData call");
            } else {
              loadingPromiseRef.current = fetchData(message.projectId, false, initialProjectId)
                .then(() => {
                  console.log("[Dashboard] Loading completed for:", message.projectId);
                  setShowLoadingChoice(false);
                  setShowQueueStatus(false);
                  setQueuePosition(undefined);
                  setTotalInQueue(undefined);
                  setEstimatedWaitTimeMs(undefined);
                  setIsInitialLoading(false);
                  setTimeout(() => fetchProjects(), 300);
                  loadingPromiseRef.current = null;
                })
                .catch((error) => {
                  console.error("[Dashboard] Failed to load ontology:", error);
                  notificationService.error(
                    "Load Failed",
                    `Could not load "${message.projectId}". The file may still be processing.`,
                  );
                  setShowLoadingChoice(false);
                  setIsInitialLoading(false);
                  loadingPromiseRef.current = null;
                });
            }
            break;
          }
          console.log("[Dashboard] Loading project:", message.projectId);
          setHasUserSelectedFile(true);
          hasUserSelectedFileRef.current = true;
          const currentBaseId = projectId?.replace(/-\d+$/, "");
          const newBaseId = message.projectId?.replace(/-\d+$/, "");
          const isSameFile = currentBaseId === newBaseId;
          if (!isSameFile) {
            console.log("[Dashboard] Updating projectId from", projectId, "to", message.projectId);
            setProjectId(message.projectId);
          } else {
            console.log("[Dashboard] ProjectId essentially same, keeping current:", projectId);
          }
          const projId = message.projectId || "";
          setActiveFileId(null);
          setSelectedItem(null);
          console.log(message, "message=====>", projId);
          setLoadingProjectName(message.uploadedFileName);
          userLoadingChoice.current = null;

          if (isSameFile && hasUserSelectedFileRef.current) {
            console.log("[Dashboard] Same file already loaded — skipping loading dialog, doing silent refresh");
            setShowLoadingChoice(false);
            setIsInitialLoading(false);
            if (!loadingPromiseRef.current) {
              loadingPromiseRef.current = fetchData(message.projectId, false)
                .then(() => { loadingPromiseRef.current = null; })
                .catch(() => { loadingPromiseRef.current = null; });
            }
            break;
          }

          if (autoLoadNewFileRef.current) {
            autoLoadNewFileRef.current = false;
          } else if (isDesktop()) {
            setShowLoadingChoice(true);
          }

          if (loadingPromiseRef.current) {
            console.log("[Dashboard] Already loading, skipping duplicate fetchData call");
          } else {
            loadingPromiseRef.current = fetchData(message.projectId, false)
              .then(() => {
                console.log("[Dashboard] Loading completed for:", message.projectId);
                setShowLoadingChoice(false);
                setShowQueueStatus(false);
                setQueuePosition(undefined);
                setTotalInQueue(undefined);
                setEstimatedWaitTimeMs(undefined);
                setTimeout(() => fetchProjects(), 300);
                loadingPromiseRef.current = null;
              })
              .catch((error) => {
                console.error("[Dashboard] Failed to load ontology:", error);
                notificationService.error(
                  "Load Failed",
                  `Could not load "${message.projectId}". The file may still be processing.`,
                );
                setShowLoadingChoice(false);
                loadingPromiseRef.current = null;
              });
          }
          break;
        case "loadingFailed":
          setIsInitialLoading(false);
          console.error("Loading failed:", message.error);
          notificationService.error("Loading Failed", message.error);
          break;
        case "switchView":
          if (message.view === "swrl") {
            setMainTab("SWRL");
          }
          break;
        case "importStatusUpdate":
          console.log(
            `[Dashboard] 📨 Import status update for "${message.status.projectId}": ${message.status.type}`,
            message.status,
          );
          console.log(
            `[Dashboard] 📍 Current projectId: ${projectId} | Message projectId: ${message.status.projectId}`,
          );
          console.log(`[Dashboard] 🎯 Status: ${message.status.status} | Progress: ${message.status.progress}%`);

          if (message.status.projectId) {
            if (!isPostCompletionProgress(message.status)) {
              setProjectImportStatuses((prev) => ({
                ...prev,
                [message.status.projectId]: {
                  type: message.status.type,
                  status: message.status.status,
                  progress: message.status.progress,
                  metadata: message.status.metadata,
                },
              }));
            }

            if (message.status.type === "IMPORT_PROGRESS" && message.status.metadata?.message) {
              setLoadingStatusMessage(sanitizeImportMessage(message.status.metadata.message as string));
              if (message.status.progress !== undefined) setBackgroundImportProgress(message.status.progress);
            } else if (message.status.type === "IMPORT_PROGRESS" && message.status.metadata?.stage) {
              const stage = message.status.metadata.stage as string;
              setLoadingStatusMessage(
                importStageLabel(stage, message.status.metadata?.message as string | undefined),
              );
              if (message.status.progress !== undefined) setBackgroundImportProgress(message.status.progress);
            }

            if (
              message.status.type === "IMPORT_PROGRESS" &&
              message.status.status === "METADATA_READY" &&
              message.status.projectId === projectId
            ) {
              if (metadataBackupTimerRef.current) {
                clearTimeout(metadataBackupTimerRef.current);
                metadataBackupTimerRef.current = null;
              }
              void silentRefreshMetadataRef.current();
            }
          }

          if (message.status.type === "IMPORT_COMPLETED") {
            console.log("[Dashboard] ✅ IMPORT_COMPLETED for project:", message.status.projectId);
            console.log("[Dashboard] User choice:", userLoadingChoice.current);
            console.log("[Dashboard] Current projectId:", projectId);
            console.log("[Dashboard] pendingImportProjectIdRef.current:", pendingImportProjectIdRef.current);
            console.log("[Dashboard] isExpectingFileReady:", isExpectingFileReady);

            const isCurrentProject = message.status.projectId === projectId;
            const isPendingImport = message.status.projectId === pendingImportProjectIdRef.current;
            const userChoice = userLoadingChoice.current;

            if (isCurrentProject || isPendingImport) {
              console.log("[Dashboard] Should auto-load:", isPendingImport ? "pending import" : "current project");

              if (isPendingImport) {
                console.log("[Dashboard] Setting projectId to:", message.status.projectId);
                const currentBaseId = projectId?.replace(/-\d+$/, "");
                const newBaseId = message.status.projectId?.replace(/-\d+$/, "");
                if (currentBaseId !== newBaseId) {
                  console.log(
                    "[Dashboard] ProjectId is different, updating from",
                    projectId,
                    "to",
                    message.status.projectId,
                  );
                  setProjectId(message.status.projectId);
                } else {
                  console.log("[Dashboard] ProjectId is essentially the same (ignoring timestamp), skipping update");
                }
                console.log(message, "message--->");
                setLoadingProjectName(message.status.filename || message.status.projectId);
                if (!initialProjectId) {
                  setActiveFileId(message.status.projectId);
                  if (message.status.filename) {
                    setActiveFileName(message.status.filename);
                  }
                }
              }

              pendingImportProjectIdRef.current = null;
              setPendingImportProjectId(null);
              setInImportQueue(false);
              setQueuePosition(undefined);
              setTotalInQueue(undefined);
              setEstimatedWaitTimeMs(undefined);
              console.log("[Dashboard] Cleared pendingImportProjectIdRef");
              setIsExpectingFileReady(false);

              if (!isDesktop() && !directEditorLoadRequestedRef.current) {
                setShowLoadingChoice(false);
                setBackgroundImportActive(false);
                setBackgroundImportProgress(undefined);
                setIsInitialLoading(false);
                userLoadingChoice.current = null;
                setTimeout(() => fetchProjects(), 500);
                break;
              }
              directEditorLoadRequestedRef.current = false;

              const cleanupUI = () => {
                console.log("[Dashboard] Closing dialogs after IMPORT_COMPLETED");
                setShowLoadingChoice(false);
                setShowQueueStatus(false);
                setQueuePosition(undefined);
                setTotalInQueue(undefined);
                setEstimatedWaitTimeMs(undefined);
                setShowProjectSelector(false);
                setBackgroundImportActive(false);
                setBackgroundImportProgress(undefined);
                userLoadingChoice.current = null;
              };

              setIsHierarchyLoading(true);
              setLoadingStatusMessage(
                message.status.metadata?.message || "Loading class tree…",
              );

              if (loadingPromiseRef.current) {
                console.log("[Dashboard] fetchData already in progress (from fileReady), chaining UI cleanup");
                loadingPromiseRef.current.then(cleanupUI).catch(() => {
                  cleanupUI();
                });
              } else {
                const targetProjectId = message.status.projectId || projectId;
                const owlThingChildren =
                  classHierarchyRef.current.find((n) => n.id === "http://www.w3.org/2002/07/owl#Thing")?.children
                    ?.length ?? 0;
                if (targetProjectId === projectId && owlThingChildren > 0 && metadataRef.current) {
                  console.log("[Dashboard] IMPORT_COMPLETED: project already loaded, skipping redundant fetch");
                  cleanupUI();
                  setIsInitialLoading(false);
                  setIsHierarchyLoading(false);
                } else {
                  console.log("[Dashboard] No fetchData in progress — server-side import flow, triggering fetchData now");
                  loadingPromiseRef.current = fetchData(targetProjectId, false, initialProjectId)
                    .then(() => {
                      loadingPromiseRef.current = null;
                      cleanupUI();
                    })
                    .catch(() => {
                      loadingPromiseRef.current = null;
                      cleanupUI();
                    });
                }
              }

              setTimeout(() => fetchProjects(), 500);
            } else {
              console.log("[Dashboard] Import completed for different project - not auto-loading");
            }
          }

          if (message.status.type === "IMPORT_FAILED") {
            console.log("[Dashboard] ❌ IMPORT_FAILED for project:", message.status.projectId);
            console.error("[Dashboard] Error details:", {
              statusMessage: message.status.statusMessage,
              error: message.status.metadata?.error,
              status: message.status.status,
            });

            const errorMessage =
              sanitizeImportMessage(message.status.statusMessage) ||
              sanitizeImportMessage(message.status.metadata?.error as string) ||
              "Import failed";
            const projectName = message.status.projectId || "unknown";

            let displayError = errorMessage;
            if (
              errorMessage.includes("UnknownHostException: graphdb") ||
              errorMessage.includes("UnknownHostException")
            ) {
              displayError = "Cannot connect to the ontology service. Please ensure backend services are running.";
              console.log("[Dashboard] 🔄 Translated error to user-friendly message (UnknownHost)");
            } else if (errorMessage.includes("Connection refused") || errorMessage.includes("ConnectException")) {
              displayError = "Ontology service connection refused. Please verify backend services are running.";
              console.log("[Dashboard] 🔄 Translated error to user-friendly message (Connection refused)");
            } else if (errorMessage.includes("HTTP error code 404")) {
              displayError = "Ontology data store not found or not initialized. Please check service configuration.";
              console.log("[Dashboard] 🔄 Translated error to user-friendly message (404)");
            } else if (errorMessage.includes("unable to start transaction")) {
              displayError =
                "Unable to start database transaction. Please verify backend services are running.";
              console.log("[Dashboard] 🔄 Translated error to user-friendly message (transaction)");
            }

            console.log("[Dashboard] 📝 Display error:", displayError);

            notificationService.error("Import Failed", `Failed to import "${projectName}": ${displayError}`);

            if (message.status.projectId === projectId) {
              console.log("[Dashboard] Closing dialogs for current project");
              setLoadFailure({ message: displayError, projectId: message.status.projectId });
              setShowLoadingChoice(false);
              setShowQueueStatus(false);
              setIsInitialLoading(false);
              setIsExpectingFileReady(false);
              setQueuePosition(undefined);
              setTotalInQueue(undefined);
              setEstimatedWaitTimeMs(undefined);
              setBackgroundImportActive(false);
              setBackgroundImportProgress(undefined);
              loadingPromiseRef.current = null;
            }
          }

          if (message.status.type === "IMPORT_STARTED" && message.status.projectId === projectId) {
            setShowQueueStatus(true);
          }
          if (
            message.status.type === "IMPORT_PROGRESS" &&
            message.status.projectId === projectId &&
            !isPostCompletionProgress(message.status) &&
            !showLoadingChoice && !showQueueStatus && !backgroundImportActive
          ) {
            setBackgroundImportActive(true);
            if (message.status.progress !== undefined) setBackgroundImportProgress(message.status.progress);
          }

          if (
            message.status.projectId &&
            (message.status.type === "IMPORT_COMPLETED" || message.status.type === "IMPORT_FAILED")
          ) {
            setTimeout(
              () => {
                setProjectImportStatuses((prev) => {
                  const updated = { ...prev };
                  delete updated[message.status.projectId];
                  return updated;
                });
              },
              message.status.type === "IMPORT_COMPLETED" ? 3000 : 100000,
            );
          }
          break;

        case "importFailed":
          console.error("[Dashboard] ❌ Import failed for project:", message.projectId, message.error);
          setShowLoadingChoice(false);
          setShowQueueStatus(false);
          setIsInitialLoading(false);
          setIsExpectingFileReady(false);
          setBackgroundImportActive(false);
          setBackgroundImportProgress(undefined);
          setQueuePosition(undefined);
          setTotalInQueue(undefined);
          setEstimatedWaitTimeMs(undefined);
          loadingPromiseRef.current = null;
          if (message.projectId === projectId || !projectId) {
            setLoadFailure({
              message: sanitizeImportMessage(message.error) || "Import failed",
              projectId: message.projectId,
            });
          }
          notificationService.error("Import Failed", `Failed to import ontology: ${message.error || "Unknown error"}`);
          break;

        case "importTimeout":
          console.error("[Dashboard] ⏱️ Import timeout for project:", message.projectId);
          setShowLoadingChoice(false);
          setShowQueueStatus(false);
          setIsInitialLoading(false);
          setBackgroundImportActive(false);
          setBackgroundImportProgress(undefined);
          setQueuePosition(undefined);
          setTotalInQueue(undefined);
          setEstimatedWaitTimeMs(undefined);
          setInImportQueue(false);
          setPendingImportProjectId(null);
          notificationService.error(
            "Import Timeout",
            "The import operation took too long. Your ontology may still be processing. Please check back later.",
          );
          break;

        case "updateLoadingStatus":
          console.log(
            "[Dashboard] 📊 Loading status update:",
            message.message,
            `(${message.attempt}/${message.maxAttempts})`,
          );
          setLoadingStatusMessage(message.message);
          break;

        case "queueStatusUpdate": {
          const qProjectId = message.status?.projectId;
          const isQueueRelevant =
            qProjectId === projectId ||
            qProjectId === pendingImportProjectIdRef.current ||
            isExpectingFileReady;
          if (isQueueRelevant && message.status) {
            const status = message.status.status;
            const position = message.status.queuePosition ?? 0;
            setQueuePosition(position);
            setTotalInQueue(message.status.totalInQueue);
            setEstimatedWaitTimeMs(message.status.estimatedWaitTimeMs);
            if (message.status.message) {
              setLoadingStatusMessage(message.status.message);
            }
            if (status === "QUEUED" || status === "PROCESSING") {
              setInImportQueue(true);
              setShowQueueStatus(true);
            }
            if (status === "COMPLETED" || status === "FAILED") {
              setQueuePosition(undefined);
              setTotalInQueue(undefined);
              setEstimatedWaitTimeMs(undefined);
              setInImportQueue(false);
            }
          }
          break;
        }

        case "citationFormatted":
          console.log("[Dashboard] 📚 Received formatted citation");
          if (message.citation && message.projectId === projectId) {
            setCodeViewContent((prev) => {
              if (!prev) return message.citation;
              const closingTagMatch = prev.match(/(\s*<\/rdf:RDF\s*>\s*)$/i);
              if (closingTagMatch && closingTagMatch.index !== undefined) {
                return prev.substring(0, closingTagMatch.index) + "\n\n" + message.citation + "\n" + closingTagMatch[0];
              }
              return prev + "\n\n" + message.citation;
            });

            if (message.metadata?.title) {
              notificationService.success("Citation Inserted", `Added: ${message.metadata.title}`);
            }
          }
          break;

        case "zoteroLibraryData":
        case "zoteroLibraryError":
          break;
      }
    };

    console.log("[Dashboard] 📢 Attaching message listener");
    window.addEventListener("message", handleMessage);

    const handleImportStatusCustomEvent = (e: Event) => {
      const status = (e as CustomEvent).detail;
      handleMessage({ data: { type: "importStatusUpdate", status } } as MessageEvent);
    };
    window.addEventListener("importStatusUpdate", handleImportStatusCustomEvent);

    const handleQueueStatusCustomEvent = (e: Event) => {
      const status = (e as CustomEvent).detail;
      handleMessage({ data: { type: "queueStatusUpdate", status } } as MessageEvent);
    };
    window.addEventListener("queueStatusUpdate", handleQueueStatusCustomEvent);

    const handleQueueStatsCustomEvent = (e: Event) => {
      const stats = (e as CustomEvent).detail;
      handleMessage({ data: { type: "queueStats", stats } } as MessageEvent);
    };
    window.addEventListener("queueStatsUpdate", handleQueueStatsCustomEvent);

    const handleForceClose = () => {
      console.log("[Dashboard] forceCloseLoadingDialog received — clearing spinner");
      setIsInitialLoading(false);
      setShowLoadingChoice(false);
      setShowQueueStatus(false);
      setBackgroundImportActive(false);
      setBackgroundImportProgress(undefined);
      pendingImportProjectIdRef.current = null;
      setPendingImportProjectId(null);
      setInImportQueue(false);
      setQueuePosition(undefined);
      setTotalInQueue(undefined);
      setEstimatedWaitTimeMs(undefined);
    };
    window.addEventListener("forceCloseLoadingDialog", handleForceClose);

    if (window.vscode && !webviewReadySentRef.current) {
      webviewReadySentRef.current = true;
      console.log("[Dashboard] 📢 Sending webviewReady to extension (first time only)");
      window.vscode.postMessage({ type: "webviewReady" });
    }

    return () => {
      console.log("[Dashboard] 📢 Removing message listener");
      window.removeEventListener("message", handleMessage);
      window.removeEventListener("importStatusUpdate", handleImportStatusCustomEvent);
      window.removeEventListener("queueStatusUpdate", handleQueueStatusCustomEvent);
      window.removeEventListener("queueStatsUpdate", handleQueueStatsCustomEvent);
      window.removeEventListener("forceCloseLoadingDialog", handleForceClose);
    };
  }, [projectId, initialProjectId, isExpectingFileReady, showLoadingChoice]);

  useEffect(() => {
    const activeProjectId = pendingImportProjectId || projectId;
    if (!activeProjectId || (!showLoadingChoice && !isExpectingFileReady && !backgroundImportActive)) {
      return;
    }

    let settledPolls = 0;

    const settleImportWait = () => {
      userLoadingChoice.current = null;
      pendingImportProjectIdRef.current = null;
      setPendingImportProjectId(null);
      setShowLoadingChoice(false);
      setIsExpectingFileReady(false);
      setBackgroundImportActive(false);
      setBackgroundImportProgress(undefined);
      setShowQueueStatus(false);
      setInImportQueue(false);
      setQueuePosition(undefined);
      setTotalInQueue(undefined);
      setEstimatedWaitTimeMs(undefined);
    };

    const pollQueue = async () => {
      try {
        const positionData: any = await apiClient.get(`/api/import-queue/position/${activeProjectId}`);
        if (!positionData?.inQueue) {
          setInImportQueue(false);
          const statusRes = await apiClient.get<any>(`/api/ontology/status/${encodeProjectId(activeProjectId)}`);
          settledPolls = isProjectStatusCompleted(statusRes) ? settledPolls + 1 : 0;
          if (settledPolls >= IMPORT_SETTLE_POLLS) {
            settleImportWait();
          }
          return;
        }
        settledPolls = 0;
        setInImportQueue(true);
        setQueuePosition(positionData.position ?? 0);
        setTotalInQueue(positionData.totalInQueue ?? 0);
        setEstimatedWaitTimeMs(positionData.estimatedWaitMs ?? 0);
        if (positionData.message) {
          setLoadingStatusMessage(sanitizeImportMessage(positionData.message));
        }
        setShowQueueStatus(true);
      } catch {
      }
    };

    pollQueue();
    const intervalId = setInterval(pollQueue, 3000);
    return () => clearInterval(intervalId);
  }, [showLoadingChoice, isExpectingFileReady, backgroundImportActive, projectId, pendingImportProjectId]);

  const loadChildren = useCallback(
    async (nodeId: string, pendingChildren?: TreeNode[], force?: boolean) => {
      if (!projectId) return;
      try {
        console.log(`[loadChildren] Loading children for node: ${nodeId}`);

        const findNode = (nodes: TreeNode[]): TreeNode | undefined => {
          for (const n of nodes) {
            if (n.id === nodeId) return n;
            if (n.children) {
              const found = findNode(n.children);
              if (found) return found;
            }
          }
          return undefined;
        };

        let alreadyLoaded = false;
        setClassHierarchy((prev) => {
          const node = findNode(prev);
          if (node?.children && node.children.length > 0) {
            alreadyLoaded = true;
          }
          return prev;
        });

        if (alreadyLoaded && !force) {
          console.log(`[loadChildren] ⚡ Children already loaded for node: ${nodeId}, skipping API call`);
          return;
        }

        const isOwlThing = nodeId === "http://www.w3.org/2002/07/owl#Thing";
        const childrenUserId = resolveMutationActor(user?.userId, user?.username).userId;
        const childrenDraftScopeParam = isDraftScopeActive() ? "&draft=true" : "";
        const endpoint = isOwlThing
          ? `/api/ontology/classes/top-level/${projectId}?limit=5000&scope=${hierarchyImportsScope}&userId=${encodeURIComponent(childrenUserId)}${childrenDraftScopeParam}`
          : `/api/ontology/classes/children/${projectId}?parentIri=${encodeURIComponent(nodeId)}&scope=${hierarchyImportsScope}&userId=${encodeURIComponent(childrenUserId)}${childrenDraftScopeParam}`;

        let response = await apiClient.get<any>(endpoint);
        const hierarchyBuilding = (res: any) =>
          !!res &&
          !Array.isArray(res) &&
          (res.hierarchyReady === false || res.status === 202 || res.success === false || isOwlApiWarmingResponse(res));
        for (let attempt = 0; attempt < 8 && hierarchyBuilding(response); attempt += 1) {
          console.warn(`[loadChildren] Class hierarchy not ready for ${nodeId} (attempt ${attempt + 1}) — keeping current tree and retrying`);
          await new Promise((resolve) => setTimeout(resolve, 1500));
          response = await apiClient.get<any>(endpoint);
        }
        if (hierarchyBuilding(response)) {
          return;
        }

        const children = Array.isArray(response)
          ? response
          : Array.isArray(response?.data)
            ? response.data
            : Array.isArray(response?.classes)
              ? response.classes
              : [];

        const updateTree = (nodes: TreeNode[]): TreeNode[] =>
          nodes.map((n: TreeNode) => {
            if (n.id === nodeId) {
              const loadedBefore = new Map((n.children || []).map((existing) => [existing.id, existing]));
              const mappedChildren = keepPendingChildren(children.map((c: TopLevelClass) => ({
                ...c,
                children: loadedBefore.get(c.id)?.children?.length ? loadedBefore.get(c.id)!.children : c.hasChildren ? [] : undefined,
                hasChildren: c.hasChildren,
                subClassOfAxioms: [{ id: nodeId, type: "SubClassOf", definition: n.label }],
              })) as TreeNode[], pendingChildren);
              return {
                ...n,
                children: applyInstanceCountsToTree(mappedChildren, classInstanceCounts),
                hasChildren: mappedChildren.length > 0,
              };
            }
            if (n.children) {
              return { ...n, children: updateTree(n.children) };
            }
            return n;
          });

        setClassHierarchy((prevHierarchy) => updateTree(prevHierarchy));
      } catch (error) {
        console.error(`Failed to load children for ${nodeId}`, error);
      }
    },
    [projectId, classInstanceCounts, applyInstanceCountsToTree, hierarchyImportsScope, user],
  );

  useEffect(() => {
    const query = searchQuery.trim();
    const type = SEARCH_TYPE_BY_TAB[entitiesTab];
    const inferredView = (hierarchyViewModes as Record<string, string>)[entitiesTab] === "inferred";
    if (!projectId || !query || !type || inferredView) {
      setServerSearch((previous) => (previous === null ? previous : null));
      return;
    }

    const key = buildSearchKey(
      entitiesTab,
      query,
      false,
      false,
      hierarchyImportsScope,
    );
    const controller = new AbortController();
    let cancelled = false;

    const run = async (attempt: number): Promise<void> => {
      try {
        const response = await searchEntities(
          projectId,
          {
            query,
            types: [type],
            scope: "closure",
            userId: resolveMutationActor(user?.userId || user?.email, user?.username).userId,
            draft: isDraftScopeActive(),
          },
          controller.signal,
        );
        if (cancelled) return;
        if (response.warming) {
          if (attempt < 5) {
            setTimeout(() => {
              if (!cancelled) void run(attempt + 1);
            }, 1500);
          }
          return;
        }
        setServerSearch({ key, ids: hitIdsOf(response, type) });
        if (type === "CLASS") {
          const levels = ancestorLevels(response.classAncestors, classHierarchyRef.current);
          await loadAncestorLevels(levels, loadChildren, () => cancelled);
        }
      } catch (error) {
        if (!cancelled) {
          console.warn("[Dashboard] Entity search failed:", error);
        }
      }
    };

    const timer = setTimeout(() => void run(0), 300);

    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [
    searchQuery,
    projectId,
    entitiesTab,
    hierarchyViewModes,
    hierarchyImportsScope,
    user,
    loadChildren,
  ]);

  const fetchInferredChildren = useCallback(
    async (nodeId: string) => {
      if (!projectId) return [];
      try {
        const response = await apiClient.get<any>(`/api/ontology/${projectId}/reasoner/inferred-subclasses`, {
          classIri: nodeId,
          direct: true,
          reasonerType: normalizeReasonerType(selectedReasoner),
          ...draftBodyFields(),
        });
        const payload = response?.data || response;
        const items = payload?.inferredSubClasses || payload?.data?.inferredSubClasses || [];
        return Array.isArray(items) ? items : [];
      } catch (error) {
        console.error("[Dashboard] Failed to load inferred subclasses:", error);
        return [];
      }
    },
    [projectId, selectedReasoner],
  );

  const loadInferredChildren = useCallback(
    async (nodeId: string) => {
      if (!projectId) return;
      const inferred = inferredChildrenFromSnapshot(inferredClassSnapshotRef.current, nodeId)
        ?? await fetchInferredChildren(nodeId);
      const nothingIri = "http://www.w3.org/2002/07/owl#Nothing";
      const mappedChildren: TreeNode[] = inferred
        .filter((item: any) => {
          if (!item?.iri) return false;
          if (nodeId === nothingIri) return true;
          return item.iri !== nothingIri;
        })
        .map((item: any) => ({
          id: item.iri,
          label: item.label || getLocalName(item.iri),
          children: [],
          hasChildren: item.hasChildren !== undefined ? item.hasChildren : true,
          isUnsatisfiable: nodeId === nothingIri || item.isUnsatisfiable === true,
          ...(Array.isArray(item.equivalentClasses) ? { equivalentClasses: item.equivalentClasses } : {}),
          subClassOfAxioms: [{ id: nodeId, type: "SubClassOf", definition: getLocalName(nodeId) || "Thing" }],
        }));

      const updateTree = (nodes: TreeNode[]): TreeNode[] =>
        nodes.map((n: TreeNode) => {
          if (n.id === nodeId) {
            const withCounts = applyInstanceCountsToTree(mappedChildren, classInstanceCounts);
            return {
              ...n,
              children: withCounts,
              hasChildren: withCounts.length > 0,
            };
          }
          if (n.children) {
            return { ...n, children: updateTree(n.children) };
          }
          return n;
        });

      setInferredClassHierarchy((prevHierarchy) => updateTree(prevHierarchy));
    },
    [projectId, fetchInferredChildren, applyInstanceCountsToTree, classInstanceCounts, getLocalName],
  );


const updateItemInState = useCallback(
  (updatedItem: SelectableItem, markUnsaved: boolean = true, previousId?: string) => {
    const matchId = previousId ?? updatedItem.id;
    console.log("[DEBUG] updateItemInState called for item:", updatedItem.id, "matching against:", matchId);

    const updateRecursively = (items: SelectableItem[]): SelectableItem[] => {
      return items.map((item) => {
        if (item.id === matchId) {
          const existingChildren = (item as TreeNode).children;
          const newChildren = (updatedItem as TreeNode).children;
          return {
            ...updatedItem,
            children: newChildren && newChildren.length > 0 ? newChildren : existingChildren,
          };
        }
        const treeNode = item as TreeNode;
        if (treeNode.children) {
          return { ...item, children: updateRecursively(treeNode.children) };
        }
        return item;
      });
    };

      switch (entitiesTab) {
        case "Classes":
          setClassHierarchy((prev) => updateRecursively(prev) as TreeNode[]);
          break;
        case "ObjectProperties":
          setObjectProperties((prev: Property[]) => prev.map((p: Property) => (p.id === matchId ? (updatedItem as Property) : p)));
          setObjectPropertyHierarchy((prev: TreeNode[]) => updateRecursively(prev) as TreeNode[]);
          break;
        case "DataProperties":
          setDataProperties((prev: Property[]) => prev.map((p: Property) => (p.id === matchId ? (updatedItem as Property) : p)));
          setDataPropertyHierarchy((prev: TreeNode[]) => updateRecursively(prev) as TreeNode[]);
          break;
        case "AnnotationProperties":
          setAnnotationProperties((prev) => {
            const merged = prev.map((p) => (p.id === matchId ? (updatedItem as AnnotationProperty) : p));
            setAnnotationPropertyHierarchy(buildAnnotationPropertyHierarchy(merged));
            return merged;
          });
          break;
        case "Individuals":
          setIndividuals((prev) => prev.map((i) => (i.id === matchId ? (updatedItem as Individual) : i)));
          break;
        case "Datatypes":
          setDatatypes((prev) => prev.map((d) => (d.id === matchId ? (updatedItem as Datatype) : d)));
          break;
      }

    setSelectedItem((prev) => (prev?.id === matchId ? updatedItem : prev));

    if (markUnsaved && !isLiveWriteMode()) {
      setHasUnsavedChanges(true);
    }
  },
  [entitiesTab, user],
);
  const refreshClassHierarchy = useCallback(async () => {
    if (!projectId) return;
    if (shouldDeferHierarchyDuringFileOpen()) {
      console.log("[Dashboard] Deferring class hierarchy refresh during file open");
      return;
    }
    const now = Date.now();
    if (classHierarchyRefreshInFlight.current) {
      console.warn("[Dashboard] Skipping class hierarchy refresh: already in flight — queuing a follow-up so this request isn't lost");
      classHierarchyRefreshQueued.current = true;
      return;
    }
    if (now - lastClassHierarchyRefreshAt.current < 2000) {
      console.warn("[Dashboard] Skipping class hierarchy refresh: throttled — queuing a follow-up so this request isn't lost");
      classHierarchyRefreshQueued.current = true;
      return;
    }
    classHierarchyRefreshInFlight.current = true;
    lastClassHierarchyRefreshAt.current = now;
    const requestedProjectId = projectId;
    try {
      const refreshUserId = resolveMutationActor(user?.userId, user?.username).userId;
      const refreshDraftScopeParam = isDraftScopeActive() ? "&draft=true" : "";
      const topLevelRes = await apiClient.get<any>(`/api/ontology/classes/top-level/${encodeProjectId(projectId)}?scope=${hierarchyImportsScope}&userId=${encodeURIComponent(refreshUserId)}${refreshDraftScopeParam}&_t=${now}`);

      if (projectIdRef.current !== requestedProjectId) {
        console.log("[Dashboard] Discarding stale class hierarchy response for", requestedProjectId, "— now viewing", projectIdRef.current);
        return;
      }

      const hierarchyBuilding =
        topLevelRes?.hierarchyReady === false ||
        topLevelRes?.status === 202 ||
        topLevelRes?.success === false ||
        isOwlApiWarmingResponse(topLevelRes);
      if (hierarchyBuilding) {
        if (classHierarchyRefreshRetryCount.current < 60) {
          classHierarchyRefreshRetryCount.current += 1;
          console.warn(
            `[Dashboard] Class hierarchy snapshot not ready yet (attempt ${classHierarchyRefreshRetryCount.current}) — keeping current tree and retrying`,
          );
          window.setTimeout(() => {
            lastClassHierarchyRefreshAt.current = 0;
            refreshClassHierarchy();
          }, 2000);
        } else {
          console.error("[Dashboard] Class hierarchy snapshot never became ready after retries — giving up");
          classHierarchyRefreshRetryCount.current = 0;
        }
        return;
      }
      classHierarchyRefreshRetryCount.current = 0;

      let classes: any[] = [];
      if (Array.isArray(topLevelRes?.classes)) {
        classes = topLevelRes.classes;
      } else if (Array.isArray(topLevelRes?.data?.classes)) {
        classes = topLevelRes.data.classes;
      } else if (Array.isArray(topLevelRes?.data)) {
        classes = topLevelRes.data;
      } else if (Array.isArray(topLevelRes)) {
        classes = topLevelRes;
      }

      const topLevelNodes: TreeNode[] = classes.map((c: TopLevelClass) => ({
        ...c,
        label: c.label ?? c.id ?? "",
        children: [],
        hasChildren: c.hasChildren,
        subClassOfAxioms: [{ id: "sub1", type: "SubClassOf", definition: "Thing" }],
      }));

      const owlThingNode: TreeNode = {
        id: "http://www.w3.org/2002/07/owl#Thing",
        label: "owl:Thing",
        children: topLevelNodes,
        hasChildren: topLevelNodes.length > 0,
        annotations: {},
      };

      const hierarchyWithCounts = applyInstanceCountsToTree([owlThingNode], classInstanceCounts);
      setClassHierarchy(hierarchyWithCounts);
      setIsHierarchyLoading(false);
      console.log("[Dashboard] ✅ Class hierarchy refreshed via refreshClassHierarchy");

      const owlThing = "http://www.w3.org/2002/07/owl#Thing";
      const seenIds = new Set<string>();
      const currentExpandedNodes = expandedNodesRef.current.filter(
        (id) => id !== owlThing && !seenIds.has(id) && seenIds.add(id),
      );
      for (const nodeId of currentExpandedNodes) {
        try {
          await loadChildren(nodeId);
        } catch (err) {
          console.log(`[Dashboard] Could not reload children for ${nodeId}:`, err);
        }
      }
    } catch (error: any) {
      const status = error?.status ?? error?.response?.status;
      if (status === 503) {
        console.warn("[Dashboard] Editor busy (503) during hierarchy refresh — keeping loading state");
        setIsHierarchyLoading(true);
        setLoadingStatusMessage("Ontology editor is busy — still loading…");
      } else {
        console.error("[Dashboard] Failed to refresh class hierarchy:", error);
        setIsHierarchyLoading(false);
      }
    } finally {
      classHierarchyRefreshInFlight.current = false;
      if (classHierarchyRefreshQueued.current) {
        classHierarchyRefreshQueued.current = false;
        lastClassHierarchyRefreshAt.current = 0;
        refreshClassHierarchy();
      }
    }
  }, [projectId, loadChildren, classInstanceCounts, applyInstanceCountsToTree, shouldDeferHierarchyDuringFileOpen, user]);


  useEffect(() => {
    setHierarchyAnnotationProperties(
      annotationProperties.map((p) => ({ id: p.id, label: p.label }))
    );
  }, [annotationProperties]);

  const loadHierarchyAnnotationValues = useCallback(async (iris: string[], propertyIri: string) => {
    if (!projectId || !propertyIri || iris.length === 0) return;
    try {
      const res = await apiClient.post<any>(
        withDraftAndUser(`/api/ontology/annotations/batch/${encodeProjectId(projectId)}`),
        { iris, propertyIri }
      );
      const data: Record<string, string> = res?.data ?? res ?? {};
      setHierarchyAnnotationValues((prev) => {
        const next = new Map(prev);
        Object.entries(data).forEach(([iri, val]) => next.set(iri, val));
        return next;
      });
    } catch {
    }
  }, [projectId]);

  useEffect(() => {
    fetchedAnnotationIrisRef.current = new Set();
    if (hierarchyDisplayMode !== "annotation") setHierarchyAnnotationValues(new Map());
  }, [hierarchyAnnotationPropIri, hierarchyDisplayMode]);

  useEffect(() => {
    if (hierarchyDisplayMode !== "annotation" || !hierarchyAnnotationPropIri) return;
    const collectIris = (nodes: TreeNode[]): string[] =>
      nodes.flatMap((n) => [n.id, ...collectIris((n.children as TreeNode[]) ?? [])]);
    const newIris = [
      ...collectIris(classHierarchy),
      ...collectIris(objectPropertyHierarchy as TreeNode[]),
      ...collectIris(dataPropertyHierarchy as TreeNode[]),
      ...collectIris(annotationPropertyHierarchy),
      ...individuals.map(i => i.id),
      ...datatypes.map(d => d.id),
    ]
      .filter(Boolean)
      .filter(iri => !fetchedAnnotationIrisRef.current.has(iri));
    if (newIris.length === 0) return;
    newIris.forEach(iri => fetchedAnnotationIrisRef.current.add(iri));
    loadHierarchyAnnotationValues(newIris, hierarchyAnnotationPropIri);
  }, [hierarchyDisplayMode, hierarchyAnnotationPropIri, classHierarchy, objectPropertyHierarchy, dataPropertyHierarchy, annotationPropertyHierarchy, individuals, datatypes, loadHierarchyAnnotationValues]);

  useEffect(() => {
    if (!projectId || mainTab !== "Entities" || entitiesTab !== "Classes") return;
    lastClassHierarchyRefreshAt.current = 0;
    refreshClassHierarchy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hierarchyImportsScope]);

  useEffect(() => {
    if (!projectId || mainTab !== "Entities" || entitiesTab !== "Classes") return;
    if (shouldDeferHierarchyDuringFileOpen()) return;

    console.log("[Dashboard] Classes tab active, view mode:", currentHierarchyViewMode);
    if (currentHierarchyViewMode === "inferred") {
      if (inferredClassHierarchy.length > 0) {
        console.log("[Dashboard] Inferred hierarchy already available, skipping API re-fetch");
      } else if (inferredClassHierarchyAttemptedKeyRef.current === `${projectId}::${selectedReasoner}`) {
        console.log("[Dashboard] Inferred hierarchy already attempted for this project/reasoner, skipping repeat fetch");
      } else {
        console.log("[Dashboard] Loading inferred hierarchy from API...");
        loadInferredHierarchy();
      }
    } else {
      console.log("[Dashboard] Refreshing asserted hierarchy...");
      refreshClassHierarchy();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, mainTab, entitiesTab, currentHierarchyViewMode]);

  const [desktopFusekiPrep, setDesktopFusekiPrep] = useState<{
    projectId: string | null;
    status: "idle" | "preparing" | "ready" | "failed" | "bypassed";
    error?: string;
  }>({ projectId: null, status: "idle" });
  const desktopFusekiPrepRef = useRef(desktopFusekiPrep);
  desktopFusekiPrepRef.current = desktopFusekiPrep;

  const startDesktopFusekiPrep = useCallback((pid: string) => {
    setDesktopFusekiPrep({ projectId: pid, status: "preparing" });
    const timeout = window.setTimeout(() => {
      const cur = desktopFusekiPrepRef.current;
      if (cur.projectId === pid && cur.status === "preparing") {
        setDesktopFusekiPrep({
          projectId: pid,
          status: "failed",
          error: "Preparing is taking longer than expected. It may still finish in the background.",
        });
      }
    }, 180_000);
    void ensureDesktopFusekiSync(pid).then((r) => {
      window.clearTimeout(timeout);
      const cur = desktopFusekiPrepRef.current;
      if (cur.projectId !== pid || cur.status === "bypassed") return;
      if (r.synced) {
        setDesktopFusekiPrep({ projectId: pid, status: "ready" });
      } else {
        setDesktopFusekiPrep({
          projectId: pid,
          status: "failed",
          error: r.error || "The triple store could not be prepared.",
        });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isDesktop() || !projectId) return;
    const fusekiTabs = ["SPARQL", "Graph", "Fuzzy", "DLQuery", "Reasoner"];
    if (!fusekiTabs.includes(mainTab)) return;
    const cur = desktopFusekiPrepRef.current;
    if (cur.projectId === projectId) {
      if (cur.status === "ready") {
        let cancelled = false;
        void isDesktopFusekiSyncPending(projectId).then((pending) => {
          if (cancelled || !pending) return;
          const latest = desktopFusekiPrepRef.current;
          if (latest.projectId === projectId && latest.status === "ready") {
            startDesktopFusekiPrep(projectId);
          }
        });
        return () => {
          cancelled = true;
        };
      }
      if (cur.status !== "idle") return;
    }
    startDesktopFusekiPrep(projectId);
  }, [mainTab, projectId, startDesktopFusekiPrep]);

  const desktopFusekiBlocked =
    isDesktop() && !!projectId &&
    desktopFusekiPrep.status !== "ready" && desktopFusekiPrep.status !== "bypassed";

  const renderDesktopFusekiGate = () => (
    <div className="flex flex-col items-center justify-center h-full min-h-[320px] gap-4 p-8 text-center">
      {desktopFusekiPrep.status === "failed" ? (
        <>
          <AlertTriangle size={40} className="text-amber-400" />
          <p className="text-white font-semibold text-lg">Triple store isn't ready</p>
          <p className="text-slate-400 text-sm max-w-md">{desktopFusekiPrep.error}</p>
          <div className="flex gap-3">
            <button
              onClick={() => projectId && startDesktopFusekiPrep(projectId)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-sm font-semibold hover:from-purple-700 hover:to-indigo-700 transition-all">
              Try again
            </button>
            <button
              onClick={() => setDesktopFusekiPrep((p) => ({ ...p, status: "bypassed" }))}
              className="px-4 py-2 rounded-xl border border-white/20 bg-white/5 text-slate-300 text-sm font-medium hover:bg-white/10 transition-all">
              Continue anyway
            </button>
          </div>
        </>
      ) : (
        <>
          <Loader2 size={40} className="animate-spin text-purple-400" />
          <p className="text-white font-semibold text-lg">Preparing triple store…</p>
          <p className="text-slate-400 text-sm max-w-md">
            Starting the local SPARQL engine and indexing your ontology. Large
            ontologies can take a minute — this view opens automatically when ready.
          </p>
        </>
      )}
    </div>
  );

  const renderDesktopFusekiBanner = () => {
    if (!desktopFusekiBlocked) return null;
    if (desktopFusekiPrep.status === "failed") {
      return (
        <div className="flex items-center gap-2 px-4 py-2 bg-amber-500/10 border-b border-amber-400/20 text-amber-300 text-sm">
          <AlertTriangle size={14} className="flex-shrink-0" />
          <span>{desktopFusekiPrep.error || "The triple store could not be prepared."}</span>
          <button
            onClick={() => projectId && startDesktopFusekiPrep(projectId)}
            className="ml-auto underline hover:text-amber-200 flex-shrink-0">
            Try again
          </button>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-2 px-4 py-2 bg-purple-500/10 border-b border-purple-400/20 text-purple-300 text-sm">
        <Loader2 size={14} className="animate-spin flex-shrink-0" />
        <span>Preparing triple store — queries will run once indexing finishes.</span>
      </div>
    );
  };

  const owlapiReadyHandledRef = useRef<string | null>(null);
  const desktopHierarchyDeferredForProject = useRef<string | null>(null);

  useEffect(() => {
    if (!isDesktop()) return;
    if (!projectId) return;
    if (desktopHierarchyDeferredForProject.current !== projectId) return;
    if (owlapiReadyHandledRef.current === projectId) return;

    let cancelled = false;
    let elapsedMs = 0;
    const POLL_INTERVAL_MS = 1_500;
    const TIMEOUT_MS = 300_000;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const applyOwlapiReady = (res: any) => {
      owlapiReadyHandledRef.current = projectId;
      desktopHierarchyDeferredForProject.current = null;
      const patch = extractDeclarationCountsPatch(res);
      if (patch) setMetadata((prev) => ({ ...(prev || {}), ...patch }) as OntologyMetadata);
      lastClassHierarchyRefreshAt.current = 0;
      setIsHierarchyLoading(true);
      refreshClassHierarchy();
    };

    const fallbackToSparql = () => {
      console.warn("[Dashboard] Desktop: OWLAPI warm slow — retrying warm POST (no SPARQL fallback)");
      void warmOntologyInMemory(projectId, { timeoutMs: 120_000 }).then((warm) => {
        if (warm.ready) {
          applyOwlapiReady(warm);
          return;
        }
        if (!warm.sparqlFallback) {
          setLoadingStatusMessage("Still opening ontology (fast path)…");
          elapsedMs = 0;
          timer = setTimeout(poll, POLL_INTERVAL_MS);
          return;
        }
        console.warn("[Dashboard] Desktop: OWLAPI unavailable — last-resort SPARQL hierarchy");
        owlapiReadyHandledRef.current = projectId;
        desktopHierarchyDeferredForProject.current = null;
        lastClassHierarchyRefreshAt.current = 0;
        setIsHierarchyLoading(false);
        setIsInitialLoading(false);
        setLoadingStatusMessage("");
        refreshClassHierarchy();
      });
    };

    const poll = async () => {
      if (cancelled) return;
      try {
        const res = await apiClient.get<any>(`/api/ontology/cache-status/${encodeProjectId(projectId)}`);
        const ready = res?.owlapiReady ?? res?.data?.owlapiReady;
        if (ready && !cancelled) {
          console.log("[Dashboard] Desktop deferred hierarchy — OWLAPI now ready, rendering once");
          applyOwlapiReady(res);
          return;
        }
      } catch {
        owlapiReadyHandledRef.current = projectId;
        return;
      }
      elapsedMs += POLL_INTERVAL_MS;
      if (!cancelled && elapsedMs < TIMEOUT_MS) {
        timer = setTimeout(poll, POLL_INTERVAL_MS);
      } else if (!cancelled) {
        fallbackToSparql();
      }
    };

    timer = setTimeout(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    if (!projectId || mainTab !== "Entities" || entitiesTab !== "ObjectProperties") return;
    console.log("[Dashboard] ObjectProperties tab active, view mode:", hierarchyViewModes.ObjectProperties);
    if (hierarchyViewModes.ObjectProperties === "inferred") {
      if (inferredObjectPropertyHierarchy.length > 0) {
        console.log("[Dashboard] Inferred object property hierarchy already available, skipping API re-fetch");
      } else {
        console.log("[Dashboard] Loading inferred object property hierarchy from API...");
        loadInferredObjectPropertyHierarchy();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, mainTab, entitiesTab, hierarchyViewModes.ObjectProperties]);

  useEffect(() => {
    if (!projectId || mainTab !== "Entities" || entitiesTab !== "DataProperties") return;
    console.log("[Dashboard] DataProperties tab active, view mode:", hierarchyViewModes.DataProperties);
    if (hierarchyViewModes.DataProperties === "inferred") {
      if (inferredDataPropertyHierarchy.length > 0) {
        console.log("[Dashboard] Inferred data property hierarchy already available, skipping API re-fetch");
      } else {
        console.log("[Dashboard] Loading inferred data property hierarchy from API...");
        loadInferredDataPropertyHierarchy();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, mainTab, entitiesTab, hierarchyViewModes.DataProperties]);

  useEffect(() => {
    if (!projectId || !selectedItem) return;
    const isProperty =
      (selectedItem as any).type === "ObjectProperty" ||
      (selectedItem as any).type === "DatatypeProperty" ||
      (selectedItem as any).type === "AnnotationProperty";
    if (!isProperty) return;
    if ((selectedItem as any)._propertyDetailsLoaded) return;
    if (
      selectedItem.id === "http://www.w3.org/2002/07/owl#topObjectProperty" ||
      selectedItem.id === "http://www.w3.org/2002/07/owl#topDataProperty"
    )
      return;

    const encodedProjectId = encodeURIComponent(projectId);
    const encodedIri = encodeURIComponent(selectedItem.id);
    apiClient
      .get<any>(withDraftScope(`/api/ontology/properties/detail/${encodedProjectId}?iri=${encodedIri}`))
      .then((res: any) => {
        const payload = res?.data ?? res;
        const detail = payload?.data ?? payload;
        if (detail && detail.id) {
          setSelectedItem((prev) => {
            if (prev?.id !== detail.id) return prev;
            return { ...prev, ...detail, _propertyDetailsLoaded: true };
          });
        }
      })
      .catch((e: any) => console.warn("[Dashboard] Property detail fetch failed (non-critical):", e?.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, selectedItem?.id]);

  useEffect(() => {
    const handleRemoteEdit = (event: Event) => {
      const customEvent = event as CustomEvent;
      const edit = customEvent.detail;

      console.log("[Dashboard] 🔄 Handling remote edit event:", edit);

      if (!projectId) {
        console.warn("[Dashboard] No project ID, cannot apply remote edit");
        return;
      }

      if (typeof edit?.type === "string"
        && (edit.type.startsWith("ANNOTATION_") || edit.type === "ROLLBACK" || edit.type === "CHANGE_SET_APPLIED")) {
        void loadDeprecatedIds();
      }

      const METADATA_EVENTS = new Set([
        "ONTOLOGY_ANNOTATION_ADDED", "ONTOLOGY_ANNOTATION_MODIFIED", "ONTOLOGY_ANNOTATION_DELETED",
        "IMPORT_ADDED", "IMPORT_REMOVED",
        "GCI_ADDED", "GCI_REMOVED",
      ]);
      if (!METADATA_EVENTS.has(edit.type)) {
        const editUserId = (edit as any).userId || (edit as any).user?.id || (edit as any).user;
        const currentUserId = user?.userId;
        if (editUserId && currentUserId && editUserId === currentUserId) {
          console.log("[Dashboard] ⏭️ Skipping refresh - edit was made by current user");
          return;
        }
      }

      switch (edit.type) {
        case "CLASS_ADDED":
          console.log("[Dashboard] 📚 Class added by another user, refreshing hierarchy");
          if ((edit as any).parent) {
            const parentId = (edit as any).parent;
            console.log(`[Dashboard] Refreshing children of parent: ${parentId}`);
            loadChildren(parentId);
          } else {
            refreshClassHierarchy();
          }
          break;

        case "CLASS_DELETED":
          console.log("[Dashboard] 🗑️ Class deleted by remote user, removing from tree then refreshing");
          {
            const deletedId =
              (edit as any).nodeId ||
              (edit as any).iri ||
              (edit as any).id ||
              (edit as any).metadata?.iri ||
              "";
            if (deletedId) {
              const idSet = new Set<string>([String(deletedId)]);
              const removeNodesRecursively = (nodes: TreeNode[]): TreeNode[] =>
                nodes
                  .filter((node) => !idSet.has(node.id))
                  .map((node) =>
                    node.children ? { ...node, children: removeNodesRecursively(node.children) } : node,
                  );
              setClassHierarchy((prev) => removeNodesRecursively(prev));
              setSelectedItem((prev) => (prev && idSet.has(prev.id) ? null : prev));
              setHierarchyAnnotationValues((prev) => {
                const m = new Map(prev);
                idSet.forEach((id) => m.delete(id));
                return m;
              });
              idSet.forEach((id) => fetchedAnnotationIrisRef.current.delete(id));
            }
            lastClassHierarchyRefreshAt.current = 0;
            refreshClassHierarchy();
          }
          break;

        case "CLASS_MODIFIED":
        case "CLASS_RENAMED":
          console.log("[Dashboard] ✏️ Class modified/renamed:", edit);
          const classId = (edit as any).nodeId || (edit as any).iri || (edit as any).id;
          if (classId) {
            console.log(`[Dashboard] Fetching details for modified class: ${classId}`);
            const userId = readerUserId(user);
            const userParam = userId ? `&userId=${encodeURIComponent(userId)}` : '';
            setTimeout(() => {
              apiClient
                .get(withDraftScope(`/api/ontology/classes/details/${projectId}?classIri=${encodeURIComponent(classId)}${userParam}&_=${Date.now()}`))
                .then((response) => {
                  const details = response?.data?.data || response?.data || response;
                  if (!details || typeof details !== "object" || details.success) {
                    console.warn("[Dashboard] Unexpected class details response shape:", details);
                    return;
                  }
                  const merged = {
                    ...selectedItem,
                    ...details,
                    id: details.id || details.iri || classId,
                  };
                  console.log("[Dashboard] Received updated class data:", merged);
                  updateItemInState(merged);
                  console.log("[Dashboard] ✅ Class updated in state");
                })
                .catch((error) => console.error("[Dashboard] Failed to refresh class details:", error));
            }, 200);
          } else {
            console.warn("[Dashboard] No class ID in edit event, falling back to full refresh");
            refreshClassHierarchy();
          }
          break;

        case "ANNOTATION_ADDED":
        case "ANNOTATION_MODIFIED":
        case "ANNOTATION_DELETED":
          console.log("[Dashboard] 📝 Refreshing annotation due to annotation edit:", edit);

          setTimeout(() => {
            if (selectedItem) {
              const entityId = selectedItem.id || (selectedItem as any).iri;
              const editSubject = (edit as any).subject || (edit as any).iri || (edit as any).id;

              if (editSubject && editSubject !== entityId) {
                console.log(
                  `[Dashboard] Edit subject (${editSubject}) does not match selected item (${entityId}), but refreshing anyway to be safe`,
                );
              }

              console.log(`[Dashboard] Refreshing selected item: ${entityId}`);

              let url: string;
              if (entitiesTab === "ObjectProperties" || entitiesTab === "DataProperties" || entitiesTab === "AnnotationProperties") {
                url = `/api/ontology/properties/detail/${projectId}?iri=${encodeURIComponent(entityId)}`;
              } else if (entitiesTab === "Individuals") {
                url = `/api/ontology/individuals/${projectId}?iri=${encodeURIComponent(entityId)}`;
              } else {
                url = `/api/ontology/classes/details/${projectId}?classIri=${encodeURIComponent(entityId)}`;
              }

              apiClient
                .get(withDraftScope(url))
                .then((response) => {
                  const newData = response.data || response;
                  if (!newData.id && newData.iri) {
                    newData.id = newData.iri;
                  }

                  console.log("[Dashboard] Received updated entity data:", newData);
                  updateItemInState({ ...selectedItem, ...newData });
                  console.log("[Dashboard] ✅ Selected item refreshed with new annotations");
                })
                .catch((error) => console.error("[Dashboard] Failed to refresh selected item:", error));
            } else {
              console.log("[Dashboard] No item selected, skipping annotation refresh");
            }
          }, 200);
          break;

        case "PROPERTY_ADDED":
        case "PROPERTY_MODIFIED":
        case "PROPERTY_DELETED":
          console.log("[Dashboard] 🔗 Refreshing all properties due to property edit");
          refreshProperties();
          handleRefreshAnnotationProperties();
          break;

        case "INDIVIDUAL_ADDED":
        case "INDIVIDUAL_MODIFIED":
        case "INDIVIDUAL_DELETED":
          console.log("[Dashboard] 👤 Refreshing individuals due to individual edit");
          apiClient
            .get(withDraftScope(`/api/ontology/individuals/${projectId}?limit=10000`))
            .then((response) => {
              setIndividuals(response.data || []);
              console.log("[Dashboard] ✅ Individuals refreshed");
            })
            .catch((error) => console.error("[Dashboard] Failed to refresh individuals:", error));
          break;

        case "SPARQL_UPDATE":
          console.log("[Dashboard] 📊 SPARQL update detected, refreshing all data");
          showNotification(`${(edit as any).username || "Someone"} executed a SPARQL update. Refreshing...`, "info");
          fetchData(projectId, false);
          break;

        case "ROLLBACK":
        case "CHANGE_SET_APPLIED":
          fetchData(projectId, false);
          break;

        case "PROJECT_SAVED":
          console.log("[Dashboard] 💾 Project saved by another user");
          showNotification(
            `${(edit as any).username || "Someone"} saved the project with ${(edit as any).appliedChanges || 0} changes`,
            "info",
          );
          fetchData(projectId, false);
          break;

        case "DISJOINT_ADDED":
        case "DISJOINT_REMOVED":
          console.log("[Dashboard] 🔗 Disjoint axiom changed, refreshing class hierarchy");
          refreshClassHierarchy();
          break;

        case "LOGICAL_AXIOMS_REMOVED":
          refreshClassHierarchy();
          void refreshProperties();
          break;

        case "EQUIVALENT_ADDED":
        case "EQUIVALENT_REMOVED":
          console.log("[Dashboard] ⚖️ Equivalent class axiom changed, refreshing selected item:", edit);
          if (selectedItem && selectedItem.id === (edit as any).nodeId) {
            console.log("[Dashboard] Refreshing selected class details for equivalent axiom change");
            setTimeout(() => {
              apiClient
                .get(withDraftScope(`/api/ontology/classes/details/${projectId}?classIri=${encodeURIComponent(selectedItem.id)}`))
                .then((response) => {
                  const details = response?.data?.data || response?.data || response;
                  console.log("[Dashboard] ✅ Class details refreshed with equivalent axioms:", details);
                  updateItemInState({
                    ...selectedItem,
                    equivalentClassesAxioms: details.equivalentClassesAxioms || [],
                  });
                })
                .catch((error) => console.error("[Dashboard] Failed to refresh class details:", error));
            }, 1000);
          }
          break;

        case "SUBCLASS_ADDED":
        case "SUBCLASS_REMOVED":
          console.log("[Dashboard] ⬆️ Subclass axiom changed, refreshing selected item:", edit);
          if (selectedItem && selectedItem.id === (edit as any).nodeId) {
            console.log("[Dashboard] Refreshing selected class details for subclass axiom change");
            setTimeout(() => {
              apiClient
                .get(withDraftScope(`/api/ontology/classes/details/${projectId}?classIri=${encodeURIComponent(selectedItem.id)}`))
                .then((response) => {
                  const details = response?.data?.data || response?.data || response;
                  console.log("[Dashboard] ✅ Class details refreshed with subclass axioms:", details);
                  updateItemInState({
                    ...selectedItem,
                    subClassOfAxioms: details.subClassOfAxioms || [],
                  });
                  refreshClassHierarchy();
                })
                .catch((error) => console.error("[Dashboard] Failed to refresh class details:", error));
            }, 1000);
          } else {
            refreshClassHierarchy();
          }
          break;

        case "IMPORT_ADDED":
        case "IMPORT_REMOVED":
          console.log("[Dashboard] 📦 Import changed by remote user, refreshing imports");
          refreshOntologyImports();
          break;

        case "ONTOLOGY_ANNOTATION_ADDED":
        case "ONTOLOGY_ANNOTATION_MODIFIED":
        case "ONTOLOGY_ANNOTATION_DELETED":
          console.log("[Dashboard] 📝 Ontology annotation changed by remote user, refreshing");
          refreshOntologyAnnotations();
          break;

        case "SWRL_RULE_ADDED":
        case "SWRL_RULE_MODIFIED":
        case "SWRL_RULE_DELETED":
          console.log("[Dashboard] 📏 SWRL rule changed by remote user, notifying SWRL plugin");
          showNotification(
            `${(edit as any).username || "Someone"} ${edit.type === "SWRL_RULE_ADDED" ? "added" : edit.type === "SWRL_RULE_MODIFIED" ? "modified" : "deleted"
            } a SWRL rule`,
            "info",
          );
          window.dispatchEvent(new CustomEvent("swrlRulesUpdated", { detail: { projectId, editType: edit.type } }));
          break;

        case "GCI_ADDED":
        case "GCI_REMOVED":
          console.log("[Dashboard] 🔢 GCI changed by remote user, refreshing GCIs");
          apiClient
            .get(withDraftScope(`/api/ontology/metadata/${projectId}/gci`))
            .then((response) => {
              const raw = response?.data?.data || response?.data?.axioms || response?.axioms || response?.data || response;
              const gcis = Array.isArray(raw)
                ? raw.map((axiom: any) => ({
                  value: axiom.value,
                  subClass: axiom.subClass || axiom.definition || "",
                  superClass: axiom.superClass || axiom.superClassIri || "",
                  definition: axiom.subClass || axiom.definition || "",
                  superClassIri: axiom.superClass || axiom.superClassIri || "",
                  subExpression: axiom.subClass || axiom.subExpression || "",
                  type: axiom.type,
                }))
                : [];
              setGeneralClassAxioms(gcis);
              console.log("[Dashboard] ✅ GCIs refreshed");
            })
            .catch((error) => console.error("[Dashboard] Failed to refresh GCIs:", error));
          break;

        default:
          console.log("[Dashboard] 🔄 Generic remote edit, refreshing metadata");
          apiClient
            .get(`/api/ontology/metadata/${projectId}?userId=${encodeURIComponent(resolveMutationActor(user?.userId, user?.username).userId)}${isDraftScopeActive() ? "&draft=true" : ""}`)
            .then((response) => {
              setMetadata(response.data);
              console.log("[Dashboard] ✅ Metadata refreshed");
            })
            .catch((error) => console.error("[Dashboard] Failed to refresh metadata:", error));
      }

      if (collaborationPanelRef.current) {
        console.log("[Dashboard] 🔄 Refreshing collaboration panel changes");
        collaborationPanelRef.current.refreshChanges();
      }
    };

    window.addEventListener("remoteEditReceived", handleRemoteEdit as EventListener);
    console.log("[Dashboard] 🎧 Registered listener for remote edits");

    return () => {
      window.removeEventListener("remoteEditReceived", handleRemoteEdit as EventListener);
      console.log("[Dashboard] 🎧 Unregistered listener for remote edits");
    };
  }, [projectId, selectedItem, entitiesTab]);

  const fetchEntityListWithWarmup = useCallback(
    async (endpoint: string, listField: string): Promise<any[] | null> => {
      if (!projectId) return null;
      if (isDesktop()) {
        await waitForDesktopOwlApiReady(projectId);
      } else {
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      const res = await getOntologyListWithRetry<any>(withDraftScope(endpoint));
      if (res === null) return null;
      return Array.isArray(res?.data) ? res.data : Array.isArray(res?.[listField]) ? res[listField] : [];
    },
    [projectId],
  );

  const handleRefreshAnnotationProperties = useCallback(async (): Promise<AnnotationProperty[]> => {
    if (!projectId) return [];
    const rawProperties = await fetchEntityListWithWarmup(
      `/api/ontology/annotation-properties/${encodeProjectId(projectId)}`,
      "annotationProperties",
    );
    if (rawProperties === null) {
      console.warn("[Dashboard] Annotation properties still warming after retries — keeping current list");
      return [];
    }
    const merged = mergeAnnotationProperties(rawProperties.map(mapAnnotationProperty));
    setAnnotationProperties(merged);
    setAnnotationPropertyHierarchy(buildAnnotationPropertyHierarchy(merged));
    return merged;
  }, [projectId, fetchEntityListWithWarmup]);

  const handleRefreshIndividuals = useCallback(async () => {
    if (!projectId) return;
    const individuals = await fetchEntityListWithWarmup(
      `/api/ontology/individuals/${encodeProjectId(projectId)}?limit=10000`,
      "individuals",
    );
    if (individuals === null) {
      console.warn("[Dashboard] Individuals still warming after retries — keeping current list");
      return;
    }
    setIndividuals(individuals);
  }, [projectId, fetchEntityListWithWarmup]);

  const handleRefreshDatatypes = useCallback(async () => {
    if (!projectId) return;
    const datatypes = await fetchEntityListWithWarmup(
      `/api/ontology/datatypes/${encodeProjectId(projectId)}`,
      "datatypes",
    );
    if (datatypes === null) {
      console.warn("[Dashboard] Datatypes still warming after retries — keeping current list");
      return;
    }
    setDatatypes(datatypes);
  }, [projectId, fetchEntityListWithWarmup]);

  const scheduleRollbackRefresh = useLastCallTimer();

  useEffect(() => {
    const handleRollback = (event: Event) => {
      const customEvent = event as CustomEvent;
      const detail = customEvent.detail;
      console.log("[Dashboard] 🔄 Rollback event received:", detail);

      if (!projectId || detail?.projectId !== projectId) {
        return;
      }

      try {
        window.dispatchEvent(new CustomEvent("ontology:mutated", { detail: { projectId, ops: ["rollback"] } }));
      } catch {
      }

      void loadClassInstancesRef.current();

      const rollbackUser = String(detail.username || "Someone").split("@")[0];
      const oldValue = detail.oldValue;
      const newValue = detail.newValue;
      handleRefreshIndividuals();
      handleRefreshAnnotationProperties();
      handleRefreshDatatypes();
      codeViewDirtyRef.current = true;
      silentRefreshMetadata();

      let message = `${rollbackUser} ${detail.direction === "REDO" ? "redid" : detail.direction === "UNDO" ? "undid" : "rolled back"} change${detail.originalAuthor ? ` by ${String(detail.originalAuthor).split("@")[0]}` : ""}`;
      if (oldValue && newValue) {
        message += ` (from "${oldValue}" back to "${newValue}")`;
      } else if (newValue) {
        message += ` (restored to "${newValue}")`;
      }
      message += ". Refreshing data...";

      showNotification(message, "info");

      if (isBulkChangeIri(detail?.entityIRI)) {
        refreshAfterBulkWriteRef.current("rollback");
        return;
      }

      const isAddedRollback = detail.action && detail.action.toLowerCase() === "added";

      if (isAddedRollback) {
        console.log("[Dashboard] 🗑️ Rollback of added change - removing entity from UI:", detail.entityIRI);

        if (selectedItem?.id === detail.entityIRI) {
          setSelectedItem(null);
        }

        if (entitiesTab === "Classes" || detail.changeType?.toLowerCase().includes("class")) {
          setClassHierarchy((prevHierarchy) => {
            const removeNodeFromTree = (nodes: TreeNode[]): TreeNode[] => {
              return nodes
                .filter((node) => node.id !== detail.entityIRI)
                .map((node) => ({
                  ...node,
                  children: node.children ? removeNodeFromTree(node.children) : [],
                }));
            };
            return removeNodeFromTree(prevHierarchy);
          });
        }

        if (detail.changeType?.toLowerCase().includes("objectproperty")) {
          setObjectProperties((prev) => prev.filter((p) => p.id !== detail.entityIRI));
        } else if (detail.changeType?.toLowerCase().includes("dataproperty")) {
          setDataProperties((prev) => prev.filter((p) => p.id !== detail.entityIRI));
        } else if (detail.changeType?.toLowerCase().includes("annotationproperty")) {
          setAnnotationProperties((prev) => prev.filter((p) => p.id !== detail.entityIRI));
        }

        if (detail.changeType?.toLowerCase().includes("individual")) {
          setIndividuals((prev) => prev.filter((i) => i.id !== detail.entityIRI));
        }

        return;
      }

      scheduleRollbackRefresh(() => {
        if (detail?.source !== "AI") {
          refreshAfterBulkWriteRef.current("rollback");
          return;
        }
        if (detail?.entityIRI) {
          console.log("[Dashboard] 🔄 Refreshing entity details after rollback for:", detail.entityIRI);
          console.log("[Dashboard] 🔄 Entity type from event:", detail.entityType, "Current tab:", entitiesTab);

          const entityType = detail.entityType ? detail.entityType.toLowerCase() : "";
          let apiEndpoint = "";

          if (entitiesTab === "Classes" || entityType.includes("class") || entityType.includes("annotation")) {
            apiEndpoint = `/api/ontology/classes/details/${projectId}?classIri=${encodeURIComponent(detail.entityIRI)}`;
          } else if (
            entitiesTab === "ObjectProperties" ||
            entityType.includes("objectproperty") ||
            entityType.includes("object_property")
          ) {
            apiEndpoint = `/api/ontology/${projectId}/object-properties/${encodeURIComponent(detail.entityIRI)}`;
          } else if (
            entitiesTab === "DataProperties" ||
            entityType.includes("dataproperty") ||
            entityType.includes("data_property")
          ) {
            apiEndpoint = `/api/ontology/${projectId}/data-properties/${encodeURIComponent(detail.entityIRI)}`;
          } else if (entitiesTab === "AnnotationProperties") {
            apiEndpoint = `/api/ontology/${projectId}/annotation-properties/${encodeURIComponent(detail.entityIRI)}`;
          } else if (entitiesTab === "Individuals" || entityType.includes("individual")) {
            apiEndpoint = `/api/ontology/${projectId}/individuals/${encodeURIComponent(detail.entityIRI)}`;
          } else {
            console.log("[Dashboard] 🔄 No specific tab match, using current entitiesTab:", entitiesTab);
            apiEndpoint = `/api/ontology/classes/details/${projectId}?classIri=${encodeURIComponent(detail.entityIRI)}`;
          }

          if (apiEndpoint) {
            apiClient
              .get(withDraftScope(apiEndpoint))
              .then((response) => {
                const newData = response.data || response;
                if (!newData.id && newData.iri) {
                  newData.id = newData.iri;
                }
                console.log("[Dashboard] ✅ Refreshed entity after rollback:", newData);
                console.log("[Dashboard] 📝 Updated label:", newData.label);

                updateItemInState(newData, false);

                if (selectedItem?.id === detail.entityIRI) {
                  setSelectedItem(newData);
                  if (!isEditingFormField(document.activeElement)) {
                    setEntityDetailsRefreshKey((key) => key + 1);
                  }
                }

                const isAnnotationChange = entityType.includes("annotation") || (oldValue && newValue);

                if (isAnnotationChange && (entitiesTab === "Classes" || entityType.includes("class"))) {
                  console.log("[Dashboard] 📝 Soft refresh: updating class node annotations in place");
                  setClassHierarchy((prevHierarchy) => {
                    const updateNodeInTree = (nodes: TreeNode[]): TreeNode[] => {
                      return nodes.map((node) => {
                        if (node.id === detail.entityIRI) {
                          return { ...node, annotations: newData.annotations || node.annotations };
                        }
                        if (node.children && node.children.length > 0) {
                          return { ...node, children: updateNodeInTree(node.children) };
                        }
                        return node;
                      });
                    };
                    return updateNodeInTree(prevHierarchy);
                  });
                } else {
                  if (entitiesTab === "Classes" || entityType.includes("class")) {
                    refreshClassHierarchy();
                  } else if (
                    entitiesTab === "ObjectProperties" ||
                    entitiesTab === "DataProperties" ||
                    entitiesTab === "AnnotationProperties"
                  ) {
                    refreshProperties();
                  } else if (entitiesTab === "Individuals") {
                    if (projectId) fetchData(projectId, false);
                  }
                }
              })
              .catch((error) => {
                console.error("[Dashboard] Failed to refresh entity after rollback:", error);
                console.log("[Dashboard] Attempting full data refresh after rollback error");
                if (projectId) fetchData(projectId, false);
              });
          } else {
            console.log("[Dashboard] No API endpoint matched, doing full refresh");
            if (projectId) fetchData(projectId, false);
          }
        } else if (detail?.source !== "AI") {
          refreshAfterBulkWriteRef.current("rollback");
        }
      }, ROLLBACK_REFRESH_DELAY_MS);
    };

    window.addEventListener("ontologyRollback", handleRollback as EventListener);
    console.log("[Dashboard] 🎧 Registered listener for rollback events");

    return () => {
      window.removeEventListener("ontologyRollback", handleRollback as EventListener);
    };
  }, [
    projectId,
    selectedItem,
    entitiesTab,
    handleRefreshIndividuals,
    handleRefreshAnnotationProperties,
    handleRefreshDatatypes,
  ]);

  useEffect(() => {
    const handleFileShared = (event: CustomEvent) => {
      console.log("[Dashboard] 📨 File shared event received:", event.detail);
      const notification = event.detail;

      showToast(
        `${notification.sharedByUsername} shared "${notification.fileName}" with you (${notification.permission} access)`,
        "info",
      );

      if (projectId) {
        console.log("[Dashboard] Refreshing data after file share...");
        setTimeout(() => {
          fetchData(projectId, false);
        }, 500);
      }
    };

    window.addEventListener("fileShared", handleFileShared as EventListener);
    console.log("[Dashboard] 🎧 Registered listener for file share events");

    return () => {
      window.removeEventListener("fileShared", handleFileShared as EventListener);
    };
  }, [projectId]);

  useEffect(() => {
    const handleReconnection = (event: Event) => {
      console.log("[Dashboard] 🔄 Collaboration reconnected, refreshing data...");
      if (projectId) {
        showNotification("Reconnected! Refreshing data...", "info");
        setTimeout(() => {
          fetchData(projectId, false);
        }, 500);
      }
    };

    window.addEventListener("collaborationReconnected", handleReconnection as EventListener);

    return () => {
      window.removeEventListener("collaborationReconnected", handleReconnection as EventListener);
    };
  }, [projectId]);

  useEffect(() => {
    if (typeof window !== "undefined" && !window.vscode) {
      notificationService.requestPermission();
    }
  }, []);

  useEffect(() => {
    return notificationService.onToast((options) => {
      collaboration.addNotification({
        type: options.type,
        message: `${options.title}: ${options.message}`,
        userId: "system",
        username: "System",
        userColor: "#6366f1",
        timestamp: Date.now(),
        durationMs: options.duration,
      });
    });
  }, [collaboration.addNotification]);

  useEffect(() => {
    const loadInstalledPlugins = async () => {
      try {
        pluginLoader.loadFromStorage();
        pluginLoader.ensureDefaultBuiltInPlugins();
        const installed = pluginLoader.getInstalledPlugins();

        const pluginIds = installed.map((p) => p.id);
        setInstalledPlugins(new Set(pluginIds));

        const pluginToTabMap: Record<string, string> = {
          "swrl-editor-plugin": "SWRL",
          "graph-view-plugin": "Graph",
          "fuzzy-ontology-plugin": "Fuzzy",
          "change-assistant-plugin": "Changes",
          "sparql-query-plugin": "SPARQL",
          "reasoner-plugin": "Reasoner",
          "spreadsheet-import-plugin": "SpreadsheetImport",
        };

        const tabsToShow = pluginIds.map((id) => pluginToTabMap[id]).filter(Boolean);

        if (tabsToShow.length > 0) {
          setVisibleMainTabs((prev) => {
            const newTabs = [...prev];
            tabsToShow.forEach((tab) => {
              if (!newTabs.includes(tab)) {
                newTabs.push(tab);
              }
            });
            return newTabs;
          });
        }

        const loadPluginPromises = installed.map(async (plugin) => {
          try {
            setPluginLoadingStates((prev) => ({ ...prev, [plugin.id]: { loading: true, error: null } }));

            await pluginLoader.loadPlugin(plugin.id);
            console.log(`[Dashboard] Auto-loaded plugin: ${plugin.id}`);

            setPluginLoadingStates((prev) => ({ ...prev, [plugin.id]: { loading: false, error: null } }));
            setInstalledPlugins((prev) => new Set([...prev]));
          } catch (error) {
            console.warn(`[Dashboard] Failed to auto-load plugin ${plugin.id}:`, error);
            setPluginLoadingStates((prev) => ({
              ...prev,
              [plugin.id]: { loading: false, error: error instanceof Error ? error.message : "Failed to load plugin" },
            }));
          }
        });

        await Promise.all(loadPluginPromises);
        console.log(`[Dashboard] All plugins loaded in parallel`);
      } catch (error) {
        console.error("[Dashboard] Failed to load installed plugins:", error);
      }
    };

    loadInstalledPlugins();
  }, [projectId]);



  const toggleNode = useCallback(
    async (nodeId: string) => {
      if (expandedNodes.includes(nodeId)) {
        setExpandedNodes((prev) => prev.filter((id) => id !== nodeId));
      } else {
        const findNode = (nodes: TreeNode[], id: string): TreeNode | null => {
          for (const node of nodes) {
            if (node.id === id) return node;
            if (node.children) {
              const found = findNode(node.children, id);
              if (found) return found;
            }
          }
          return null;
        };
        const inferredClasses: TreeNode[] =
          inferredClassHierarchy.length > 0
            ? inferredClassHierarchy
            : Array.isArray(reasonerResults?.classHierarchyTree)
              ? reasonerResults.classHierarchyTree
              : Array.isArray(reasonerResults?.classHierarchy)
                ? reasonerResults.classHierarchy
                : [];
        const currentHierarchy =
          mainTab === "IndividualsByClass"
            ? hierarchyViewModes.Classes === "inferred"
              ? inferredClasses
              : classHierarchy
            : entitiesTab === "Classes"
              ? currentHierarchyViewMode === "inferred"
                ? inferredClasses
                : classHierarchy
              : entitiesTab === "ObjectProperties"
                ? hierarchyViewModes.ObjectProperties === "inferred"
                  ? inferredObjectPropertyHierarchy
                  : objectPropertyHierarchy
                : hierarchyViewModes.DataProperties === "inferred"
                  ? inferredDataPropertyHierarchy
                  : dataPropertyHierarchy;

        let node = findNode(currentHierarchy as TreeNode[], nodeId);
        const isClassNodeFromDialog = !node && currentHierarchy !== classHierarchy
          ? findNode(classHierarchy, nodeId)
          : null;

        setExpandedNodes((prev) => {
          if (prev.includes(nodeId)) return prev;
          return [...prev, nodeId];
        });

        if (isClassNodeFromDialog) {
          const classNode = isClassNodeFromDialog;
          if (classNode.hasChildren && (!classNode.children || classNode.children.length === 0)) {
            setLoadingNodes((prev) => new Set([...prev, nodeId]));
            try {
              await loadChildren(nodeId);
            } catch (err: any) {
              console.warn(`[toggleNode] Failed to load class children for ${nodeId}:`, err);
            } finally {
              setLoadingNodes((prev) => { const n = new Set(prev); n.delete(nodeId); return n; });
            }
          }
        } else if (node && node.hasChildren && (!node.children || node.children.length === 0)) {
          if (entitiesTab === "Classes" || mainTab === "IndividualsByClass") {
            setLoadingNodes((prev) => new Set([...prev, nodeId]));
            const spinnerTimeout = setTimeout(() => {
              setLoadingNodes((prev) => { const n = new Set(prev); n.delete(nodeId); return n; });
            }, 30000);
            try {
              const shouldLoadInferredClassChildren =
                mainTab === "IndividualsByClass"
                  ? hierarchyViewModes.Classes === "inferred"
                  : currentHierarchyViewMode === "inferred";
              if (shouldLoadInferredClassChildren) {
                await loadInferredChildren(nodeId);
              } else {
                await loadChildren(nodeId);
              }
            } catch (err: any) {
              console.warn(`[toggleNode] Failed to load children for ${nodeId}:`, err);
            } finally {
              clearTimeout(spinnerTimeout);
              setLoadingNodes((prev) => { const n = new Set(prev); n.delete(nodeId); return n; });
            }
          }
        }
      }
    },
    [
      expandedNodes,
      classHierarchy,
      inferredClassHierarchy,
      reasonerResults,
      objectPropertyHierarchy,
      dataPropertyHierarchy,
      inferredObjectPropertyHierarchy,
      inferredDataPropertyHierarchy,
      hierarchyViewModes,
      loadChildren,
      loadInferredChildren,
      entitiesTab,
      currentHierarchyViewMode,
      mainTab,
    ],
  );

  useEffect(() => {
    (window as any).toggleNode = toggleNode;
    return () => {
      if ((window as any).toggleNode === toggleNode) {
        delete (window as any).toggleNode;
      }
    };
  }, [toggleNode]);

  const handleLoadMoreTopLevel = useCallback(async () => {
    if (isLoadingMoreTopLevel || !projectId) return;
    setIsLoadingMoreTopLevel(true);
    try {
      const encoded = encodeURIComponent(projectId);
      const currentLoaded = classHierarchy[0]?.children?.filter(
        (c) => c.id !== "__load_more_top_level__"
      ).length ?? 0;
      const loadMoreUserId = resolveMutationActor(user?.userId, user?.username).userId;
      const loadMoreDraftScopeParam = isDraftScopeActive() ? "&draft=true" : "";
      const res: any = await apiClient.get(
        `/api/ontology/classes/top-level/${encoded}?limit=5000&offset=${currentLoaded}&userId=${encodeURIComponent(loadMoreUserId)}${loadMoreDraftScopeParam}`
      );
      const data = res?.data ?? res;
      const newClasses: TreeNode[] = (Array.isArray(data?.classes) ? data.classes : []).map(
        (c: any) => ({ ...c, children: [], hasChildren: c.hasChildren !== false, annotations: c.annotations || {} })
      );
      const stillTruncated = !!(data?.truncated);
      setTopLevelTruncated(stillTruncated);
      setClassHierarchy((prev) => {
        if (!prev.length || prev[0].id !== "http://www.w3.org/2002/07/owl#Thing") return prev;
        const owlThing = prev[0];
        const existingChildren = (owlThing.children || []).filter(
          (c) => c.id !== "__load_more_top_level__"
        );
        const merged = [...existingChildren, ...newClasses];
        if (stillTruncated) {
          merged.push({
            id: "__load_more_top_level__",
            label: "Load more classes…",
            children: [],
            hasChildren: false,
            annotations: {},
          });
        }
        return [{ ...owlThing, children: merged }];
      });
    } catch (e) {
      console.error("[Dashboard] loadMoreTopLevel failed:", e);
    } finally {
      setIsLoadingMoreTopLevel(false);
    }
  }, [isLoadingMoreTopLevel, projectId, classHierarchy, user]);

  const updateDraftCount = useCallback(async () => {
    if (!projectId) return;
    try {
      const effectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;
      console.log("[Dashboard] Updating draft count for project:", projectId, "user:", effectiveUserId);
      const stats = await draftTrackingService.getDraftStats(projectId, effectiveUserId);
      console.log("[Dashboard] Draft stats received:", stats);
      setDraftCount(stats.unappliedDrafts);
      setHasUnsavedChanges(await hasUnsavedWork(projectId, stats.unappliedDrafts));
    } catch (error) {
      console.error("[Dashboard] Failed to update draft count:", error);
    }
  }, [projectId, user?.userId, user?.email]);

  useEffect(() => {
    if (!projectId) return undefined;
    const onPrChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ projectId?: string; ops?: string[] }>).detail;
      if (detail?.projectId !== projectId || !detail.ops?.some((op) => op === "draftPrReverted" || op === "draftPrReapplied")) return;
      refreshOpenPRCount();
      void updateDraftCount();
      fetchData(projectId, false, undefined, true);
      window.dispatchEvent(new CustomEvent("ontologyChangesSaved", { detail: { projectId } }));
    };
    window.addEventListener("ontology:mutated", onPrChanged);
    return () => window.removeEventListener("ontology:mutated", onPrChanged);
  }, [projectId, refreshOpenPRCount, updateDraftCount, fetchData]);

  const silentRefreshMetadata = useCallback(async () => {
    if (!projectId) return;
    const requestId = ++metadataRequestSeqRef.current;
    try {
      const metaUserId = resolveMutationActor(user?.userId, user?.username).userId;
      const metaDraftScopeParam = isDraftScopeActive() ? "&draft=true" : "";
      const res = await apiClient.get<any>(`/api/ontology/metadata/${encodeProjectId(projectId)}?userId=${encodeURIComponent(metaUserId)}${metaDraftScopeParam}`);
      void refreshPrefixes();
      if (requestId !== metadataRequestSeqRef.current) return;
      const data = res?.data || res;
      if (data) {
        setMetadata((prev) => prev ? {
          ...prev,
          ...data,
          classCount: data.classCount || data.counts?.classes || prev.classCount,
          objectPropertyCount: data.objectPropertyCount || data.counts?.objectProperties || prev.objectPropertyCount,
          dataPropertyCount: data.dataPropertyCount || data.counts?.dataProperties || prev.dataPropertyCount,
          individualCount: data.individualCount || data.counts?.individuals || prev.individualCount,
          annotationPropertyCount: data.annotationPropertyCount || data.counts?.annotationProperties || prev.annotationPropertyCount,
        } : prev);
      }
    } catch (err) {
      console.debug("[Dashboard] Silent metadata refresh failed:", err);
    }
  }, [projectId, user]);
  silentRefreshMetadataRef.current = silentRefreshMetadata;

  const markAsUnsaved = useCallback(() => {
    console.log("[DEBUG] markAsUnsaved called");
    codeViewDirtyRef.current = true;
    if (projectId) {
      invalidateReasonerSnapshots({ projectId });
    }
    if (!isLiveWriteMode()) {
      setHasUnsavedChanges(true);
      setTimeout(() => updateDraftCount(), 1500);
    }
    if (metadataRefreshTimerRef.current) clearTimeout(metadataRefreshTimerRef.current);
    metadataRefreshTimerRef.current = setTimeout(() => silentRefreshMetadata(), 1500);
    if (conflictCheckTimerRef.current) clearTimeout(conflictCheckTimerRef.current);
    setPublishConflictStatus('checking');
    conflictCheckTimerRef.current = setTimeout(async () => {
      if (!projectId) { setPublishConflictStatus('idle'); return; }
      const effectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;
      try {
        const preview = await draftTrackingService.getPublishPreview(projectId, effectiveUserId);
        const hasConflicts = Array.isArray((preview as any).conflicts) && (preview as any).conflicts.length > 0;
        setPublishConflictStatus(hasConflicts ? 'conflict' : 'clean');
      } catch {
        setPublishConflictStatus('idle');
      }
    }, 3000);

    if (isReasonerSynced && isReasonerRunning && projectId) {
      console.log("[DEBUG] Auto-sync: Re-running reasoner after ontology change");
      autoSyncReasonerAbortRef.current?.abort();
      autoSyncReasonerRequestRef.current = { runId: reasonerRunIdRef.current, projectId };
      autoSyncSettleRef.current?.noteEdit();
    }
  }, [updateDraftCount, isReasonerSynced, isReasonerRunning, projectId, user]);
  useUnsavedOnHeaderWrite(projectId, markAsUnsaved);
  useUnsavedFromWorkingCopy(projectId, setHasUnsavedChanges);

  const handleSave = useCallback(async (options?: {
    force?: boolean;
    merge?: boolean;
    resolutions?: Record<string, { action: string }>;
  }) => {
    const forcePublish = options?.force ?? false;
    const mergePublish = options?.merge ?? false;
    const mergeResolutions = options?.resolutions;
    console.log("[DEBUG] handleSave called", { forcePublish, mergePublish });
    if (!projectId || isSaving) return;

    if (isDesktop()) {
      setIsSaving(true);
      try {
        const resp: any = await apiClient.post(`/api/desktop/save/${encodeURIComponent(projectId)}`);
        const d = resp?.data || resp;
        setHasUnsavedChanges(false);
        setDraftCount(0);
        if (d?.saved) {
          void fetchCodeViewContent(codeViewFormat, false, true);
          window.dispatchEvent(new CustomEvent("ontologyChangesSaved", { detail: { projectId } }));
        }
        notificationService.success(
          "Saved",
          d?.saved ? "Your changes were saved." : "Nothing to save — already up to date.",
        );
      } catch (err) {
        notificationService.error("Save Failed", err instanceof Error ? err.message : "Could not save changes.");
      } finally {
        setIsSaving(false);
      }
      return;
    }

    const effectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;

    const performSave = async (force: boolean, merge: boolean, resolutions?: Record<string, { action: string }>) => {
      setIsSaving(true);
      console.log("[Dashboard] 💾 Saving changes to backend...");

      syncService.notifyLocalSave(projectId);

      const startTime = Date.now();
      const params = new URLSearchParams({
        userId: effectiveUserId,
        username: user?.username || "Anonymous",
      });
      if (force) params.set("force", "true");
      if (merge) params.set("merge", "true");
      const saveUrl = `/api/ontology/save/${projectId}?${params.toString()}`;
      console.log("[Dashboard] 📤 Save URL:", saveUrl);
      const response = await apiClient.post(saveUrl, merge && resolutions ? resolutions : undefined);
      const duration = Date.now() - startTime;

      console.log(`[Dashboard] Save response received after ${duration}ms:`, response);

      const data = response.data || response;

      if (data && data.success) {
        setHasUnsavedChanges(false);
        setDraftCount(0);
        setPublishConflictStatus('idle');

        notificationService.success(
          "Saved to Database",
          `${data.appliedDrafts || 0} change${(data.appliedDrafts || 0) !== 1 ? "s" : ""} saved${merge ? " with three-way merge" : ""}.`,
        );

        await fetchData(projectId, false, undefined, true);
        announceMutationApplied(projectId, [{ type: "draftPublish" }], undefined, false);
        void fetchCodeViewContent(codeViewFormat, false, true);
        collaborationPanelRef.current?.refreshChanges();
      } else {
        const errorMsg = (data && data.error) || "Save failed - no response from server";
        throw new Error(errorMsg);
      }
    };

    try {
      await performSave(forcePublish, mergePublish, mergeResolutions);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.data) {
        const conflictType = error.data.conflictType as string | undefined;
        const conflicts = (error.data.conflicts as Array<Record<string, string>>) || [];
        const mainChanged = Boolean(error.data.mainChangedSinceDraft);

        let message = "";
        if (conflictType === "IRI_OVERLAP" && conflicts.length > 0) {
          message = `${conflicts.length} ${conflicts.length === 1 ? "entity was" : "entities were"} changed by someone else since you started your draft. Review each conflict below and choose how to resolve it.`;
        } else if (conflictType === "MAIN_CHANGED" || mainChanged) {
          message = "The shared ontology was updated while you were editing. Review the changes below and choose how to resolve each conflict.";
        } else {
          message = (error.data.message as string | undefined) || (error.data.error as string | undefined) || error.message || "Your draft conflicts with changes on the shared ontology.";
        }

        setConflictResolutions({});
        setPublishConflictDialog({
          isOpen: true,
          title: conflictType === "IRI_OVERLAP" ? "Merge conflicts" : "Shared ontology changed",
          message,
          conflicts: conflicts.map((c) => ({
            entityIRI: c.entityIRI || "",
            entityLabel: c.entityLabel,
            changedBy: c.changedBy,
            yourAxioms: c.yourAxioms,
            mainAxioms: c.mainAxioms,
          })),
          onForce: () => {
            setPublishConflictDialog((prev) => ({ ...prev, isOpen: false }));
            void handleSave({ force: true });
          },
        });
        return;
      }

      console.error("[Dashboard] Save failed with error:", error);
      const errorMessage = error instanceof Error ? error.message : "Could not save changes. Please try again.";
      notificationService.error("Save Failed", errorMessage);
    } finally {
      setIsSaving(false);
    }
  }, [projectId, isSaving, user?.userId, user?.username]);

  useEffect(() => {
    if (isDesktop()) {
      (window as any).__ONTOCODE_PROJECT_ID__ = projectId || null;
    }
  }, [projectId]);

  const handleSwitchFile = useCallback(
    (newProjectId: string) => {
      const switchFile = async () => {
        console.log("[Dashboard] 🔄 Switching to file:", newProjectId);
        console.log("[Dashboard] 🧹 Clearing current state for:", projectId);

        setClassHierarchy([]);
        setObjectProperties([]);
        setDataProperties([]);
        setAnnotationProperties([]);
        setIndividuals([]);
        setDatatypes([]);
        setMetadata(null);
        setSelectedItem(null);
        setSearchQuery("");
        setActiveFileId(null);
        setActiveFileName(null);
        setHasUnsavedChanges(false);
        setDraftCount(0);

        setProjectId(newProjectId);
        hasUserSelectedFileRef.current = true;
        setHasUserSelectedFile(true);

        if (fetchAbortControllerRef.current) {
          fetchAbortControllerRef.current.abort();
          fetchAbortControllerRef.current = null;
        }

        if (window.vscode) {
          setShowLoadingChoice(true);
          setLoadingProjectName(newProjectId);
          window.vscode.postMessage({
            type: "fileLoaded",
            projectId: newProjectId,
          });
        } else {
          console.log("[Dashboard] 🌐 Browser mode - loading file via fetchData:", newProjectId);
          setIsInitialLoading(true);
          fetchData(newProjectId, true);
        }

        console.log("[Dashboard] ✅ State cleared, loading new file:", newProjectId);
      };

      if (!hasUnsavedChanges || draftCount === 0) {
        console.log("[Dashboard] No unsaved changes, switching directly");
        switchFile();
        return;
      }

      setUnsavedChangesDialog({
        isOpen: true,
        onLeave: () => {
          setUnsavedChangesDialog((prev) => ({ ...prev, isOpen: false }));
          switchFile();
        },
      });
    },
    [
      hasUnsavedChanges,
      draftCount,
      projectId,
      fetchData,
      setProjectId,
      setIsInitialLoading,
      setShowLoadingChoice,
      setLoadingProjectName,
    ],
  );

  const handleBackToProjects = useCallback(() => {
    if (!onBackToProjects) return;

    if (!hasUnsavedChanges || draftCount === 0) {
      onBackToProjects();
      return;
    }

    setUnsavedChangesDialog({
      isOpen: true,
      onLeave: () => {
        setUnsavedChangesDialog((prev) => ({ ...prev, isOpen: false }));
        onBackToProjects();
      },
    });
  }, [onBackToProjects, hasUnsavedChanges, draftCount]);

  useEffect(() => {
    if (!hasUnsavedChanges || draftCount === 0) return;

    const handlePopState = () => {
      window.history.pushState(null, "", window.location.href);
      setUnsavedChangesDialog({
        isOpen: true,
        onLeave: () => {
          setUnsavedChangesDialog((prev) => ({ ...prev, isOpen: false }));
          window.history.go(-2);
        },
      });
    };

    window.history.pushState(null, "", window.location.href);
    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [hasUnsavedChanges, draftCount]);

  const handleLoadProjectFile = useCallback(
    async (fileId: string, fileName: string) => {
      if (!initialProjectId) {
        console.error("[Dashboard] Cannot load project file without parent project ID");
        return;
      }

      if (fileLoadingRef.current && lastLoadedFileRef.current === fileId) {
        console.log("[Dashboard] Skipping duplicate handleLoadProjectFile call for:", fileId);
        return;
      }

      runPluginUpdateCheck();

      const ontologyProjectIdCheck = `${initialProjectId}--${fileId}`;
      if (projectId === ontologyProjectIdCheck && classHierarchy.length > 0) {
        console.log("[Dashboard] ✅ File already loaded, skipping re-fetch:", fileId);
        setActiveFileId(fileId);
        setActiveFileName(fileName);
        if (onFileSelected && isMountedRef.current) onFileSelected(fileId, fileName);
        return;
      }

      try {
        const loadFilePerfStart = Date.now();
        console.log(
          `[Dashboard] [PERF] ⏱️ handleLoadProjectFile started at ${new Date().toISOString()} for file: ${fileName} (${fileId})`,
        );
        console.log("[Dashboard] 📂 Loading file from project:", fileId, fileName);

        lastLoadedFileRef.current = fileId;
        fileLoadingRef.current = true;

        const ontologyProjectId = `${initialProjectId}--${fileId}`;

        setActiveFileId(fileId);
        setActiveFileName(fileName);
        if (onFileSelected && isMountedRef.current) onFileSelected(fileId, fileName);

        setProjectId(ontologyProjectId);
        setLoadingProjectName(fileName);
        setIsHierarchyLoading(true);
        setIsMetadataLoading(true);
        setIsPropertiesLoading(true);
        setIsIndividualsLoading(true);
        setIsAnnotationPropertiesLoading(true);
        setIsDatatypesLoading(true);
        setLoadingStatusMessage(`Loading ${fileName}…`);

        try {
          const graphCheck = await apiClient.get<{
            success: boolean;
            exists: boolean;
            graphSize?: number;
          }>(
            `/api/ontology/${encodeProjectId(ontologyProjectId)}/graphdb/check?fileName=${encodeURIComponent(fileName)}&fileId=${encodeURIComponent(fileId)}`,
          );

          if (graphCheck?.exists && (graphCheck.graphSize ?? 0) > 0) {
            console.log(
              `[Dashboard] [PERF] GraphDB cache check: ${Date.now() - loadFilePerfStart}ms (HIT: ${graphCheck.graphSize} triples)`,
            );
            console.log(`[Dashboard] ⚡ File already in GraphDB (${graphCheck.graphSize} triples), loading directly`);
            if (showFileLoadingToasts()) notificationService.info("Loading", `Loading ${fileName} from cache...`);
            await fetchData(ontologyProjectId, false, initialProjectId, true);
            setShowLoadingChoice(false);
            setShowQueueStatus(false);
            setQueuePosition(undefined);
            setTotalInQueue(undefined);
            setEstimatedWaitTimeMs(undefined);
            setShowProjectSelector(false);
            setIsInitialLoading(false);
            return;
          }
        } catch (checkErr) {
          console.warn("[Dashboard] GraphDB check failed, falling back to full upload:", checkErr);
          console.log(`[Dashboard] [PERF] GraphDB cache check: ${Date.now() - loadFilePerfStart}ms (MISS/ERROR)`);
        }

        if (isViewOnlyMember) {
          notificationService.error("Not Available", isProjectViewerRole ? "This file hasn't been opened in the editor yet. Ask the project owner to open it once, then you can view it." : "This file hasn't been opened in the editor yet. On a free or expired workspace plan only the workspace owner can open new files. Ask the workspace owner to open it once, or to renew the plan.");
          setIsInitialLoading(false);
          setIsHierarchyLoading(false);
          setIsMetadataLoading(false);
          setIsPropertiesLoading(false);
          setIsIndividualsLoading(false);
          setIsAnnotationPropertiesLoading(false);
          setIsDatatypesLoading(false);
          return;
        }

        if (showFileLoadingToasts()) notificationService.info("Loading File", `Loading ${fileName}...`);

        console.log("[Dashboard] 🔄 Resetting state for new file...");
        setClassHierarchy([]);
        setObjectProperties([]);
        setDataProperties([]);
        setAnnotationProperties([]);
        setIndividuals([]);
        setDatatypes([]);
        setMetadata(null);
        setSelectedItem(null);
        setExpandedNodes(["http://www.w3.org/2002/07/owl#Thing"]);
        setSearchQuery("");
        setHasUnsavedChanges(false);
        setDraftCount(0);

        setProjectId(ontologyProjectId);
        pendingImportProjectIdRef.current = ontologyProjectId;
        setPendingImportProjectId(ontologyProjectId);
        directEditorLoadRequestedRef.current = true;

        const importResult = await apiClient.post<{
          success: boolean;
          projectId: string;
          filename: string;
          message: string;
        }>(
          `/api/ontology/upload-by-file-ref/${encodeProjectId(ontologyProjectId)}`,
          null,
          {
            params: {
              fileId,
              parentProjectId: initialProjectId,
              workspaceId: user?.workspaceId || "",
              importMode,
              partition: partitionStrategy,
              action: "replace",
            },
          },
        );

        if (!importResult?.success) {
          throw new Error(importResult?.message || "Failed to trigger server-side import");
        }

        console.log(
          `[Dashboard] [PERF] Server-side import dispatched: ${Date.now() - loadFilePerfStart}ms`,
        );

        if ((importResult as any)?.status === "ALREADY_LOADED") {
          console.log("[Dashboard] ✅ Desktop cache hit (ALREADY_LOADED) — fetching data directly");
          pendingImportProjectIdRef.current = null;
          setPendingImportProjectId(null);
          setInImportQueue(false);
          setIsInitialLoading(false);
          await fetchData(ontologyProjectId, false, initialProjectId, true);
          return;
        }

        console.log("[Dashboard] ✅ Server-side import triggered via uploadByFileRef");
        console.log("[Dashboard] Pending import project:", ontologyProjectId);

        const poll = (window as any).electronAPI?.pollImportStatus;
        if (isDesktop() && poll) poll(ontologyProjectId);

        setIsExpectingFileReady(true);
        if (showFileLoadingToasts()) notificationService.info("Loading", `Loading ${fileName}...`);
      } catch (error: any) {
        console.error("[Dashboard] ❌ Failed to load project file:", error);
        notificationService.error("Load Failed", error?.message || "Failed to load file");
        setShowLoadingChoice(false);
        setIsExpectingFileReady(false);
      } finally {
        setTimeout(() => {
          fileLoadingRef.current = false;
        }, 1000);
      }
    },
    [initialProjectId, resolveUserEmail, user?.workspaceId, importMode, partitionStrategy, fetchData],
  );

  const handleCreatePropertyFromDialog = useCallback(() => {
    setEntitiesTab("ObjectProperties");
    setSelectedItem(null);
    setAddPropertyType("root");
    setPropertyParentLabel("owl:topObjectProperty");
    setAddPropertyDialogOpen(true);
    setIsClassExpressionDialogOpen(false);
  }, []);

  useEffect(() => {
    if (projectId) {
      const draftKey = userScopedKey(`draft_${projectId}`);
      const savedDraft = localStorage.getItem(draftKey);
      if (savedDraft) {
        try {
          const draft = JSON.parse(savedDraft);
          const age = Date.now() - draft.timestamp;
          if (age < 24 * 60 * 60 * 1000) {
            console.log("[Dashboard] Found draft, restoring...", draft);
            setHasUnsavedChanges(true);
          } else {
            localStorage.removeItem(draftKey);
          }
        } catch (e) {
          console.error("[Dashboard] Failed to parse draft:", e);
          localStorage.removeItem(draftKey);
        }
      }
    }
  }, [projectId]);


  const handleAddAnnotation = useCallback(async () => {
    if (!projectId) return;
    setAddAnnotationDialogOpen(true);
  }, [projectId]);

  const updateActiveOntologyAnnotations = useCallback((updater: (annotations: any[]) => any[]) => {
    setMetadata((prev) => {
      if (!prev) {
        return prev;
      }

      const currentAnnotations = Array.isArray((prev as any).annotations) ? [...(prev as any).annotations] : [];

      const nextAnnotations = updater(currentAnnotations);
      return {
        ...(prev as any),
        annotations: nextAnnotations,
      } as OntologyMetadata;
    });
  }, []);
  const refreshAnnotationPropertiesUntilVisible = useCallback(
    async (isVisible: (props: AnnotationProperty[]) => boolean, maxAttempts = 6, delayMs = 500) => {
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const merged = await handleRefreshAnnotationProperties();
        if (isVisible(merged)) return;
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
      console.warn("[Dashboard] Annotation property change still not visible after retries");
    },
    [handleRefreshAnnotationProperties],
  );

  const handleDialogCreateAnnotationProperty = useCallback(
    async (iri: string, label: string) => {
      if (!projectId) return;
      await ontologyMutationService.createAnnotationProperty(
        projectId,
        iri,
        label,
        undefined,
        user?.email,
        user?.username,
      );
      await handleRefreshAnnotationProperties();
    },
    [projectId, user?.email, user?.username, handleRefreshAnnotationProperties],
  );

  const handleAnnotationDialogAdd = useCallback(
    async (propertyIri: string, value: string, datatype?: string, lang?: string) => {
      if (!projectId) return;

      const isEntityAnnotation = mainTab !== "ActiveOntology" && !!selectedItem;

      try {
        if (isEntityAnnotation && selectedItem) {
          markAsUnsaved();

          await ontologyMutationService.addAnnotation(
            projectId,
            selectedItem.id,
            propertyIri,
            value,
            user?.email || "anonymous",
            user?.username || "Anonymous",
            lang,
            datatype,
          );

          const updatedAnnotations = { ...selectedItem.annotations, [propertyIri]: value };
          const updatedItem: SelectableItem = { ...selectedItem, annotations: updatedAnnotations };
          if (propertyIri === "http://www.w3.org/2000/01/rdf-schema#label" || propertyIri === "rdfs:label") {
            updatedItem.label = value;
          }
          updateItemInState(updatedItem);
          void fetchCodeViewContent(codeViewFormat, false, true);
        } else {
          markAsUnsaved();

          updateActiveOntologyAnnotations((current) => [
            ...current,
            {
              property: propertyIri,
              value,
              language: lang || undefined,
              datatype,
            },
          ]);

          await apiClient.post(withDraftScope(`/api/ontology/metadata/${projectId}/annotations`), {
            propertyIri,
            value,
            language: lang,
            datatype,
            ...draftBodyFields(),
          });

          await refreshOntologyAnnotations();
          void fetchCodeViewContent(codeViewFormat, false, true);
        }

        showNotification("Annotation added successfully!", "info");
      } catch (error) {
        console.error("Failed to add annotation:", error);
        if (!isEntityAnnotation) {
          await refreshOntologyAnnotations();
        }
        showNotification("Failed to add annotation. See console for details.", "error");
      }
    },
    [
      selectedItem,
      updateItemInState,
      projectId,
      user,
      mainTab,
      updateActiveOntologyAnnotations,
      refreshOntologyAnnotations,
    ],
  );

  const handleEditAnnotation = useCallback(
    async (propertyIri: string, currentValue: string, literal?: AnnotationLiteral) => {
      if (!projectId) return;

      setEditAnnotationData({
        propertyIri,
        originalPropertyIri: propertyIri,
        currentValue,
        entityId: mainTab !== "ActiveOntology" && selectedItem ? selectedItem.id : "ONTOLOGY",
        ...(literal && { language: literal.language || "", datatype: literalDatatype(literal) }),
      });
      setEditAnnotationDialogOpen(true);
    },
    [selectedItem, projectId, mainTab],
  );

  const handleAnnotationDialogEdit = useCallback(
    async (
      propertyIri: string,
      oldValue: string,
      newValue: string,
      datatype?: string,
      lang?: string,
      originalPropertyIri?: string,
      oldLang?: string,
      oldDatatype?: string,
    ) => {
      console.log("[Dashboard] handleAnnotationDialogEdit called with:", propertyIri, oldValue, newValue);
      if (!projectId) return;

      const isEntityAnnotation = mainTab !== "ActiveOntology" && !!selectedItem;
      const targetPropertyIri = originalPropertyIri || propertyIri;

      try {
        if (isEntityAnnotation && selectedItem) {
          const oldLiteral = oldLang === undefined ? undefined
            : { property: targetPropertyIri, value: oldValue, ...literalMutationFields({ language: oldLang, datatype: oldDatatype }) };
          if (oldLiteral && !sameLanguage(oldLang, lang)) {
            await ontologyMutationService.replaceAnnotation(projectId, selectedItem.id, oldLiteral,
              { property: propertyIri, value: newValue, language: lang, datatype },
              user?.email || "anonymous", user?.username || "Anonymous");
          } else {
            await ontologyMutationService.updateAnnotation(
              projectId,
              selectedItem.id,
              propertyIri,
              newValue,
              user?.email || "anonymous",
              user?.username || "Anonymous",
              oldValue,
              lang,
              datatype,
            );
          }

          const updatedAnnotations = { ...selectedItem.annotations, [propertyIri]: newValue };
          const literals = annotationLiteralsOf(selectedItem);
          const updatedItem = {
            ...selectedItem,
            annotations: updatedAnnotations,
            ...(literals && oldLiteral && {
              annotationLiterals: replaceLiteral(literals, oldLiteral, { property: propertyIri, value: newValue, language: lang, datatype }),
            }),
          } as SelectableItem;
          if (propertyIri === "http://www.w3.org/2000/01/rdf-schema#label" || propertyIri === "rdfs:label") {
            updatedItem.label = newValue;
          }
          updateItemInState(updatedItem);
          markAsUnsaved();
        } else {
          updateActiveOntologyAnnotations((current) => {
            const matchIndex = current.findIndex((annotation: any) => {
              if (!annotation) {
                return false;
              }

              const matchesProperty = annotation.property === targetPropertyIri;
              const existingValue = annotation.value?.toString?.() ?? annotation.value;
              const matchesValue = existingValue === oldValue;
              const matchesLanguage = (annotation.language || "") === (oldLang || "");
              const matchesDatatype = (annotation.datatype || "") === (oldDatatype || "");
              return matchesProperty && matchesValue && matchesLanguage && matchesDatatype;
            });

            const nextValue = {
              ...(matchIndex >= 0 ? current[matchIndex] : {}),
              property: propertyIri,
              value: newValue,
              language: lang || undefined,
              datatype,
            };

            if (matchIndex >= 0) {
              current[matchIndex] = nextValue;
            } else {
              current.push(nextValue);
            }

            return current;
          });

          await apiClient.put(withDraftScope(`/api/ontology/metadata/${projectId}/annotations`), {
            propertyIri,
            originalPropertyIri: originalPropertyIri || propertyIri,
            oldValue,
            newValue,
            language: lang,
            datatype,
            ...draftBodyFields(),
          });

          await refreshOntologyAnnotations();
        }

        showNotification("Annotation updated successfully!", "info");
      } catch (error) {
        console.error("Failed to update annotation:", error);
        if (!isEntityAnnotation) {
          await refreshOntologyAnnotations();
        }
        showNotification((error as any)?.reason === "nothingChanged" ? "Nothing was changed" : "Failed to update annotation. See console for details.", "error");
      }
    },
    [
      selectedItem,
      updateItemInState,
      projectId,
      user,
      mainTab,
      updateActiveOntologyAnnotations,
      refreshOntologyAnnotations,
    ],
  );

  const handleSaveOntologyIRIs = useCallback(
    async (ontologyIri: string, versionIri: string) => {
      if (!projectId) return;

      const normalizedOntologyIri = ontologyIri.trim();
      const normalizedVersionIri = versionIri.trim();
      const absoluteIriPattern = /^https?:\/\/.+/i;

      if (!absoluteIriPattern.test(normalizedOntologyIri)) {
        showNotification("Ontology IRI must be an absolute http(s) URL.", "error");
        throw new Error("Invalid ontology IRI");
      }
      if (normalizedVersionIri && !absoluteIriPattern.test(normalizedVersionIri)) {
        showNotification("Version IRI must be an absolute http(s) URL when provided.", "error");
        throw new Error("Invalid version IRI");
      }

      try {
        const response = await apiClient.put<{ success?: boolean; error?: string; updatedImports?: UpdatedImport[]; skippedImports?: SkippedImport[] }>(
          withDraftScope(`/api/ontology/metadata/${projectId}/iri`),
          { ontologyIri: normalizedOntologyIri, versionIri: normalizedVersionIri, ...draftBodyFields() },
        );
        if (response?.success === false) {
          throw new Error(response.error || "Failed to update ontology IRIs.");
        }

        setMetadata((prev) => ({
          ...(prev || {}),
          ontologyIRI: normalizedOntologyIri,
          versionIRI: normalizedVersionIri || undefined,
        }));

        const metadataRes = await apiClient.get(withDraftScope(`/api/ontology/metadata/${projectId}`));
        const metadataData = extractResponseData(metadataRes);
        if (metadataData && typeof metadataData === "object") {
          setMetadata((prev) => ({ ...(prev || {}), ...metadataData }));
        }

        showNotification("Ontology IRIs updated successfully!", "info");
        const updatedNote = formatUpdatedImports(response?.updatedImports);
        if (updatedNote) showNotification(updatedNote, "info");
        const skippedWarning = formatSkippedImports(response?.skippedImports);
        if (skippedWarning) showNotification(skippedWarning, "warning");
      } catch (error) {
        console.error("Failed to update ontology IRIs:", error);
        showNotification("Failed to update ontology IRIs.", "error");
        throw error;
      }
    },
    [projectId],
  );

  const handleSaveGCI = useCallback(
    async (subClass: string, superClass: string) => {
      if (!projectId) return;
      try {
        const gciActorId = resolveMutationActor(user?.userId, user?.username).userId;
        const gciDraft = ontologyMutationService.resolveUseDraft();
        if (editGCIData) {
          await apiClient.put(withDraftScope(`/api/ontology/metadata/${projectId}/gci/${editGCIData.index}`), {
            subClass,
            superClass,
            oldValue: editGCIData.value,
            draft: gciDraft,
            userId: gciActorId,
          });
        } else {
          await apiClient.post(withDraftScope(`/api/ontology/metadata/${projectId}/gci`), {
            subClass, superClass, draft: gciDraft, userId: gciActorId,
          });
        }

        const gciRes = await apiClient.get(withDraftScope(`/api/ontology/metadata/${projectId}/gci`));
        const gciData = Array.isArray(gciRes?.data)
          ? gciRes.data
          : Array.isArray(gciRes?.axioms)
            ? gciRes.axioms
            : Array.isArray(gciRes)
              ? gciRes
              : [];
        setGeneralClassAxioms(gciData);

        showNotification(editGCIData ? "GCI updated successfully!" : "GCI added successfully!", "info");
        setEditGCIData(null);
      } catch (error) {
        console.error("Failed to save GCI:", error);
        showNotification("Failed to save GCI.", "error");
      }
    },
    [projectId, editGCIData, user],
  );

  const handleDeleteGCI = useCallback(
    async (axiom: any, index: number) => {
      if (!projectId) return;

      setConfirmDialog({
        isOpen: true,
        title: "Delete GCI",
        message: `Are you sure you want to delete this General Class Axiom?`,
        onConfirm: async () => {
          try {
            await apiClient.delete(`/api/ontology/metadata/${projectId}/gci`, {
              value: axiom.id || axiom.value,
              draft: ontologyMutationService.resolveUseDraft(),
              userId: resolveMutationActor(user?.userId, user?.username).userId,
            });

            const gciRes = await apiClient.get(withDraftScope(`/api/ontology/metadata/${projectId}/gci`));
            const gciData = Array.isArray(gciRes?.data)
              ? gciRes.data
              : Array.isArray(gciRes?.axioms)
                ? gciRes.axioms
                : Array.isArray(gciRes)
                  ? gciRes
                  : [];
            setGeneralClassAxioms(gciData);

            showNotification("GCI deleted successfully!", "info");
          } catch (error) {
            console.error("Failed to delete GCI:", error);
            showNotification("Failed to delete GCI.", "error");
          }
        },
      });
    },
    [projectId, user],
  );

  const handleDeleteAnnotation = useCallback(
    async (key: string, explicitValue?: string, literal?: AnnotationLiteral) => {
      if (!selectedItem || !selectedItem.annotations || !projectId) return;

      const raw = selectedItem.annotations[key];
      const value = explicitValue ?? (Array.isArray(raw) ? raw[0] : raw);
      const exact = literalMutationFields(literal);

      setConfirmDialog({
        isOpen: true,
        title: "Delete Annotation",
        message: `Are you sure you want to delete this annotation value?`,
        onConfirm: async () => {
          try {
            await ontologyMutationService.deleteAnnotation(
              projectId,
              selectedItem.id,
              key,
              value,
              user?.email || "anonymous",
              user?.username || "Anonymous",
              exact.language,
              exact.datatype,
            );

            const remainingAnnotations = { ...selectedItem.annotations } as Record<string, string | string[]>;
            if (Array.isArray(raw)) {
              const nextValues = literal ? raw.filter((_, i) => i !== raw.indexOf(value)) : raw.filter((v) => v !== value);
              if (nextValues.length > 0) {
                remainingAnnotations[key] = nextValues;
              } else {
                delete remainingAnnotations[key];
              }
            } else {
              delete remainingAnnotations[key];
            }
            let updatedLabel = selectedItem.label;
            if (key === "http://www.w3.org/2000/01/rdf-schema#label") {
              const remaining = remainingAnnotations[key];
              updatedLabel = Array.isArray(remaining) && remaining.length > 0
                ? remaining[0]
                : typeof remaining === "string"
                  ? remaining
                  : selectedItem.id.split(/[#/]/).pop() ?? selectedItem.id;
            }
            const updatedItem = {
              ...selectedItem,
              label: updatedLabel,
              annotations: remainingAnnotations as Record<string, string>,
              ...(literal && { annotationLiterals: withoutLiteral(annotationLiteralsOf(selectedItem), literal) }),
            } as SelectableItem;
            updateItemInState(updatedItem);
            if (key === hierarchyAnnotationPropIri) {
              setHierarchyAnnotationValues((prev) => {
                const next = new Map(prev);
                next.delete(selectedItem.id);
                return next;
              });
              fetchedAnnotationIrisRef.current.delete(selectedItem.id);
            }
            markAsUnsaved();
            showNotification("Annotation deleted successfully!", "info");
          } catch (error) {
            console.error("Failed to delete annotation:", error);
            showNotification("Failed to delete annotation. See console for details.", "error");
          }
        },
      });
    },
    [selectedItem, updateItemInState, projectId, hierarchyAnnotationPropIri],
  );

  const refreshProperties = useCallback(async () => {
    if (!projectId) return;

    try {
      console.log("[refreshProperties] Starting property refresh...");
      if (isDesktop()) {
        await waitForDesktopOwlApiReady(projectId);
      } else {
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      let propertiesRes = await apiClient.get<any>(withDraftScope(`/api/ontology/properties/${projectId}`));
      if (isOwlApiWarmingResponse(propertiesRes)) {
        await waitForDesktopOwlApiReady(projectId);
        propertiesRes = await apiClient.get<any>(withDraftScope(`/api/ontology/properties/${projectId}`));
      }

      const allProps = Array.isArray(propertiesRes?.data)
        ? propertiesRes.data
        : Array.isArray(propertiesRes?.properties)
          ? propertiesRes.properties
          : Array.isArray(propertiesRes)
            ? propertiesRes
            : [];

      console.log("[refreshProperties] Total properties fetched:", allProps.length);

      const opList = allProps.filter((p: any) => p.type === "ObjectProperty");
      console.log("[refreshProperties] Object properties:", opList.length);
      setObjectProperties((prev: Property[]) => {
        const prevMap = new Map(prev.map((p: Property) => [p.id, p]));
        return opList.map((freshProp: Property) => {
          const existing = prevMap.get(freshProp.id) as any;
          if (existing?._propertyDetailsLoaded) {
            return { ...existing, superProperties: freshProp.superProperties, label: freshProp.label || existing.label };
          }
          return freshProp;
        });
      });

      console.log("[Dashboard] ✅ Properties refreshed");
      const opMap = new Map<string, TreeNode>();
      opList.forEach((p: any) => {
        opMap.set(p.id, { ...p, children: [], hasChildren: false });
      });

      const topOpNode: TreeNode = {
        id: "http://www.w3.org/2002/07/owl#topObjectProperty",
        label: "owl:topObjectProperty",
        type: "ObjectProperty",
        children: [],
        hasChildren: false,
        annotations: {},
      };

      opList.forEach((p: any) => {
        const node = opMap.get(p.id)!;
        if (p.superProperties && p.superProperties.length > 0) {
          let added = false;
          p.superProperties.forEach((parentId: string) => {
            if (parentId === topOpNode.id) {
              topOpNode.children!.push(node);
              topOpNode.hasChildren = true;
              added = true;
            } else if (opMap.has(parentId)) {
              const parentNode = opMap.get(parentId)!;
              parentNode.children!.push(node);
              parentNode.hasChildren = true;
              added = true;
            }
          });
          if (!added) {
            topOpNode.children!.push(node);
            topOpNode.hasChildren = true;
          }
        } else {
          topOpNode.children!.push(node);
          topOpNode.hasChildren = true;
        }
      });

      console.log(
        "[refreshProperties] Built object property hierarchy with",
        topOpNode.children?.length,
        "top-level properties",
      );
      setObjectPropertyHierarchy([{ ...topOpNode, children: [...(topOpNode.children || [])] }]);

      const dpList = allProps.filter((p: any) => p.type === "DatatypeProperty");
      console.log("[refreshProperties] Data properties:", dpList.length);
      setDataProperties((prev: Property[]) => {
        const prevMap = new Map(prev.map((p: Property) => [p.id, p]));
        return dpList.map((freshProp: Property) => {
          const existing = prevMap.get(freshProp.id) as any;
          if (existing?._propertyDetailsLoaded) {
            return { ...existing, superProperties: freshProp.superProperties, label: freshProp.label || existing.label };
          }
          return freshProp;
        });
      });

      const dpMap = new Map<string, TreeNode>();
      dpList.forEach((p: any) => {
        dpMap.set(p.id, { ...p, children: [], hasChildren: false });
      });

      const topDpNode: TreeNode = {
        id: "http://www.w3.org/2002/07/owl#topDataProperty",
        label: "owl:topDataProperty",
        type: "DatatypeProperty",
        children: [],
        hasChildren: false,
        annotations: {},
      };

      dpList.forEach((p: any) => {
        const node = dpMap.get(p.id)!;
        if (p.superProperties && p.superProperties.length > 0) {
          let added = false;
          p.superProperties.forEach((parentId: string) => {
            if (parentId === topDpNode.id) {
              topDpNode.children!.push(node);
              topDpNode.hasChildren = true;
              added = true;
            } else if (dpMap.has(parentId)) {
              const parentNode = dpMap.get(parentId)!;
              parentNode.children!.push(node);
              parentNode.hasChildren = true;
              added = true;
            }
          });
          if (!added) {
            topDpNode.children!.push(node);
            topDpNode.hasChildren = true;
          }
        } else {
          topDpNode.children!.push(node);
          topDpNode.hasChildren = true;
        }
      });

      console.log(
        "[refreshProperties] Built data property hierarchy with",
        topDpNode.children?.length,
        "top-level properties",
      );
      setDataPropertyHierarchy([{ ...topDpNode, children: [...(topDpNode.children || [])] }]);
      console.log("[refreshProperties] Property refresh complete");
    } catch (error) {
      console.error("Failed to refresh properties:", error);
    }
  }, [projectId]);
  useEffect(() => {
    if (!projectId || mainTab !== "Entities" || entitiesTab !== "ObjectProperties") return;
    if (hierarchyViewModes.ObjectProperties === "inferred") {
      if (inferredObjectPropertyHierarchy.length > 0) {
        console.log("[Dashboard] Inferred object property hierarchy already available, skipping API re-fetch (2nd effect)");
      } else {
        loadInferredObjectPropertyHierarchy();
      }
    } else {
      refreshProperties();
    }
  }, [
    projectId,
    mainTab,
    entitiesTab,
    hierarchyViewModes.ObjectProperties,
    loadInferredObjectPropertyHierarchy,
    refreshProperties,
  ]);

  useEffect(() => {
    if (!projectId || mainTab !== "Entities" || entitiesTab !== "DataProperties") return;
    if (hierarchyViewModes.DataProperties === "inferred") {
      if (inferredDataPropertyHierarchy.length > 0) {
        console.log("[Dashboard] Inferred data property hierarchy already available, skipping API re-fetch (2nd effect)");
      } else {
        loadInferredDataPropertyHierarchy();
      }
    } else {
      refreshProperties();
    }
  }, [
    projectId,
    mainTab,
    entitiesTab,
    hierarchyViewModes.DataProperties,
    loadInferredDataPropertyHierarchy,
    refreshProperties,
  ]);

  useEffect(() => {
    if (!isDesktop() || !projectId || mainTab !== "Entities") return;
    const sectionKey = entitiesTab;
    if (desktopDeferredSectionsLoadedRef.current.has(sectionKey)) return;

    const encodedProjectId = encodeURIComponent(projectId);
    const markLoaded = () => desktopDeferredSectionsLoadedRef.current.add(sectionKey);

    if (sectionKey === "ObjectProperties" || sectionKey === "DataProperties") {
      if (objectPropertyHierarchy.length > 0 || dataPropertyHierarchy.length > 0) {
        markLoaded();
        return;
      }
      setIsPropertiesLoading(true);
      refreshProperties()
        .finally(() => {
          markLoaded();
          setIsPropertiesLoading(false);
        });
      return;
    }

    if (sectionKey === "Individuals") {
      if (individuals.length > 0) {
        markLoaded();
        return;
      }
      setIsIndividualsLoading(true);
      apiClient
        .get<any>(withDraftScope(`/api/ontology/individuals/${encodedProjectId}?limit=10000`))
        .then((res) => {
          setIndividuals(
            Array.isArray(res?.data) ? res.data : Array.isArray(res?.individuals) ? res.individuals : [],
          );
        })
        .catch((e) => console.error("[Dashboard] Desktop individuals load failed:", e))
        .finally(() => {
          markLoaded();
          setIsIndividualsLoading(false);
        });
      return;
    }

    if (sectionKey === "AnnotationProperties") {
      if (annotationProperties.length > 0) {
        markLoaded();
        return;
      }
      setIsAnnotationPropertiesLoading(true);
      handleRefreshAnnotationProperties().finally(() => {
        markLoaded();
        setIsAnnotationPropertiesLoading(false);
      });
      return;
    }

    if (sectionKey === "Datatypes") {
      if (datatypes.length > 0) {
        markLoaded();
        return;
      }
      setIsDatatypesLoading(true);
      apiClient
        .get<any>(withDraftScope(`/api/ontology/datatypes/${encodedProjectId}`))
        .then((res) => {
          setDatatypes(Array.isArray(res?.data) ? res.data : Array.isArray(res?.datatypes) ? res.datatypes : []);
        })
        .catch((e) => console.error("[Dashboard] Desktop datatypes load failed:", e))
        .finally(() => {
          markLoaded();
          setIsDatatypesLoading(false);
        });
    }
  }, [
    projectId,
    mainTab,
    entitiesTab,
    individuals.length,
    annotationProperties.length,
    datatypes.length,
    objectPropertyHierarchy.length,
    dataPropertyHierarchy.length,
    refreshProperties,
    handleRefreshAnnotationProperties,
  ]);

  const flattenTree = useCallback((nodes: TreeNode[]): TreeNode[] => {
    return nodes.flatMap((n) => [n, ...(n.children ? flattenTree(n.children) : [])]);
  }, []);

  const codeAssistantLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    const addAll = (items: Array<{ id: string; label?: string }>) => {
      for (const item of items) {
        if (item.id && item.label) map.set(item.id, item.label);
      }
    };
    addAll(flattenTree(classHierarchy));
    addAll(objectProperties);
    addAll(dataProperties);
    addAll(annotationProperties);
    addAll(individuals);
    return map;
  }, [classHierarchy, objectProperties, dataProperties, annotationProperties, individuals, flattenTree]);

  const effectiveOntologyIri = metadata?.ontologyIRI || undefined;

  useEffect(() => {
    configureNewEntityAnnotations({ preferences, ontologyIri: effectiveOntologyIri, username: user?.username });
  }, [preferences, effectiveOntologyIri, user?.username]);

  const classExistingIris = useMemo(
    () => flattenTree(classHierarchy).map((n) => n.id),
    [flattenTree, classHierarchy],
  );
  const objectPropertyExistingIris = useMemo(
    () => flattenTree(objectPropertyHierarchy).map((n) => n.id),
    [flattenTree, objectPropertyHierarchy],
  );
  const dataPropertyExistingIris = useMemo(
    () => flattenTree(dataPropertyHierarchy).map((n) => n.id),
    [flattenTree, dataPropertyHierarchy],
  );
  const annotationPropertyExistingIris = useMemo(
    () => flattenTree(annotationPropertyHierarchy).map((n) => n.id),
    [flattenTree, annotationPropertyHierarchy],
  );
  const individualExistingIris = useMemo(() => individuals.map((i) => i.id), [individuals]);
  const datatypeExistingIris = useMemo(() => datatypes.map((d) => d.id), [datatypes]);

  const handleAddObjectProperty = useCallback(
    async (type: "subclass" | "sibling", parentId?: string, name?: string) => {
      if (!projectId) return;
      if (isViewOnlyMember) {
        showNotification(viewOnlyMessage, "error");
        return;
      }

      try {
        console.log("[handleAddObjectProperty] Creating property:", name, "type:", type, "parentId:", parentId);
        const newIri = buildEntityIri(effectiveOntologyIri, name || "NewObjectProperty", preferences);
        if (flattenTree(objectPropertyHierarchy).some((n) => n.id === newIri)) {
          showNotification(`An object property with IRI "${newIri}" already exists.`, "error");
          return;
        }

        let parentIri = "http://www.w3.org/2002/07/owl#topObjectProperty";

        if (parentId) {
          if (type === "subclass") {
            parentIri = parentId;
          } else if (type === "sibling") {
            const parent = findParentNode(objectPropertyHierarchy, parentId);
            if (parent) parentIri = parent.id;
          }
        }

        console.log("[handleAddObjectProperty] Creating with IRI:", newIri, "parent:", parentIri);
        await ontologyMutationService.createObjectProperty(
          projectId,
          newIri,
          name || "NewObjectProperty",
          parentIri,
          user?.email || "anonymous",
          user?.username || "Anonymous",
        );

        console.log("[handleAddObjectProperty] Property created, refreshing...");
        await new Promise((resolve) => setTimeout(resolve, 300));
        await refreshProperties();
        console.log("[handleAddObjectProperty] Refresh complete");
        showNotification(`Object property "${name}" created successfully!`);
      } catch (error) {
        console.error("Failed to create object property:", error);
        showNotification(serverReason(error, "Failed to create object property. See console for details."), "error");
        throw error;
      }
    },
    [projectId, effectiveOntologyIri, preferences, flattenTree, objectPropertyHierarchy, user, refreshProperties, showNotification],
  );

  const handleAddDataProperty = useCallback(
    async (type: "subclass" | "sibling", parentId?: string, name?: string) => {
      if (!projectId) return;
      if (isViewOnlyMember) {
        showNotification(viewOnlyMessage, "error");
        return;
      }

      try {
        console.log("[handleAddDataProperty] Creating property:", name, "type:", type, "parentId:", parentId);
        const newIri = buildEntityIri(effectiveOntologyIri, name || "NewDataProperty", preferences);
        if (flattenTree(dataPropertyHierarchy).some((n) => n.id === newIri)) {
          showNotification(`A data property with IRI "${newIri}" already exists.`, "error");
          return;
        }

        let parentIri = "http://www.w3.org/2002/07/owl#topDataProperty";

        if (parentId) {
          if (type === "subclass") {
            parentIri = parentId;
          } else if (type === "sibling") {
            const parent = findParentNode(dataPropertyHierarchy, parentId);
            if (parent) parentIri = parent.id;
          }
        }

        console.log("[handleAddDataProperty] Creating with IRI:", newIri, "parent:", parentIri);
        await ontologyMutationService.createDataProperty(
          projectId,
          newIri,
          name || "NewDataProperty",
          parentIri,
          user?.email || "anonymous",
          user?.username || "Anonymous",
        );

        console.log("[handleAddDataProperty] Property created, refreshing...");
        await new Promise((resolve) => setTimeout(resolve, 300));
        await refreshProperties();
        console.log("[handleAddDataProperty] Refresh complete");
        showNotification(`Data property "${name}" created successfully!`);
      } catch (error) {
        console.error("Failed to create data property:", error);
        showNotification(serverReason(error, "Failed to create data property. See console for details."), "error");
        throw error;
      }
    },
    [projectId, effectiveOntologyIri, preferences, flattenTree, dataPropertyHierarchy, user, refreshProperties, showNotification],
  );

  const handleAddClassInline = useCallback(
    async (type: "subclass" | "sibling", parentId?: string, name?: string) => {
      if (!projectId) return;
      if (isViewOnlyMember) {
        showNotification(viewOnlyMessage, "error");
        return;
      }

      try {
        console.log("[handleAddClassInline] Creating class:", name, "type:", type, "parentId:", parentId);
        const newIri = buildEntityIri(effectiveOntologyIri, name || "NewClass", preferences);
        if (flattenTree(classHierarchy).some((n) => n.id === newIri)) {
          showNotification(`A class with IRI "${newIri}" already exists.`, "error");
          return;
        }

        let parentIri = "http://www.w3.org/2002/07/owl#Thing";

        if (parentId) {
          if (type === "subclass") {
            parentIri = parentId;
          } else if (type === "sibling") {
            const parent = findParentNode(classHierarchy, parentId);
            if (parent) parentIri = parent.id;
          }
        }

        console.log("[handleAddClassInline] Creating with IRI:", newIri, "parent:", parentIri);
        await ontologyMutationService.createClass(
          projectId,
          newIri,
          labelForNewEntity(name || "NewClass"),
          parentIri,
          user?.email || "anonymous",
          user?.username || "Anonymous",
        );

        const newNode: TreeNode = {
          id: newIri,
          label: name || "NewClass",
          children: undefined,
          hasChildren: false,
          annotations: { "rdfs:label": name || "NewClass" },
        };

        setExpandedNodes((prev) => {
          if (parentIri && !prev.includes(parentIri)) {
            return [...prev, parentIri];
          }
          return prev;
        });

        setClassHierarchy((prev) => {
          const isOwlThingId = (id?: string) =>
            id === "http://www.w3.org/2002/07/owl#Thing" || id === "owl:Thing";
          let inserted = false;
          const addNodeRecursively = (nodes: TreeNode[]): TreeNode[] => {
            return nodes.map((node) => {
              if (
                type === "subclass" &&
                (node.id === parentIri || (isOwlThingId(parentIri) && isOwlThingId(node.id)))
              ) {
                inserted = true;
                const children = node.children ? [...node.children, newNode] : [newNode];
                return { ...node, children, hasChildren: true };
              }
              if (type === "sibling" && !parentId && isOwlThingId(node.id)) {
                inserted = true;
                const children = node.children ? [...node.children, newNode] : [newNode];
                return { ...node, children, hasChildren: true };
              }
              if (type === "sibling" && node.children?.some((child: TreeNode) => child.id === parentId)) {
                inserted = true;
                return { ...node, children: [...(node.children || []), newNode] };
              }
              if (node.children) {
                return { ...node, children: addNodeRecursively(node.children) };
              }
              return node;
            });
          };
          const updated = addNodeRecursively(prev);
          return inserted ? updated : [...prev, newNode];
        });

        markAsUnsaved();

        setExpandedNodes((prev) => (prev.includes(parentIri) ? prev : [...prev, parentIri]));

        await new Promise((resolve) => setTimeout(resolve, 300));

        await loadChildren(parentIri, [newNode], true);

        console.log("[handleAddClassInline] Refresh complete");
        showNotification(`Class "${name}" created successfully!`);
      } catch (error) {
        console.error("Failed to create class:", error);
        showNotification(serverReason(error, "Failed to create class. See console for details."), "error");
        throw error;
      }
    },
    [projectId, effectiveOntologyIri, preferences, flattenTree, classHierarchy, user, loadChildren, showNotification, expandedNodes, markAsUnsaved],
  );

  const handleAddItem = useCallback(
    async (type: "subclass" | "sibling" | "individual") => {
      if (!projectId) return;

      if (isProjectDraftEditorRole && syncMode !== 'private') {
        setShowProPromptType('draftRequired');
        return;
      }

      if (type === "individual") {
        setCreateIndividualModalOpen(true);
        return;
      }

      const activeEntitiesTab =
        mainTab === "IndividualsByClass" ? "Classes" : entitiesTab;
      const activeSelectedItem =
        mainTab === "IndividualsByClass" ? selectedClassForIndividuals : selectedItem;


      if (activeEntitiesTab === "ObjectProperties") {
        if (type === "subclass" && !activeSelectedItem) {
          showNotification(
            "Select an object property first to add a sub-property.",
            "warning",
          );
          return;
        }

        if (!activeSelectedItem) {
          setAddPropertyType("root");
          setPropertyParentLabel("owl:topObjectProperty");
          setAddPropertyDialogOpen(true);
          return;
        }

        if (type === "sibling") {
          const parent = findParentNode(objectPropertyHierarchy, activeSelectedItem.id);
          const isTopLevel =
            !parent || activeSelectedItem.id.includes("topObjectProperty") || activeSelectedItem.label === "owl:topObjectProperty";
          if (isTopLevel) {
            setAddPropertyType("root");
            setPropertyParentLabel("owl:topObjectProperty");
            setAddPropertyDialogOpen(true);
            return;
          }
        }

        const parentLabel =
          type === "subclass"
            ? activeSelectedItem.label
            : findParentNode(objectPropertyHierarchy, activeSelectedItem.id)?.label || "owl:topObjectProperty";

        setAddPropertyType(type === "subclass" ? "subproperty" : "sibling");
        setPropertyParentLabel(parentLabel);
        setAddPropertyDialogOpen(true);
        return;
      }

      if (activeEntitiesTab === "DataProperties") {
        if (type === "subclass" && !activeSelectedItem) {
          showNotification(
            "Select a data property first to add a sub-property.",
            "warning",
          );
          return;
        }

        if (!activeSelectedItem) {
          setAddPropertyType("root");
          setPropertyParentLabel("owl:topDataProperty");
          setAddPropertyDialogOpen(true);
          return;
        }

        if (type === "sibling") {
          const parent = findParentNode(dataPropertyHierarchy, activeSelectedItem.id);
          const isTopLevel =
            !parent || activeSelectedItem.id.includes("topDataProperty") || activeSelectedItem.label === "owl:topDataProperty";
          if (isTopLevel) {
            setAddPropertyType("root");
            setPropertyParentLabel("owl:topDataProperty");
            setAddPropertyDialogOpen(true);
            return;
          }
        }

        const parentLabel =
          type === "subclass"
            ? activeSelectedItem.label
            : findParentNode(dataPropertyHierarchy, activeSelectedItem.id)?.label || "owl:topDataProperty";

        setAddPropertyType(type === "subclass" ? "subproperty" : "sibling");
        setPropertyParentLabel(parentLabel);
        setAddPropertyDialogOpen(true);
        return;
      }

      if (activeEntitiesTab === "AnnotationProperties") {
        if (type === "subclass" && !activeSelectedItem) {
          showNotification(
            "Select an annotation property first to add a sub-property.",
            "warning",
          );
          return;
        }

        if (!activeSelectedItem) {
          setAddPropertyType("root");
          setPropertyParentLabel("Annotation Property");
          setAddPropertyDialogOpen(true);
          return;
        }

        const parentLabel =
          type === "subclass" ? activeSelectedItem.label : "Annotation Property";

        setAddPropertyType(type === "subclass" ? "subproperty" : "root");
        setPropertyParentLabel(parentLabel);
        setAddPropertyDialogOpen(true);
        return;
      }

      if (activeEntitiesTab === "Datatypes") {
        setAddDatatypeDialogOpen(true);
        return;
      }

      if (activeEntitiesTab !== "Classes") {
        showNotification("This action is available only for classes right now.", "warning");
        return;
      }

      if (type === "subclass" && !activeSelectedItem) {
        showNotification("Select a class first to add a subclass.", "warning");
        return;
      }

      if (!activeSelectedItem) {
        setAddClassType("subclass");
        setClassParentLabel("owl:Thing");
        setAddClassDialogOpen(true);
        return;
      }

      if (type === "sibling") {
        const parent = findParentNode(classHierarchy, activeSelectedItem.id);
        const isTopLevel = !parent || activeSelectedItem.id.includes("Thing") || activeSelectedItem.label === "owl:Thing";

        if (isTopLevel) {
          setAddClassType("subclass");
          setClassParentLabel("owl:Thing");
          setAddClassDialogOpen(true);
          return;
        }
      }

      const parentLabel = activeSelectedItem.label;

      setAddClassType(type);
      setClassParentLabel(parentLabel);
      setAddClassDialogOpen(true);
    },
    [projectId, mainTab, entitiesTab, selectedItem, selectedClassForIndividuals, showNotification, objectPropertyHierarchy, dataPropertyHierarchy, classHierarchy, isProjectDraftEditorRole, syncMode],
  );

  const handleCreateClass = useCallback(
    async (name: string, computedIri?: string) => {
      if (!projectId) return;

      const type = addClassType;

      try {
        const newIri = computedIri ?? buildEntityIri(effectiveOntologyIri, name);

        let parentIri = "http://www.w3.org/2002/07/owl#Thing";

        if (entitiesTab === "Classes") {
          if (type === "subclass" && selectedItem?.id) {
            parentIri = selectedItem.id;
          } else if (type === "sibling" && selectedItem?.id) {
              const findParent = (
                nodes: TreeNode[],
                targetId: string,
                parent: TreeNode | null = null,
              ): TreeNode | null => {
                for (const node of nodes) {
                  if (node.id === targetId) return parent;
                  if (node.children) {
                    const found = findParent(node.children, targetId, node);
                    if (found) return found;
                  }
                }
                return null;
              };
              const parent = findParent(classHierarchy, selectedItem.id);
              parentIri = parent?.id || "http://www.w3.org/2002/07/owl#Thing";
            }

          await ontologyMutationService.createClass(
            projectId,
            newIri,
            labelForNewEntity(name),
            parentIri,
            user?.email || "anonymous",
            user?.username || "Anonymous",
          );

          const newNode: TreeNode = {
            id: newIri,
            label: name,
            children: undefined,
            hasChildren: false,
            annotations: { "rdfs:label": name },
          };

          setExpandedNodes((prev) => {
            if (preferences.expandNewEntities && type === "subclass" && selectedItem?.id && !prev.includes(selectedItem.id)) {
              return [...prev, selectedItem.id];
            }
            return prev;
          });

          setClassHierarchy((prev) => {
            let inserted = false;
            const isOwlThingId = (id?: string) =>
              id === "http://www.w3.org/2002/07/owl#Thing" || id === "owl:Thing";
            const addNodeRecursively = (nodes: TreeNode[]): TreeNode[] => {
              return nodes.map((node) => {
                if (
                  type === "subclass" &&
                  (node.id === selectedItem?.id || (!selectedItem?.id && isOwlThingId(node.id)))
                ) {
                  inserted = true;
                  const children = node.children ? [...node.children, newNode] : [newNode];
                  return { ...node, children, hasChildren: true };
                }
                if (type === "sibling" && node.children?.some((child: TreeNode) => child.id === selectedItem?.id)) {
                  inserted = true;
                  return { ...node, children: [...(node.children || []), newNode] };
                }
                if (node.children) {
                  return { ...node, children: addNodeRecursively(node.children) };
                }
                return node;
              });
            };

            if (type === "sibling" && prev.some((node) => node.id === selectedItem?.id)) {
              return [...prev, newNode];
            }
            const updated = addNodeRecursively(prev);
            return inserted ? updated : [...prev, newNode];
          });
          markAsUnsaved();
          setMetadata((prev) => (prev ? { ...prev, classCount: (prev.classCount || 0) + 1 } : prev));

          if (type === "subclass") {
            await new Promise((resolve) => setTimeout(resolve, 300));
            await loadChildren(parentIri, [newNode], true);
          }
          if (preferences.selectAfterCreation) setSelectedItem(newNode);
        } else if (entitiesTab === "ObjectProperties") {
          parentIri = "http://www.w3.org/2002/07/owl#topObjectProperty";
          if (type === "subclass" && selectedItem?.id) {
            parentIri = selectedItem.id;
          } else if (type === "sibling" && selectedItem?.id) {
            const findParent = (nodes: any[], targetId: string, parent: any | null = null): any | null => {
              for (const node of nodes) {
                if (node.id === targetId) return parent;
                if (node.children) {
                  const found = findParent(node.children, targetId, node);
                  if (found) return found;
                }
              }
              return null;
            };
            const parent = findParent(objectPropertyHierarchy, selectedItem.id);
            parentIri = parent?.id || "http://www.w3.org/2002/07/owl#topObjectProperty";
          }

          await ontologyMutationService.createObjectProperty(
            projectId,
            newIri,
            name,
            parentIri,
            user?.email || "anonymous",
            user?.username || "Anonymous",
          );

          const newProp: Property & TreeNode = {
            id: newIri,
            label: name,
            type: "ObjectProperty" as const,
            annotations: { "rdfs:label": name },
            children: [],
            hasChildren: false,
          };

          setObjectProperties((prev) => [...prev, newProp]);

          const addNodeRecursively = (nodes: any[]): any[] => {
            return nodes.map((node) => {
              if (node.id === parentIri) {
                const children = node.children ? [...node.children, newProp] : [newProp];
                return { ...node, children, hasChildren: true };
              }
              if (node.children) {
                return { ...node, children: addNodeRecursively(node.children) };
              }
              return node;
            });
          };

          setObjectPropertyHierarchy((prev) => addNodeRecursively(prev));

          if (preferences.expandNewEntities && parentIri && !expandedNodes.includes(parentIri)) {
            setExpandedNodes((prev) => [...prev, parentIri]);
          }
          if (preferences.selectAfterCreation) setSelectedItem(newProp);
          setMetadata((prev) => (prev ? { ...prev, objectPropertyCount: (prev.objectPropertyCount || 0) + 1 } : prev));
          await refreshProperties();
        }

        showNotification(`${entitiesTab === "Classes" ? "Class" : "Property"} created successfully!`, "info");
        setAddClassDialogOpen(false);
      } catch (error) {
        console.error("Failed to create entity:", error);
        showNotification(serverReason(error, "Failed to create entity. See console for details."), "error");
      }
    },
    [projectId, selectedItem, addClassType, entitiesTab, effectiveOntologyIri, classHierarchy, markAsUnsaved, refreshProperties, loadChildren, preferences],
  );

  const handleCreateObjectProperty = useCallback(
    async (name: string, computedIri?: string) => {
      if (!projectId) return;

      const type = addPropertyType;

      try {
        const newIri = computedIri ?? buildEntityIri(effectiveOntologyIri, name);

        let parentIri = "http://www.w3.org/2002/07/owl#topObjectProperty";
        if (type === "subproperty" && selectedItem?.id) {
          parentIri = selectedItem.id;
        } else if (type === "sibling" && selectedItem?.id) {
          const parent = findParentNode(objectPropertyHierarchy, selectedItem.id);
          parentIri = parent?.id || "http://www.w3.org/2002/07/owl#topObjectProperty";
        }

        await ontologyMutationService.createObjectProperty(projectId, newIri, name, parentIri);

        const newProp: Property & TreeNode = {
          id: newIri,
          label: name,
          type: "ObjectProperty",
          annotations: { "rdfs:label": name },
          children: [],
          hasChildren: false,
        };

        setObjectProperties((prev) => [...prev, newProp]);

        let objectPropInserted = false;
        const addNodeRecursively = (nodes: any[]): any[] => {
          return nodes.map((node) => {
            if (node.id === parentIri) {
              objectPropInserted = true;
              const children = node.children ? [...node.children, newProp] : [newProp];
              return { ...node, children, hasChildren: true };
            }
            if (node.children) {
              return { ...node, children: addNodeRecursively(node.children) };
            }
            return node;
          });
        };

        setObjectPropertyHierarchy((prev) => {
          const updated = addNodeRecursively(prev);
          return objectPropInserted ? updated : [...prev, newProp];
        });

        if (preferences.expandNewEntities && parentIri && !expandedNodes.includes(parentIri)) {
          setExpandedNodes((prev) => [...prev, parentIri]);
        }
        if (preferences.selectAfterCreation) setSelectedItem(newProp);

        markAsUnsaved();
        setMetadata((prev) => (prev ? { ...prev, objectPropertyCount: (prev.objectPropertyCount || 0) + 1 } : prev));
        void refreshProperties();
        showNotification("Property created successfully!", "info");
        setAddPropertyDialogOpen(false);
        setPropertyParentLabel("owl:topObjectProperty");
      } catch (error) {
        console.error("Failed to create property:", error);
        showNotification(serverReason(error, "Failed to create property. See console for details."), "error");
      }
    },
    [projectId, selectedItem, addPropertyType, objectPropertyHierarchy, expandedNodes, effectiveOntologyIri, markAsUnsaved, refreshProperties, preferences],
  );

  const handleCreateDataProperty = useCallback(
    async (name: string, computedIri?: string) => {
      if (!projectId) return;

      const type = addPropertyType;

      try {
        const newIri = computedIri ?? buildEntityIri(effectiveOntologyIri, name);

        let parentIri = "http://www.w3.org/2002/07/owl#topDataProperty";
        if (type === "subproperty" && selectedItem?.id) {
          parentIri = selectedItem.id;
        } else if (type === "sibling" && selectedItem?.id) {
          const parent = findParentNode(dataPropertyHierarchy, selectedItem.id);
          parentIri = parent?.id || "http://www.w3.org/2002/07/owl#topDataProperty";
        }

        await ontologyMutationService.createDataProperty(projectId, newIri, name, parentIri);

        const newProp: Property & TreeNode = {
          id: newIri,
          label: name,
          type: "DatatypeProperty" as const,
          annotations: { "rdfs:label": name },
          children: [],
          hasChildren: false,
        };

        setDataProperties((prev) => [...prev, newProp]);

        let dataPropInserted = false;
        const addNodeRecursively = (nodes: any[]): any[] => {
          return nodes.map((node) => {
            if (node.id === parentIri) {
              dataPropInserted = true;
              const children = node.children ? [...node.children, newProp] : [newProp];
              return { ...node, children, hasChildren: true };
            }
            if (node.children) {
              return { ...node, children: addNodeRecursively(node.children) };
            }
            return node;
          });
        };

        setDataPropertyHierarchy((prev) => {
          const updated = addNodeRecursively(prev);
          return dataPropInserted ? updated : [...prev, newProp];
        });

        if (preferences.expandNewEntities && parentIri && !expandedNodes.includes(parentIri)) {
          setExpandedNodes((prev) => [...prev, parentIri]);
        }
        if (preferences.selectAfterCreation) setSelectedItem(newProp);

        markAsUnsaved();
        setMetadata((prev) => (prev ? { ...prev, dataPropertyCount: (prev.dataPropertyCount || 0) + 1 } : prev));
        void refreshProperties();
        showNotification("Data property created successfully!", "info");
        setAddPropertyDialogOpen(false);
        setPropertyParentLabel("owl:topDataProperty");
      } catch (error) {
        console.error("Failed to create data property:", error);
        showNotification(serverReason(error, "Failed to create data property. See console for details."), "error");
      }
    },
    [projectId, selectedItem, addPropertyType, dataPropertyHierarchy, expandedNodes, effectiveOntologyIri, markAsUnsaved, refreshProperties, preferences],
  );

  const handleCreateDatatype = useCallback(
    async (name: string, computedIri?: string) => {
      if (!projectId) return;

      try {
        const newIri = computedIri ?? buildEntityIri(effectiveOntologyIri, name);

        await ontologyMutationService.createDatatype(
          projectId,
          newIri,
          name,
          user?.email || "anonymous",
          user?.username || "Anonymous",
        );

        const newDatatype: Datatype = {
          id: newIri,
          label: name,
          annotations: { "rdfs:label": name },
        };

        setDatatypes((prev) => [...prev, newDatatype]);

        markAsUnsaved();
        showNotification("Datatype created successfully!", "info");
        setAddDatatypeDialogOpen(false);
      } catch (error) {
        console.error("Failed to create datatype:", error);
        showNotification(serverReason(error, "Failed to create datatype. See console for details."), "error");
      }
    },
    [projectId, effectiveOntologyIri, markAsUnsaved, showNotification],
  );

  const handleCreateAnnotationProperty = useCallback(
    async (name: string, computedIri?: string) => {
      if (!projectId) return;

      try {
        const newIri = computedIri ?? buildEntityIri(effectiveOntologyIri, name);

        const linkedParentIri: string | null =
          addPropertyType === "subproperty" && selectedItem?.id ? selectedItem.id : null;
        await ontologyMutationService.createAnnotationProperty(
          projectId,
          newIri,
          name,
          linkedParentIri || undefined,
        );

        markAsUnsaved();
        setMetadata((prev) =>
          prev ? { ...prev, annotationPropertyCount: (prev.annotationPropertyCount || 0) + 1 } : prev,
        );
        if (linkedParentIri) {
          const parentIri = linkedParentIri;
          await refreshAnnotationPropertiesUntilVisible((props) =>
            props.some((p) => p.id === newIri && (p as any).superProperties?.includes(parentIri)),
          );
          setExpandedNodes((prev) => (prev.includes(parentIri) ? prev : [...prev, parentIri]));
        } else {
          await handleRefreshAnnotationProperties();
        }
        showNotification("Annotation property created successfully!", "info");
        setAddPropertyDialogOpen(false);
      } catch (error) {
        console.error("Failed to create annotation property:", error);
        showNotification(serverReason(error, "Failed to create annotation property. See console for details."), "error");
      }
    },
    [
      projectId,
      effectiveOntologyIri,
      markAsUnsaved,
      showNotification,
      addPropertyType,
      selectedItem,
      handleRefreshAnnotationProperties,
      refreshAnnotationPropertiesUntilVisible,
    ],
  );

  const handleAddIndividual = useCallback(
    async (name: string, computedIri?: string) => {
      if (!projectId) {
        showNotification("No project loaded.", "error");
        return;
      }
      if (isViewOnlyMember) {
        showNotification(viewOnlyMessage, "error");
        return;
      }

      const id = computedIri ?? buildEntityIri(effectiveOntologyIri, name);

      const classIri =
        entitiesTab === "Classes" && selectedItem?.id ? selectedItem.id : "http://www.w3.org/2002/07/owl#Thing";

      try {
        await ontologyMutationService.createIndividual(projectId, id, name, classIri);

        const newIndividual: Individual = {
          id,
          iri: id,
          label: name,
          annotations: { "rdfs:label": name },
          types: [classIri],
        };
        setIndividuals((prev) => [...prev, newIndividual]);

        markAsUnsaved();
        setMetadata((prev) => (prev ? { ...prev, individualCount: (prev.individualCount || 0) + 1 } : prev));
        showNotification(`Individual "${name}" created successfully!`, "info");
      } catch (error) {
        console.error("Failed to create individual:", error);
        showNotification(serverReason(error, "Failed to create individual. See console for details."), "error");
      }
    },
    [projectId, effectiveOntologyIri, entitiesTab, selectedItem, markAsUnsaved, showNotification],
  );

  const handleMakeSiblingsDisjoint = useCallback(async () => {
    console.log("[DEBUG] handleMakeSiblingsDisjoint called");
    const activeEntitiesTab =
      mainTab === "IndividualsByClass" ? "Classes" : entitiesTab;
    const activeSelectedItem =
      mainTab === "IndividualsByClass" ? selectedClassForIndividuals : selectedItem;
    if (!projectId || !activeSelectedItem || activeEntitiesTab !== "Classes") return;

    const findSiblings = (nodes: TreeNode[], targetId: string, parent: TreeNode | null = null): TreeNode[] => {
      for (const node of nodes) {
        if (node.id === targetId && parent && parent.children) {
          return parent.children.filter((child: TreeNode) => child.id !== targetId);
        }
        if (node.children) {
          const foundSiblings = findSiblings(node.children, targetId, node);
          if (foundSiblings.length > 0) return foundSiblings;
        }
      }
      return [];
    };

    const siblings = findSiblings(classHierarchy, activeSelectedItem.id);

    if (siblings.length === 0) {
      showNotification("No siblings found for the selected class.", "info");
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: "Make Siblings Disjoint",
      message: `This will make ${siblings.length + 1} sibling classes pairwise disjoint. Continue?`,
      onConfirm: async () => {
        try {
          const allClasses = [activeSelectedItem as TreeNode, ...siblings];
          const classIds = allClasses.map((c) => c.id);

          await ontologyMutationService.makeSiblingsDisjoint(
            projectId,
            classIds,
            user?.email || "anonymous",
            user?.username || "Anonymous",
          );

          showNotification(`Successfully made ${classIds.length} classes pairwise disjoint.`, "info");
          console.log(`[MUTATION:disjoint] ✓ ${classIds.length} classes — refreshing hierarchy`);

          lastClassHierarchyRefreshAt.current = 0;
          refreshClassHierarchy();
        } catch (error) {
          console.error("Failed to make siblings disjoint:", error);
          showNotification("Failed to make siblings disjoint. See console for details.", "error");
        }
      },
    });
  }, [projectId, mainTab, selectedItem, selectedClassForIndividuals, entitiesTab, classHierarchy, updateItemInState, showNotification, user, refreshClassHierarchy]);

  const performDeleteClasses = useCallback(
    async (iris: string[]) => {
      if (!projectId || iris.length === 0) return;
      if (isMutatingRef.current) {
        showNotification("Please wait for the current operation to finish before deleting another item.", "warning");
        return;
      }
      isMutatingRef.current = true;
      try {
        let deletedNodeHadChildren = false;
        if (iris.length === 1) {
          const findNode = (nodes: TreeNode[]): TreeNode | undefined => {
            for (const node of nodes) {
              if (node.id === iris[0]) return node;
              if (node.children) {
                const found = findNode(node.children);
                if (found) return found;
              }
            }
            return undefined;
          };
          const target = findNode(classHierarchy);
          deletedNodeHadChildren = !!(target && (target.hasChildren || (target.children && target.children.length > 0)));
        }

        const labelByIri: Record<string, string> = {};
        const collectLabels = (nodes: TreeNode[]) => {
          for (const node of nodes) {
            if (iris.includes(node.id) && node.label) labelByIri[node.id] = node.label;
            if (node.children) collectLabels(node.children);
          }
        };
        collectLabels(classHierarchy);

        if (isDesktop()) {
          const owlApiReady = await waitForDesktopOwlApiReady(projectId);
          if (!owlApiReady) {
            showNotification(
              "The ontology is still loading into memory. Please try deleting again in a moment.",
              "warning",
            );
            return;
          }
        }

        if (iris.length === 1) {
          await ontologyMutationService.deleteClass(
            projectId, iris[0], user?.email || "anonymous", user?.username || "Anonymous",
            labelByIri[iris[0]],
          );
        } else {
          await ontologyMutationService.deleteClasses(
            projectId, iris, user?.email || "anonymous", user?.username || "Anonymous",
            labelByIri,
          );
        }

        const idSet = new Set(iris);
        const removeNodesRecursively = (nodes: TreeNode[]): TreeNode[] =>
          nodes
            .filter((node) => !idSet.has(node.id))
            .map((node) => (node.children ? { ...node, children: removeNodesRecursively(node.children) } : node));
        setClassHierarchy((prev) => removeNodesRecursively(prev));
        if (deletedNodeHadChildren) {
          lastClassHierarchyRefreshAt.current = 0;
          refreshClassHierarchy();
        }
        setIndividuals((prev) => prev.filter((ind) => !(ind as any).types?.some((t: string) => idSet.has(t))));
        setHierarchyAnnotationValues((prev) => {
          const m = new Map(prev);
          idSet.forEach((id) => m.delete(id));
          return m;
        });
        idSet.forEach((id) => fetchedAnnotationIrisRef.current.delete(id));
        setSelectedItem((prev) => (prev && idSet.has(prev.id) ? null : prev));
        setMetadata((prev) =>
          prev ? { ...prev, classCount: Math.max(0, ((prev as any).classCount || 0) - iris.length) } : prev,
        );
        console.log(`[MUTATION:delete] ✓ Classes:${iris.join(", ")}`);
        markAsUnsaved();
        showNotification(
          iris.length > 1 ? `Deleted ${iris.length} classes successfully!` : "Class deleted successfully!",
          "info",
        );
      } catch (error) {
        console.error("Failed to delete class(es):", error);
        showNotification("Failed to delete item. See console for details.", "error");
      } finally {
        isMutatingRef.current = false;
      }
    },
    [projectId, user, showNotification, classHierarchy, refreshClassHierarchy, markAsUnsaved],
  );

  const handleDeleteItem = useCallback(
    async (itemOverride?: SelectableItem, tabOverride?: typeof entitiesTab) => {
      const item = itemOverride || selectedItem;
      const activeTab = tabOverride || entitiesTab;
      if (!item || !projectId) return;

      if (!item.id) {
        console.error("[DELETE] Item has no IRI:", item);
        showNotification("Cannot delete: item has no valid IRI", "error");
        return;
      }

      if (isMutatingRef.current) {
        showNotification("Please wait for the current operation to finish before deleting another item.", "warning");
        return;
      }

      if (activeTab === "AnnotationProperties" && STANDARD_ANNOTATION_PROPERTIES.some((p) => p.id === item.id)) {
        showNotification(`"${item.label}" is a built-in annotation property and cannot be deleted.`, "error");
        return;
      }

      if (activeTab === "Classes") {
        if (!preferences.confirmBeforeDelete) {
          void performDeleteClasses([item.id]);
          return;
        }
        setDeleteClassDialog({ isOpen: true, iri: item.id, label: item.label });
        return;
      }

      const performDelete = async () => {
          isMutatingRef.current = true;
          try {
            console.log("[DELETE] Deleting item:", { id: item.id, label: item.label, tab: activeTab });

            switch (activeTab) {
              case "Individuals":
                await ontologyMutationService.deleteIndividual(
                  projectId,
                  item.id,
                  user?.email || "anonymous",
                  user?.username || "Anonymous",
                );
                break;
              case "ObjectProperties":
                await ontologyMutationService.deleteObjectProperty(
                  projectId,
                  item.id,
                  user?.email || "anonymous",
                  user?.username || "Anonymous",
                );
                break;
              case "DataProperties":
                await ontologyMutationService.deleteDataProperty(
                  projectId,
                  item.id,
                  user?.email || "anonymous",
                  user?.username || "Anonymous",
                );
                break;
              case "AnnotationProperties":
                await ontologyMutationService.deleteAnnotationProperty(
                  projectId,
                  item.id,
                  user?.email || "anonymous",
                  user?.username || "Anonymous",
                );
                break;
              case "Datatypes":
                await ontologyMutationService.deleteDatatype(
                  projectId,
                  item.id,
                  user?.email || "anonymous",
                  user?.username || "Anonymous",
                );
                break;
            }

            switch (activeTab) {
              case "Individuals":
                setIndividuals((prev) => prev.filter((ind) => ind.id !== item.id));
                break;
              case "ObjectProperties": {
                setObjectProperties((prev) => prev.filter((p) => p.id !== item.id));
                const removeOpRecursively = (nodes: any[], id: string): any[] =>
                  nodes
                    .filter((node) => node.id !== id)
                    .map((node) =>
                      node.children ? { ...node, children: removeOpRecursively(node.children, id) } : node,
                    );
                setObjectPropertyHierarchy((prev) => removeOpRecursively(prev, item.id));
                await refreshProperties();
                break;
              }
              case "DataProperties": {
                setDataProperties((prev) => prev.filter((p) => p.id !== item.id));
                const removeDpRecursively = (nodes: any[], id: string): any[] =>
                  nodes
                    .filter((node) => node.id !== id)
                    .map((node) =>
                      node.children ? { ...node, children: removeDpRecursively(node.children, id) } : node,
                    );
                setDataPropertyHierarchy((prev) => removeDpRecursively(prev, item.id));
                await refreshProperties();
                break;
              }
              case "AnnotationProperties":
                setAnnotationProperties((prev) => prev.filter((p) => p.id !== item.id));
                await handleRefreshAnnotationProperties();
                break;
              case "Datatypes":
                setDatatypes((prev) => prev.filter((d) => d.id !== item.id));
                break;
            }
            setSelectedItem((prev) => (prev?.id === item.id ? null : prev));
            const countField = {
              Classes: "classCount",
              Individuals: "individualCount",
              ObjectProperties: "objectPropertyCount",
              DataProperties: "dataPropertyCount",
              AnnotationProperties: "annotationPropertyCount",
            }[activeTab];
            if (countField) {
              setMetadata((prev) =>
                prev ? { ...prev, [countField]: Math.max(0, ((prev as any)[countField] || 0) - 1) } : prev,
              );
            }
            console.log(`[MUTATION:delete] ✓ ${activeTab}:${item.id}`);
            markAsUnsaved();
            showNotification(`"${item.label}" deleted successfully!`, "info");
          } catch (error) {
            console.error("Failed to delete item:", error);
            showNotification("Failed to delete item. See console for details.", "error");
          } finally {
            isMutatingRef.current = false;
          }
      };
      if (!preferences.confirmBeforeDelete) {
        void performDelete();
        return;
      }
      setConfirmDialog({
        isOpen: true,
        title: "Delete Item",
        message: `Delete "${item.label}"? You can undo this with Ctrl+Z or in Change Assistant.`,
        onConfirm: performDelete,
      });
    },
    [selectedItem, entitiesTab, projectId, refreshProperties, handleRefreshAnnotationProperties, markAsUnsaved, preferences, performDeleteClasses],
  );

  const handleChangeEntityIri = useCallback(
    (item: SelectableItem) => {
      if (isViewOnlyMember) { handleViewOnlyAction(); return; }
      setEditEntityIRITarget(item);
      setIsEditEntityIRIDialogOpen(true);
    },
    [isViewOnlyMember],
  );

  const handleSaveEntityIri = useCallback(
    async (newIri: string) => {
      if (!projectId || !editEntityIRITarget) return;
      await ontologyMutationService.renameEntity(
        projectId,
        editEntityIRITarget.id,
        newIri,
        user?.email || "anonymous",
        user?.username || "Anonymous",
      );
      showNotification("Entity IRI updated successfully", "info");
      setEditEntityIRITarget(null);
      await fetchData(projectId, false, undefined, true);
    },
    [projectId, editEntityIRITarget, user, fetchData],
  );

  const handleRenameItem = useCallback(
    async (itemId: string, newLabel: string) => {
      if (isViewOnlyMember) { handleViewOnlyAction(); return; }
      console.log("[DEBUG] handleRenameItem called for itemId:", itemId, "newLabel:", newLabel);
      if (!projectId || !newLabel.trim()) return;

      try {

        try {
          await ontologyMutationService.updateClassLabel(
            projectId,
            itemId,
            newLabel,
            user?.email || "anonymous",
            user?.username || "Anonymous",
          );
        } catch (classError) {
          const currentLabel = selectedItem?.id === itemId
            ? selectedItem.label
            : itemId.split(/[#/]/).pop() ?? itemId;
          await ontologyMutationService.deleteAnnotation(
            projectId,
            itemId,
            "http://www.w3.org/2000/01/rdf-schema#label",
            currentLabel,
            user?.email || "anonymous",
            user?.username || "Anonymous",
          );
          await ontologyMutationService.addAnnotation(
            projectId,
            itemId,
            "http://www.w3.org/2000/01/rdf-schema#label",
            newLabel,
            user?.email || "anonymous",
            user?.username || "Anonymous",
          );
        }

        const updatedItem = {
          ...(selectedItem || { id: itemId, label: newLabel }),
          label: newLabel,
        } as SelectableItem;
        updateItemInState(updatedItem);
        if (hierarchyAnnotationPropIri === "http://www.w3.org/2000/01/rdf-schema#label") {
          setHierarchyAnnotationValues((prev) => {
            const next = new Map(prev);
            next.set(itemId, newLabel);
            return next;
          });
        }
        console.log(`[MUTATION:rename] ✓ ${itemId} → "${newLabel}", annotProp cache updated:`, hierarchyAnnotationPropIri === "http://www.w3.org/2000/01/rdf-schema#label");
        showNotification(`Renamed to "${newLabel}"`, "info");
      } catch (error) {
        console.error("Failed to rename item:", error);
        showNotification("Failed to rename item. See console for details.", "error");
      }
    },
    [projectId, selectedItem, updateItemInState, hierarchyAnnotationPropIri],
  );

  const handleMoveClass = useCallback(
    async (classId: string, newParentId: string) => {
      if (isViewOnlyMember) {
        handleViewOnlyAction();
        return;
      }
      if (!projectId || !classId || !newParentId || classId === newParentId) return;

      const owlThing = "http://www.w3.org/2002/07/owl#Thing";
      if (classId === owlThing) {
        showNotification("Cannot move owl:Thing", "warning");
        return;
      }

      try {
        const currentParent = findParentNode(classHierarchy, classId);
        await ontologyMutationService.moveSubClassOf(
          projectId,
          classId,
          currentParent?.id ?? null,
          newParentId,
          user?.email,
          user?.username || user?.email,
        );
        await refreshClassHierarchy();
        setExpandedNodes((prev) => (prev.includes(newParentId) ? prev : [...prev, newParentId]));
        markAsUnsaved();
      } catch (error) {
        console.error("[Dashboard] Failed to move class:", error);
        showNotification("Failed to move class in hierarchy", "error");
      }
    },
    [
      projectId,
      classHierarchy,
      isViewOnlyMember,
      user,
      refreshClassHierarchy,
      showNotification,
      handleViewOnlyAction,
      markAsUnsaved,
    ],
  );

  const handleGraphNodeClick = useCallback(
    (nodeId: string) => {
      const flatten = (nodes: TreeNode[]): TreeNode[] =>
        nodes.flatMap((n) => [n, ...(n.children ? flatten(n.children) : [])]);

      const normalizeIri = (value: string) => {
        try {
          return decodeURIComponent(String(value || "").trim());
        } catch {
          return String(value || "").trim();
        }
      };
      const localName = (value: string) => {
        const n = normalizeIri(value);
        const hash = n.lastIndexOf("#");
        const slash = n.lastIndexOf("/");
        const cut = Math.max(hash, slash);
        return cut >= 0 ? n.slice(cut + 1) : n;
      };

      const target = normalizeIri(nodeId);
      const targetLocal = localName(target);

      const pools: Array<{ tab: string; items: SelectableItem[] }> = [
        { tab: "Classes", items: flatten(classHierarchy) },
        { tab: "Individuals", items: individuals },
        { tab: "ObjectProperties", items: [...flatten(objectPropertyHierarchy), ...objectProperties] },
        { tab: "DataProperties", items: [...flatten(dataPropertyHierarchy), ...dataProperties] },
        { tab: "AnnotationProperties", items: [...flatten(annotationPropertyHierarchy), ...annotationProperties] },
        { tab: "Datatypes", items: datatypes },
      ];

      const matchItem = (items: SelectableItem[]) =>
        items.find((i) => normalizeIri(i.id) === target) ||
        items.find((i) => localName(i.id) === targetLocal && targetLocal.length > 0) ||
        null;

      for (const pool of pools) {
        const item = matchItem(pool.items);
        if (item) {
          setEntitiesTab(pool.tab);
          setSelectedItem(item);
          setMainTab("Entities");
          return;
        }
      }

      const label = targetLocal || target;
      const synthetic = {
        id: target,
        label,
        children: [],
        hasChildren: false,
      } as TreeNode;
      setEntitiesTab("Classes");
      setSelectedItem(synthetic);
      setMainTab("Entities");
      notificationService.info(
        "Opened in Entities",
        `${label} wasn’t in the loaded tree yet — opened by IRI`,
      );
    },
    [
      classHierarchy,
      individuals,
      objectPropertyHierarchy,
      objectProperties,
      dataPropertyHierarchy,
      dataProperties,
      annotationPropertyHierarchy,
      annotationProperties,
      datatypes,
    ],
  );

  const findClassNodeById = useCallback(
    (targetId: string): TreeNode | null => {
      const traverse = (nodes: TreeNode[]): TreeNode | null => {
        for (const node of nodes) {
          if (node.id === targetId) {
            return node;
          }
          if (node.children) {
            const found = traverse(node.children);
            if (found) {
              return found;
            }
          }
        }
        return null;
      };
      return traverse(classHierarchy);
    },
    [classHierarchy],
  );

  useEffect(() => {
    const handleCollaborationNavigate = (event: Event) => {
      const detail = (event as CustomEvent<CollaborationNavigateDetail>).detail;
      if (!detail?.entityIRI) return;
      if (detail.projectId && projectId && detail.projectId !== projectId) return;

      const tab = resolveEntitiesTab(detail.entityType, detail.changeType);
      setMainTab("Entities");
      setEntitiesTab(tab);

      const label =
        detail.entityLabel || detail.entityIRI.split(/[#/]/).pop() || detail.entityIRI;

      let item: SelectableItem | null = null;
      if (tab === "Classes") {
        item = findClassNodeById(detail.entityIRI);
      } else if (tab === "Individuals") {
        item = individuals.find((i) => i.id === detail.entityIRI) || null;
      } else if (tab === "ObjectProperties") {
        item = flattenTree(objectPropertyHierarchy).find((n) => n.id === detail.entityIRI) || null;
        if (!item) item = objectProperties.find((p) => p.id === detail.entityIRI) || null;
      } else if (tab === "DataProperties") {
        item = flattenTree(dataPropertyHierarchy).find((n) => n.id === detail.entityIRI) || null;
        if (!item) item = dataProperties.find((p) => p.id === detail.entityIRI) || null;
      } else if (tab === "AnnotationProperties") {
        item = flattenTree(annotationPropertyHierarchy).find((n) => n.id === detail.entityIRI) || null;
        if (!item) item = annotationProperties.find((p) => p.id === detail.entityIRI) || null;
      } else if (tab === "Datatypes") {
        item = datatypes.find((d) => d.id === detail.entityIRI) || null;
      }

      if (!item) {
        item = { id: detail.entityIRI, label, children: [], hasChildren: false } as TreeNode;
      }

      setSelectedItem(item);
      notificationService.info("Navigated", `Opened ${label} in ${tab}`);
    };

    window.addEventListener(COLLABORATION_NAVIGATE_EVENT, handleCollaborationNavigate as EventListener);
    return () => window.removeEventListener(COLLABORATION_NAVIGATE_EVENT, handleCollaborationNavigate as EventListener);
  }, [
    projectId,
    findClassNodeById,
    flattenTree,
    individuals,
    objectPropertyHierarchy,
    dataPropertyHierarchy,
    annotationPropertyHierarchy,
    objectProperties,
    dataProperties,
    annotationProperties,
    datatypes,
  ]);

  useEffect(() => {
    const handleGraphAddClass = (event: Event) => {
      const custom = event as CustomEvent<{
        action: "subclass" | "sibling";
        targetNodeId: string;
        targetNodeLabel?: string;
        parentId?: string | null;
        parentLabel?: string | null;
        projectId?: string;
      }>;

      const detail = custom.detail;
      if (!detail) return;
      if (detail.projectId && projectId && detail.projectId !== projectId) {
        return;
      }

      if (isProjectDraftEditorRole && syncMode !== 'private') {
        setShowProPromptType('draftRequired');
        return;
      }

      const targetNode = findClassNodeById(detail.targetNodeId);
      if (!targetNode) {
        showNotification("Selected class not found in hierarchy. Please refresh the graph and try again.", "warning");
        return;
      }

      setMainTab("Entities");
      setEntitiesTab("Classes");
      setSelectedItem(targetNode);

      if (detail.action === "sibling") {
        const parent = detail.parentId
          ? findClassNodeById(detail.parentId)
          : findParentNode(classHierarchy, targetNode.id);
        setClassParentLabel(parent?.label || detail.parentLabel || "owl:Thing");
        setAddClassType("sibling");
      } else {
        setClassParentLabel(targetNode.label);
        setAddClassType("subclass");
      }

      setAddClassDialogOpen(true);
    };

    window.addEventListener("graph-view:add-class", handleGraphAddClass as EventListener);
    return () => window.removeEventListener("graph-view:add-class", handleGraphAddClass as EventListener);
  }, [classHierarchy, findClassNodeById, projectId, showNotification, isProjectDraftEditorRole, syncMode]);

  useEffect(() => {
    const handleGraphClassCreated = (event: Event) => {
      const custom = event as CustomEvent<{
        id: string;
        label: string;
        parentId: string;
        projectId?: string;
      }>;
      const detail = custom.detail;
      if (!detail) return;
      if (detail.projectId && projectId && detail.projectId !== projectId) return;

      const newNode: TreeNode = {
        id: detail.id,
        label: detail.label,
        children: [],
        hasChildren: false,
        annotations: { "rdfs:label": detail.label },
      };

      setClassHierarchy((prev) => {
        const addChild = (nodes: TreeNode[]): TreeNode[] =>
          nodes.map((node) => {
            if (node.id === detail.parentId) {
              return { ...node, children: [...(node.children || []), newNode], hasChildren: true };
            }
            if (node.children) {
              return { ...node, children: addChild(node.children) };
            }
            return node;
          });
        return addChild(prev);
      });

      setMetadata((prev) => (prev ? { ...prev, classCount: (prev.classCount || 0) + 1 } : prev));
      markAsUnsaved();
    };

    window.addEventListener("graph-view:class-created", handleGraphClassCreated as EventListener);
    return () => window.removeEventListener("graph-view:class-created", handleGraphClassCreated as EventListener);
  }, [projectId, markAsUnsaved]);

  useEffect(() => {
    const handleGCAChanged = (event: Event) => {
      const custom = event as CustomEvent<{ projectId?: string }>;
      const detail = custom.detail;
      if (detail?.projectId && projectId && detail.projectId !== projectId) return;
      refreshGeneralClassAxioms();
    };
    window.addEventListener("gca:changed", handleGCAChanged as EventListener);
    return () => window.removeEventListener("gca:changed", handleGCAChanged as EventListener);
  }, [projectId, refreshGeneralClassAxioms]);

  useEffect(() => {
    const handleGraphDelete = (event: Event) => {
      const custom = event as CustomEvent<{
        nodeId: string;
        nodeLabel?: string;
        projectId?: string;
      }>;
      const detail = custom.detail;
      if (!detail) return;
      if (detail.projectId && projectId && detail.projectId !== projectId) {
        return;
      }

      const targetNode = findClassNodeById(detail.nodeId);
      if (!targetNode) {
        showNotification(`Class "${detail.nodeLabel || detail.nodeId}" not found in hierarchy.`, "warning");
        return;
      }

      setMainTab("Entities");
      setEntitiesTab("Classes");
      setSelectedItem(targetNode);
      handleDeleteItem(targetNode, "Classes");
    };

    window.addEventListener("graph-view:delete-class", handleGraphDelete as EventListener);
    return () => window.removeEventListener("graph-view:delete-class", handleGraphDelete as EventListener);
  }, [findClassNodeById, handleDeleteItem, projectId, showNotification]);

  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [globalSearchSeed, setGlobalSearchSeed] = useState("");
  const openGlobalSearch = useCallback((text?: string) => {
    setGlobalSearchSeed(text ?? "");
    setGlobalSearchOpen(true);
  }, []);

  const openOntologyImports = useCallback(() => {
    setMainTab("ActiveOntology");
    setActiveOntologySubTab("imports");
  }, []);

  const [demoHealthRequest, setDemoHealthRequest] = useState<number>();
  useEffect(() => {
    if (!isDemoBuild() || window.parent === window || !projectId || isInitialLoading) return;
    const openTool = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent ||
          event.data?.type !== "demo:open") return;
      const tool = event.data.tool;
      if (!["Graph", "CodeView", "SWRL", "Entities", "Import", "Merge", "Health"].includes(tool)) return;
      setMergeWizardOpen(tool === "Merge" && !isViewOnlyMember);
      setIsImportDialogOpen(false);
      setDemoHealthRequest(value => tool === "Health" ? (value ?? 0) + 1 : 0);
      if (tool === "Import") {
        openOntologyImports();
      } else if (tool === "Merge") {
        if (!isViewOnlyMember && !initialProjectId) void fetchProjectFiles(projectId);
      } else if (tool !== "Health") {
        setMainTab(tool);
        if (tool === "Entities") setEntitiesTab("Classes");
      }
    };
    window.addEventListener("message", openTool);
    window.parent.postMessage({ type: "demo:ready" }, window.location.origin);
    return () => window.removeEventListener("message", openTool);
  }, [projectId, isInitialLoading, isViewOnlyMember, initialProjectId, fetchProjectFiles, openOntologyImports]);

  const navigateToSearchHit = useCallback(
    async (hit: FlatHit, ancestors: EntitySearchAncestor[]) => {
      setSearchQuery("");
      setMainTab("Entities");
      setEntitiesTab(TAB_BY_SEARCH_TYPE[hit.type]);

      let item: SelectableItem | null = null;
      if (hit.type === "CLASS") {
        try {
          await loadAncestorLevels(ancestorLevels(ancestors, classHierarchyRef.current), loadChildren, () => false);
        } catch (error) {
          console.error("[Dashboard] Could not load the parents of the search result:", error);
        }
        let path = pathToNode(classHierarchyRef.current, hit.id);
        for (let attempt = 0; attempt < 20 && !path; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          path = pathToNode(classHierarchyRef.current, hit.id);
        }
        const expand = path ? path.slice(0, -1).map((node) => node.id) : ancestors.map((a) => a.id);
        setExpandedNodes((prev) => Array.from(new Set([...prev, ...expand])));
        item = path ? path[path.length - 1] : null;
      } else if (hit.type === "INDIVIDUAL") {
        item = individuals.find((i) => i.id === hit.id) || null;
      } else if (hit.type === "OBJECT_PROPERTY") {
        item = flattenTree(objectPropertyHierarchy).find((n) => n.id === hit.id) || objectProperties.find((p) => p.id === hit.id) || null;
      } else if (hit.type === "DATA_PROPERTY") {
        item = flattenTree(dataPropertyHierarchy).find((n) => n.id === hit.id) || dataProperties.find((p) => p.id === hit.id) || null;
      } else if (hit.type === "ANNOTATION_PROPERTY") {
        item = flattenTree(annotationPropertyHierarchy).find((n) => n.id === hit.id) || annotationProperties.find((p) => p.id === hit.id) || null;
      } else if (hit.type === "DATATYPE") {
        item = datatypes.find((d) => d.id === hit.id) || null;
      }

      setSelectedItem(item || ({ id: hit.id, label: hit.label, children: [], hasChildren: false } as TreeNode));

      const scrollToRow = (attempt: number) => {
        const row = Array.from(document.querySelectorAll<HTMLElement>("[data-class-id]")).find(
          (el) => el.dataset.classId === hit.id,
        );
        if (row) {
          row.scrollIntoView({ block: "center" });
        } else if (attempt < 20) {
          setTimeout(() => scrollToRow(attempt + 1), 150);
        }
      };
      setTimeout(() => scrollToRow(0), 100);
    },
    [
      loadChildren,
      flattenTree,
      individuals,
      objectProperties,
      dataProperties,
      annotationProperties,
      datatypes,
      objectPropertyHierarchy,
      dataPropertyHierarchy,
      annotationPropertyHierarchy,
    ],
  );

  useEffect(() => {
    const handleGlobalSearchShortcut = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.key !== "f" && e.key !== "F") return;
      if (mainTab !== "Entities") return;
      e.preventDefault();
      openGlobalSearch();
    };
    window.addEventListener("keydown", handleGlobalSearchShortcut);
    return () => window.removeEventListener("keydown", handleGlobalSearchShortcut);
  }, [mainTab, openGlobalSearch]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return;
      }

      if (mainTab !== "Entities") return;

      if (e.key === "F2" && selectedItem) {
        e.preventDefault();
        const renameEvent = new CustomEvent("triggerRename", { detail: { itemId: selectedItem.id } });
        window.dispatchEvent(renameEvent);
        return;
      }

      if (entitiesTab !== "Classes") return;

      if ((e.ctrlKey || e.metaKey) && (e.key === "e" || e.key === "E" || e.key === "\\")) {
        e.preventDefault();
        handleAddItem("subclass");
      }
      else if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        handleAddItem("sibling");
      }
      else if ((e.ctrlKey || e.metaKey) && e.key === "Backspace") {
        e.preventDefault();
        handleDeleteItem();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mainTab, entitiesTab, handleAddItem, handleDeleteItem, selectedItem]);

  const ontologyUndoRedo = useOntologyUndoRedo({
    projectId,
    draft: !isDesktop() && syncMode === "private",
    onOpenHistory: () => {
      requestChangeAssistantTab("changes");
      setMainTab("Changes");
    },
  });

  const handleExecuteDlQuery = () => {
    setIsDlQueryLoading(true);
    setDlQueryResults(null);
    setTimeout(() => {
      if (dlQuery.toLowerCase().includes("pizza")) {
        const pizzaResults = individuals.filter((i) => i.label.toLowerCase().includes("pizza")).map((i) => i.label);
        setDlQueryResults(
          pizzaResults.length > 0 ? pizzaResults : ["MargheritaPizza", "AmericanHotPizza", "SohoPizza"],
        );
      } else {
        setDlQueryResults([]);
      }
      setIsDlQueryLoading(false);
    }, 1500);
  };

  const handleAddDlToOntology = useCallback(async () => {
    if (!projectId || !dlQuery.trim()) return;
    try {
      await ontologyMutationService.addDlQueryClass(projectId, dlQuery, dlQuery, user?.email);
      console.log("DL expression submitted to backend.");
    } catch (e) {
      console.warn("DL add endpoint not available; skipping.", e);
    }
  }, [projectId, dlQuery, user?.email]);

  const fetchCodeViewContent = useCallback(
    async (
      format: "rdfxml" | "turtle" | "ntriples" | "owlxml" | "manchester" | "functional" | "jsonld",
      forceRefresh: boolean = false,
      forceReload: boolean = false,
      keepEditorMounted: boolean = false,
    ) => {
      if (!projectId) return;
      const requestToken = ++codeViewFetchTokenRef.current;
      const isStale = () => codeViewFetchTokenRef.current !== requestToken;
      const setBusy = keepEditorMounted && codeViewContent ? setCodeViewRefreshing : setCodeViewLoading;

      setCodeViewSyntaxError(null);
      setCodeViewLintIssues([]);
      acknowledgedUnsatisfiableRef.current = new Set();

      if (format === codeViewFormat && !forceRefresh && !forceReload && codeViewContent) {
        console.log("[Dashboard] Same format clicked, content already loaded");
        return;
      }

      if (forceRefresh) {
        console.log("[Dashboard] Force refresh - clearing code view cache");
        try {
          await codeViewCacheService.clear(projectId);
          console.log("[Dashboard] Code view cache cleared");
        } catch (cacheError) {
          console.warn("[Dashboard] Failed to clear code view cache:", cacheError);
        }
      }

      setBusy(true);
      try {
        if (isDesktop()) {
          await ensureDesktopFusekiSync(projectId);
        }

        if (!isDraftScopeActive()) {
          try {
            const probe = await requestCodeViewPage(projectId, format, 0);
            if (isStale()) return;
            if (probe?.success && Number(probe.totalBytes) > getCodeViewEditableCeiling(format)) {
              setCodeViewContent(probe.content ?? "");
              setCodeViewPage(toCodeViewPage(probe, 0));
              setCodeViewTruncation(null);
              setCodeViewFormat(format);
              setCodeViewSourceVersion(probe.sourceVersion != null ? Number(probe.sourceVersion) : null);
              setHasLocalCodeViewChanges(false);
              codeViewDirtyRef.current = false;
              return;
            }
          } catch (probeError) {
            console.warn("[Dashboard] content-page probe unavailable, using full content path:", probeError);
          }
        }
        setCodeViewPage(null);

        const codeViewContentEffectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;
        const response = await apiClient.get<{
          success: boolean;
          content: string;
          format: string;
          cached?: boolean;
          error?: string;
          sourceVersion?: number;
        }>(`/api/ontology/${projectId}/content`, {
          format,
          forceRefresh: forceRefresh ? "true" : "false",
          ...(isDraftScopeActive() ? { draft: "true", userId: codeViewContentEffectiveUserId } : {}),
        });
        if (isStale()) return;
        if (response.success) {
          setCodeViewSourceVersion(response.sourceVersion != null ? Number(response.sourceVersion) : null);
          const codeViewMaxChars = getCodeViewEditableCeiling(format);
          const CODE_VIEW_PREVIEW_LINES = 10_000;
          let content = response.content ?? "";
          if (content.length > codeViewMaxChars) {
            const totalChars = content.length;
            let cut = -1;
            let previewLines = 0;
            for (let i = 0; i < codeViewMaxChars; i++) {
              if (content.charCodeAt(i) === 10) {
                cut = i;
                previewLines++;
                if (previewLines >= CODE_VIEW_PREVIEW_LINES) break;
              }
            }
            if (cut <= 0) cut = codeViewMaxChars;
            content = content.slice(0, cut);
            setCodeViewTruncation({ totalChars, previewLines: Math.max(previewLines, 1) });
          } else {
            setCodeViewTruncation(null);
          }
          setCodeViewContent(content);
          setCodeViewFormat(format);
          setHasLocalCodeViewChanges(false);
          codeViewDirtyRef.current = false;
          if (response.cached) {
            console.log("[Dashboard] Content loaded from cache (line positions preserved)");
          } else {
            console.log("[Dashboard] Content loaded fresh from GraphDB");
          }
        } else {
          console.error("[Dashboard] Code view content fetch returned success=false:", response.error);
          setCodeViewTruncation(null);
          setCodeViewContent(
            `// Error loading ${format} content: ${response.error || "Unknown error"}\n// Try using Turtle or RDF/XML format instead.`,
          );
          setCodeViewFormat(format);
        }
      } catch (error: any) {
        console.error("Failed to fetch code view content:", error);
        if (!isStale()) {
          const msg = error?.message || error?.toString() || "Unknown error";
          setCodeViewTruncation(null);
          setCodeViewContent(
            `// Error loading ${format} content: ${msg}\n// The backend may not support this format for this ontology.\n// Try using Turtle or RDF/XML format instead.`,
          );
          setCodeViewFormat(format);
        }
      } finally {
        setBusy(false);
      }
    },
    [projectId, codeViewFormat, codeViewContent],
  );

  useEffect(() => {
    return () => {
      if (highlightClearTimeoutRef.current) clearTimeout(highlightClearTimeoutRef.current);
    };
  }, []);


  const [entityDetailsRefreshKey, setEntityDetailsRefreshKey] = useState(0);

  const refreshSelectedEntity = async () => {
    const current = selectedItem;
    if (!projectId || !current?.id) return;
    const kind = entityKindOf(current as any, entitiesTab);
    try {
      const response = await apiClient.get<any>(withDraftScope(entityDetailsUrl(kind, projectId, current.id)));
      const details = unwrapDetails(response);
      if (!details || details.success === false) return;
      const merged = mergeFreshDetails(kind, current as any, details) as SelectableItem;
      setSelectedItem((prev) => (prev?.id === current.id ? merged : prev));
      updateItemInState(merged, false);
    } catch (error: any) {
      console.warn("[Dashboard] Could not refresh the selected entity after a bulk write:", error?.message);
    }
  };

  const refreshAfterBulkWrite = (op: string) => {
    lastClassHierarchyRefreshAt.current = 0;
    refreshClassHierarchy();
    refreshProperties();
    handleRefreshAnnotationProperties();
    handleRefreshIndividuals();
    handleRefreshDatatypes();
    silentRefreshMetadata();
    if (metadataBackupTimerRef.current) clearTimeout(metadataBackupTimerRef.current);
    metadataBackupTimerRef.current = !isDesktop() && syncMode !== "private"
      ? setTimeout(() => {
          metadataBackupTimerRef.current = null;
          void silentRefreshMetadata();
        }, 20000)
      : null;
    try {
      window.dispatchEvent(new CustomEvent("ontology:mutated", { detail: { projectId, ops: [op] } }));
    } catch {
    }
    void refreshSelectedEntity();
    void loadClassInstancesRef.current();
    if (!isEditingFormField(document.activeElement)) {
      setEntityDetailsRefreshKey((key) => key + 1);
    }
  };
  const handleDiscardDraft = () => {
    if (!projectId) return;
    setConfirmDialog({
      isOpen: true,
      title: "Discard draft",
      message: discardDraftMessage(draftCount),
      confirmLabel: "Discard draft",
      onConfirm: () => {
        void runDraftDiscard({
          projectId,
          userId: resolveMutationActor(user?.userId, user?.username).userId,
          discard: (id, actor) => draftTrackingService.discardDrafts(id, actor),
          onDiscarded: () => {
            setDraftCount(0);
            setSwrlDraftRevision(revision => revision + 1);
            setHasUnsavedChanges(false);
            codeViewDirtyRef.current = false;
            fetchData(projectId, false);
            void fetchCodeViewContent(codeViewFormat, false, true);
            notificationService.success("Draft discarded", "Your draft now matches the current Public version.");
          },
          onFailed: (message) => notificationService.error("Discard failed", message),
        });
      },
    });
  };

  const refreshAfterBulkWriteRef = useRef(refreshAfterBulkWrite);
  refreshAfterBulkWriteRef.current = refreshAfterBulkWrite;

  const entityRefreshersRef = useRef<Record<EntityList, () => unknown>>({
    classes: refreshClassHierarchy,
    properties: refreshProperties,
    annotationProperties: handleRefreshAnnotationProperties,
    individuals: handleRefreshIndividuals,
    datatypes: handleRefreshDatatypes,
  });
  entityRefreshersRef.current = {
    classes: refreshClassHierarchy,
    properties: refreshProperties,
    annotationProperties: handleRefreshAnnotationProperties,
    individuals: handleRefreshIndividuals,
    datatypes: handleRefreshDatatypes,
  };

  useEffect(() => {
    if (!projectId) return undefined;
    const pending = new Set<EntityList>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeCommittedChange((change) => {
      if (change.projectId !== projectId) return;
      const lists = affectedLists(change);
      if (!lists.length) return;
      lists.forEach((list) => pending.add(list));
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const due = Array.from(pending);
        pending.clear();
        due.forEach((list) => void entityRefreshersRef.current[list]());
      }, 400);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [projectId]);

  const recovery = useProjectRecovery(projectId || undefined, user?.token, {
    onRecoveryChanged: () => setRecoveryVersion((v) => v + 1),
    onProjectRestored: () => {
      void fetchCodeViewContent(codeViewFormat, false, true);
      refreshAfterBulkWriteRef.current("projectRestored");
    },
  });

  const loadCodeViewPage = useCallback(
    async (startLine: number, keepEditorMounted: boolean = false) => {
      if (!projectId || !codeViewPage) return;
      const clamped = Math.max(0, Math.min(startLine, Math.max(0, codeViewPage.totalLines - 1)));
      const setBusy = keepEditorMounted ? setCodeViewRefreshing : setCodeViewLoading;
      const requestToken = ++codeViewFetchTokenRef.current;
      setBusy(true);
      try {
        const res = await requestCodeViewPage(projectId, codeViewFormat, clamped);
        if (codeViewFetchTokenRef.current !== requestToken) return;
        if (res?.success) {
          setCodeViewContent(res.content ?? "");
          setCodeViewPage(toCodeViewPage(res, clamped));
        } else {
          notificationService.error("Load Failed", res?.error || "Could not load this section of the file.");
        }
      } catch (error: any) {
        console.error("[Dashboard] Failed to load code view page:", error);
        notificationService.error("Load Failed", error?.message || "Could not load this section of the file.");
      } finally {
        setBusy(false);
      }
    },
    [projectId, codeViewFormat, codeViewPage],
  );

  const {
    handleAskAiApplySuccess,
    handleShowInCodeView,
    selection: codeViewSelection,
    setSelection: setCodeViewSelection,
  } = useAskAiCodeViewSync({
    projectId: projectId || undefined,
    draft: isDraftScopeActive(),
    codeViewContent,
    codeViewFormat,
    codeViewPage,
    busy: codeViewLoading || codeViewRefreshing,
    hasUnsavedEditsRef: codeViewHasUnsavedEditsRef,
    highlighterRef: codeHighlighterRef,
    highlightClearTimeoutRef,
    setHighlightedLineNumbers,
    fetchCodeViewContent,
    loadCodeViewPage,
  });

  const handleCodeAssistantApplied = useCallback(
    (...args: Parameters<typeof handleAskAiApplySuccess>) => {
      handleAskAiApplySuccess(...args);
      refreshAfterBulkWriteRef.current("codeAssistantApply");
    },
    [handleAskAiApplySuccess],
  );

  const { isDownloading: isDownloadingCodeView, download: downloadFullCodeViewFile } = useCodeViewDownload(projectId, codeViewFormat);

  const handleCitationSelection = useCallback((citation: any) => {
    if (citation === "manual") {
      setPendingCitation(null);
      setCitationInsertionMode(false);
      setShowCitationPicker(false);
      setShowManualCitationDialog(true);
      return;
    }

    setPendingCitation(citation);
    setCitationInsertionMode(true);
    setShowCitationPicker(false);
  }, []);

  const handleManualCitationSubmit = useCallback((citationData: any) => {
    const manualCitation = {
      key: `manual_${Date.now()}`,
      title: citationData.title,
      data: {
        title: citationData.title,
        creators: citationData.authors.split(",").map((author: string) => {
          const parts = author.trim().split(" ");
          return {
            firstName: parts.slice(0, -1).join(" "),
            lastName: parts[parts.length - 1] || "",
            creatorType: "author",
          };
        }),
        date: citationData.year,
        doi: citationData.doi,
        url: citationData.url,
        itemType: citationData.itemType,
        publicationTitle: citationData.publicationTitle,
      },
    };

    console.log("[Dashboard] Manual citation created:", manualCitation);

    setPendingCitation(manualCitation);
    setCitationInsertionMode(true);
    setShowManualCitationDialog(false);

    console.log("[Dashboard] Citation insertion mode enabled - search for location to insert");
  }, []);

  const handleCodeContentChange = useCallback(
    (newContent: string) => {
      setCodeViewContent(newContent);
      setHasLocalCodeViewChanges(true);
      if (codeViewFormat === "jsonld") {
        setCodeViewSyntaxError(validateJsonLdSyntax(newContent));
      } else {
        setCodeViewSyntaxError(null);
      }
      console.log("[Dashboard] Code view content updated via editing");
    },
    [codeViewFormat],
  );

  const handleSaveCodeContent = useCallback(
    async (content: string, skipLintCheck: boolean = false, confirmLargeReduction: boolean = false) => {
      if (isViewOnlyMember) {
        setShowProPromptType('edit');
        return;
      }

      if (!projectId) {
        console.error("[Dashboard] No projectId available for save");
        notificationService.error("Save Failed", "No project selected");
        return;
      }

      if (recovery.recoveryLocked) {
        notificationService.error(
          "Save Disabled",
          "This project is locked for recovery. Restore the previous version or confirm it looks right before saving.",
        );
        return;
      }

      if (codeViewTruncation || codeViewPage) {
        notificationService.error(
          "Save Disabled",
          "This file is too large to edit in Code View — only a preview is shown. Export the file, edit it externally, and re-upload.",
        );
        return;
      }

      if (codeViewFormat === 'rdfxml' || codeViewFormat === 'owlxml') {
        const parser = new DOMParser();
        const doc = parser.parseFromString(content, 'application/xml');
        const parseErrorEl = doc.querySelector('parsererror');
        if (parseErrorEl) {
          const rawErr = parseErrorEl.textContent || 'Invalid XML structure';
          const cleanErr = rawErr
            .replace(/^.*?error\s*:\s*/i, '')
            .replace(/^This page contains the following errors:\s*/i, '')
            .trim();
          console.error('[Dashboard] Client-side XML validation failed:', cleanErr);
          setCodeViewSyntaxError(cleanErr);
          notificationService.error('XML Validation Error', 'Fix the highlighted error before saving.');
          return;
        }
      } else if (codeViewFormat === 'turtle' || codeViewFormat === 'ntriples') {
        const trimmed = content.trim();
        if (trimmed && !trimmed.includes('.')) {
          const msg = 'Turtle/N-Triples content appears malformed: no statement-terminating dot (.) found.';
          setCodeViewSyntaxError(msg);
          notificationService.error('Validation Error', msg);
          return;
        }
      } else if (codeViewFormat === 'jsonld') {
        const err = validateJsonLdSyntax(content);
        if (err) {
          console.error('[Dashboard] Client-side JSON-LD validation failed:', err);
          setCodeViewSyntaxError(err);
          notificationService.error('JSON-LD Validation Error', 'Fix the highlighted error before saving.');
          return;
        }
      }

      if (!skipLintCheck) {
        const issues = lintOntologyContent(content, codeViewFormat);
        if (issues.length > 0) {
          setCodeViewLintIssues(issues);
          setCodeViewLintIsPostSaveWarning(false);
          lastCodeViewSaveContentRef.current = content;
          return;
        }
      }
      setCodeViewLintIssues([]);

      lastCodeViewSaveContentRef.current = content;
      setSavingCodeView(true);
        notificationService.info("Saving…", "Checking consistency and syncing changes.");
      try {
        console.log(
          "[Dashboard] Saving code view content to backend, format:",
          codeViewFormat,
          "size:",
          content.length,
        );
        const codeViewEffectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;
        const codeViewSaveParams = new URLSearchParams({
          userId: codeViewEffectiveUserId,
          username: user?.username || "Anonymous",
          ...(isDraftScopeActive() ? { draft: "true" } : {}),
        });
        let response: any;
        try {
          response = await apiClient.post(
            `/api/ontology/${projectId}/code-view-save?${codeViewSaveParams.toString()}`,
            {
              content: content,
              format: codeViewFormat,
              ...(codeViewSourceVersion != null ? { expectedSourceVersion: codeViewSourceVersion } : {}),
              ...(confirmLargeReduction ? { confirmLargeReduction: true } : {}),
            },
          );
        } catch (syncError: any) {
          if (syncError?.data?.errorType === "SUSPICIOUS_SIZE_REDUCTION") {
            console.warn("[Dashboard] code-view-save needs confirmation (large size reduction):", syncError?.data?.error);
            setCodeViewSaveConflict(false);
            setCodeViewLargeReduction({
              oldCount: Number(syncError?.data?.oldAxiomCount) || 0,
              newCount: Number(syncError?.data?.newAxiomCount) || 0,
            });
            return;
          }
          if (syncError?.status === 409 || syncError?.data?.conflictBlocked) {
            const conflictMsg =
              syncError?.data?.error ||
              "This ontology changed since you opened Code View — reload to see the latest version before saving.";
            console.warn("[Dashboard] code-view-save conflict:", conflictMsg);
            setCodeViewSaveConflict(true);
            setCodeViewSaveError(conflictMsg);
            return;
          }
          if (syncError?.data?.errorType === "SYNTAX_ERROR") {
            const syntaxMsg = syncError?.data?.error || "Invalid content — fix the highlighted error before saving.";
            console.warn("[Dashboard] code-view-save rejected (syntax):", syntaxMsg);
            setCodeViewSyntaxError(syntaxMsg);
            notificationService.error("Syntax Error", "Fix the highlighted error before saving.");
            return;
          }
          if (syncError?.data?.errorType === "INCONSISTENT_ONTOLOGY") {

            const inconsistentMsg = syncError?.data?.error || "Inconsistent: this change makes the ontology inconsistent.";
            console.warn("[Dashboard] code-view-save rejected (inconsistent):", inconsistentMsg);
            setCodeViewSaveConflict(false);
            setCodeViewSaveError(inconsistentMsg);
            return;
          }
          const errMsg = syncError?.message || "Failed to reach the save endpoint";
          console.error("[Dashboard] code-view-save request failed:", errMsg);
          setCodeViewSaveConflict(false);
          setCodeViewSaveError(toFriendlyErrorMessage(errMsg));
          return;
        }

        if (response.success) {
          console.log("[MUTATION:code-save] ✓ synced — refreshing hierarchy+properties");
          notificationService.success("Saved", "Code content saved and synced across all formats");
          setHasLocalCodeViewChanges(false);
          setCodeViewSyntaxError(null);
          setCodeViewSaveError(null);
          setCodeViewSaveConflict(false);
          if (response.sourceVersion != null) {
            setCodeViewSourceVersion(Number(response.sourceVersion));
          }
          refreshAfterBulkWriteRef.current("codeViewSave");
          window.dispatchEvent(
            new CustomEvent("ontologyChangesSaved", { detail: { projectId, draft: isDraftScopeActive() } }),
          );
          void (async () => {
            try {
              const followUpParams = new URLSearchParams({ userId: codeViewEffectiveUserId });
              if (isDraftScopeActive()) {
                followUpParams.set("draft", "true");
              }
              const result: any = await apiClient.get(
                `/api/ontology/${projectId}/unsatisfiable-classes-quick?${followUpParams.toString()}`,
              );
              if (result?.skipped === true) return;
              const unsatisfiableClasses: string[] = Array.isArray(result?.unsatisfiableClasses)
                ? result.unsatisfiableClasses
                : [];
              const stillAcknowledged = new Set(
                unsatisfiableClasses.filter((c) => acknowledgedUnsatisfiableRef.current.has(c)),
              );
              acknowledgedUnsatisfiableRef.current = stillAcknowledged;
              const newlyUnsatisfiable = unsatisfiableClasses.filter((c) => !stillAcknowledged.has(c));
              if (newlyUnsatisfiable.length > 0) {
                newlyUnsatisfiable.forEach((c) => acknowledgedUnsatisfiableRef.current.add(c));
                const contentLines = content.split("\n");
                setCodeViewLintIsPostSaveWarning(true);
                setCodeViewLintIssues(
                  newlyUnsatisfiable.map((className) => {
                    const localName = className.replace(/^.*[#/]/, "");
                    const idx = contentLines.findIndex((l) => l.includes(className) || l.includes(localName));
                    return {
                      line: idx >= 0 ? idx + 1 : 1,
                      severity: "warning",
                      message: `${localName} is unsatisfiable (equivalent to owl:Nothing) — it can never have any instances.`,
                      iri: className,
                    };
                  }),
                );
              }
            } catch {
            }
          })();
        } else {
          const errMsg = (response.error || "Failed to save content").replace(
            "Failed to save and sync code view: ",
            "",
          );
          console.error("[Dashboard] Save failed:", errMsg);
          setCodeViewSaveConflict(!!response.conflictBlocked);
          setCodeViewSaveError(errMsg);
        }
      } catch (error: any) {
        console.error("[Dashboard] Error saving code content:", error);
        setCodeViewSaveConflict(false);
        setCodeViewSaveError(toFriendlyErrorMessage(error.message || "Failed to save content to backend"));
      } finally {
        setSavingCodeView(false);
      }
    },
    [
      projectId,
      codeViewFormat,
      codeViewSourceVersion,
      isViewOnlyMember,
      codeViewTruncation,
      codeViewPage,
      recovery.recoveryLocked,
      setShowProPromptType,
      refreshClassHierarchy,
      refreshProperties,
      handleRefreshAnnotationProperties,
      handleRefreshIndividuals,
      handleRefreshDatatypes,
      silentRefreshMetadata,
    ],
  );

  const handleInsertCitationAtLocation = useCallback(
    async (lineNumber: number) => {
      if (!pendingCitation || !codeViewContent) {
        console.error("[Dashboard] Missing pendingCitation or codeViewContent");
        return;
      }

      const citationCacheScope = draftBodyFields();
      const isCurrentCitationView = () => {
        const view = citationViewRef.current;
        return view.projectId === projectId && view.codeViewFormat === codeViewFormat
          && draftBodyFields().userId === citationCacheScope.userId;
      };
      notificationService.info("Inserting Citation", "Adding citation to all formats...");

      let insertAtIndex = 0;

      try {
        const citationData = pendingCitation.data || pendingCitation;
        const citationKey = pendingCitation.key || `citation_${Date.now()}`;

        const lines = codeViewContent.split("\n");

        console.log("[Dashboard] Citation insertion triggered at line:", lineNumber);
        console.log("[Dashboard] Total lines in content:", lines.length);
        console.log("[Dashboard] Pending citation:", pendingCitation);
        console.log("[Dashboard] Citation data extracted:", citationData);

        insertAtIndex = Math.max(0, Math.min(lineNumber, lines.length));
        console.log("[Dashboard] Citation will be inserted at index:", insertAtIndex);

        const clickedLine = lines[Math.min(lineNumber, lines.length - 1)] || "";
        let referencedEntity = "";

        const rdfAboutMatch = clickedLine.match(/rdf:about="([^"]+)"/);
        const rdfIdMatch = clickedLine.match(/rdf:ID="([^"]+)"/);
        const rdfResourceMatch = clickedLine.match(/rdf:resource="([^"]+)"/);
        const owlXmlIriMatch = clickedLine.match(/\bIRI="([^"]+)"/);
        const owlXmlAbbrevMatch = clickedLine.match(/abbreviatedIRI="([^"]+)"/);
        const jsonLdIdMatch = clickedLine.match(/"@id"\s*:\s*"([^"]+)"/);

        const fullUriMatch = clickedLine.match(/<((?:https?|urn|file):[^\s>]+|[^\s>]*:\/\/[^\s>]+)>/);

        const prefixedNameMatch = clickedLine.match(/\b([a-zA-Z_][a-zA-Z0-9_-]*:[a-zA-Z_][a-zA-Z0-9_-]+)\b/);

        const manchesterDeclMatch = clickedLine.match(
          /(?:Class|Individual|ObjectProperty|DataProperty|AnnotationProperty|Datatype):\s*([<:][^\s]+|[a-zA-Z_][a-zA-Z0-9_:-]*)/,
        );

        const functionalEntityMatch = clickedLine.match(
          /(?:Declaration|ClassAssertion|ObjectPropertyAssertion|DataPropertyAssertion|AnnotationAssertion|SubClassOf|EquivalentClasses|DisjointClasses|SubObjectPropertyOf|EquivalentObjectProperties|SubDataPropertyOf|ObjectPropertyDomain|ObjectPropertyRange|DataPropertyDomain|DataPropertyRange|SameIndividual|DifferentIndividuals)\s*\(\s*(?:[^(]*\()?\s*([<][^>]+[>]|[a-zA-Z_][a-zA-Z0-9_-]*:[a-zA-Z_][a-zA-Z0-9_-]*)/,
        );

        const owlAxiomMatch = clickedLine.match(
          /(?:owl:equivalentClass|owl:disjointWith|rdfs:subClassOf|rdfs:subPropertyOf|owl:inverseOf|owl:propertyChainAxiom|owl:hasKey)\s+([<][^>]+[>]|[a-zA-Z_][a-zA-Z0-9_-]*:[a-zA-Z_][a-zA-Z0-9_-]*)/,
        );

        const restrictionMatch = clickedLine.match(
          /(?:owl:onProperty|owl:someValuesFrom|owl:allValuesFrom|owl:hasValue|owl:onClass|owl:onDataRange|owl:minCardinality|owl:maxCardinality|owl:cardinality|owl:minQualifiedCardinality|owl:maxQualifiedCardinality|owl:qualifiedCardinality)\s+([<][^>]+[>]|[a-zA-Z_][a-zA-Z0-9_-]*:[a-zA-Z_][a-zA-Z0-9_-]*|\d+)/,
        );

        const annotationMatch = clickedLine.match(
          /(?:rdfs:label|rdfs:comment|rdfs:seeAlso|rdfs:isDefinedBy|owl:versionInfo|dc:title|dc:description|dc:creator|skos:prefLabel|skos:altLabel|skos:definition|skos:example|skos:note)\s+(?:"[^"]*"|([<][^>]+[>]|[a-zA-Z_][a-zA-Z0-9_-]*:[a-zA-Z_][a-zA-Z0-9_-]*))/,
        );

        const swrlMatch = clickedLine.match(
          /(?:swrl:body|swrl:head|swrl:argument1|swrl:argument2|swrl:classPredicate|swrl:propertyPredicate)\s+([<][^>]+[>]|[a-zA-Z_][a-zA-Z0-9_-]*:[a-zA-Z_][a-zA-Z0-9_-]*)/,
        );

        const xmlOwlElementMatch = clickedLine.match(
          /<owl:(Class|ObjectProperty|DatatypeProperty|AnnotationProperty|NamedIndividual|Restriction|AllDifferent|AllDisjointClasses|AllDisjointProperties|NegativePropertyAssertion|Datatype|FunctionalProperty|InverseFunctionalProperty|TransitiveProperty|SymmetricProperty|AsymmetricProperty|ReflexiveProperty|IrreflexiveProperty)/,
        );

        const importMatch = clickedLine.match(/(?:owl:imports|Import)\s*[:(]?\s*<([^>]+)>/);

        const datatypeMatch = clickedLine.match(
          /\^\^([<][^>]+[>]|xsd:[a-zA-Z]+|[a-zA-Z_][a-zA-Z0-9_-]*:[a-zA-Z_][a-zA-Z0-9_-]*)/,
        );

        const ntriplesSubjectMatch = clickedLine.match(/^([<][^>]+[>])\s+[<]/);

        console.log("[Dashboard] Entity extraction patterns - checking in priority order...");
        console.log("[Dashboard] Clicked line:", clickedLine.substring(0, 150));

        if (rdfAboutMatch) {
          referencedEntity = rdfAboutMatch[1];
          console.log("[Dashboard] ✓ Extracted from rdf:about:", referencedEntity);
        } else if (rdfIdMatch) {
          referencedEntity = rdfIdMatch[1];
          console.log("[Dashboard] ✓ Extracted from rdf:ID:", referencedEntity);
        } else if (owlXmlIriMatch) {
          referencedEntity = owlXmlIriMatch[1];
          console.log("[Dashboard] ✓ Extracted from IRI attribute:", referencedEntity);
        } else if (owlXmlAbbrevMatch) {
          referencedEntity = owlXmlAbbrevMatch[1];
          console.log("[Dashboard] ✓ Extracted from abbreviatedIRI:", referencedEntity);
        } else if (rdfResourceMatch) {
          referencedEntity = rdfResourceMatch[1];
          console.log("[Dashboard] ✓ Extracted from rdf:resource:", referencedEntity);
        } else if (jsonLdIdMatch) {
          referencedEntity = jsonLdIdMatch[1];
          console.log("[Dashboard] ✓ Extracted from JSON-LD @id:", referencedEntity);
        }
        else if (importMatch) {
          referencedEntity = importMatch[1];
          console.log("[Dashboard] ✓ Extracted from import declaration:", referencedEntity);
        }
        else if (fullUriMatch) {
          referencedEntity = fullUriMatch[1];
          console.log("[Dashboard] ✓ Extracted full URI from angle brackets:", referencedEntity);
        }
        else if (ntriplesSubjectMatch) {
          referencedEntity = ntriplesSubjectMatch[1].replace(/^</, "").replace(/>$/, "");
          console.log("[Dashboard] ✓ Extracted from N-Triples subject:", referencedEntity);
        }
        else if (manchesterDeclMatch) {
          referencedEntity = manchesterDeclMatch[1].replace(/^[<:]/, "").replace(/>$/, "");
          console.log("[Dashboard] ✓ Extracted from Manchester declaration:", referencedEntity);
        } else if (functionalEntityMatch) {
          referencedEntity = functionalEntityMatch[1].replace(/^</, "").replace(/>$/, "");
          console.log("[Dashboard] ✓ Extracted from Functional syntax:", referencedEntity);
        }
        else if (owlAxiomMatch) {
          referencedEntity = owlAxiomMatch[1].replace(/^</, "").replace(/>$/, "");
          console.log("[Dashboard] ✓ Extracted from OWL axiom:", referencedEntity);
        } else if (restrictionMatch && !restrictionMatch[1].match(/^\d+$/)) {
          referencedEntity = restrictionMatch[1].replace(/^</, "").replace(/>$/, "");
          console.log("[Dashboard] ✓ Extracted from restriction:", referencedEntity);
        } else if (annotationMatch && annotationMatch[1]) {
          referencedEntity = annotationMatch[1].replace(/^</, "").replace(/>$/, "");
          console.log("[Dashboard] ✓ Extracted from annotation:", referencedEntity);
        } else if (swrlMatch) {
          referencedEntity = swrlMatch[1].replace(/^</, "").replace(/>$/, "");
          console.log("[Dashboard] ✓ Extracted from SWRL rule:", referencedEntity);
        }
        else if (prefixedNameMatch) {
          referencedEntity = prefixedNameMatch[1];
          console.log("[Dashboard] ✓ Extracted prefixed name:", referencedEntity);
        }
        else if (xmlOwlElementMatch) {
          console.log("[Dashboard] Found OWL XML element tag, looking for nearby entity...");
          const nearbyLines = lines
            .slice(Math.max(0, lineNumber - 2), Math.min(lines.length, lineNumber + 3))
            .join(" ");
          const nearbyAbout = nearbyLines.match(/rdf:about="([^"]+)"/);
          const nearbyId = nearbyLines.match(/rdf:ID="([^"]+)"/);
          if (nearbyAbout) {
            referencedEntity = nearbyAbout[1];
            console.log("[Dashboard] ✓ Extracted from nearby rdf:about:", referencedEntity);
          } else if (nearbyId) {
            referencedEntity = nearbyId[1];
            console.log("[Dashboard] ✓ Extracted from nearby rdf:ID:", referencedEntity);
          }
        }

        if (!referencedEntity) {
          console.log("[Dashboard] ✗ No entity found from primary patterns, trying fallbacks...");
        }

        if (!referencedEntity) {
          const anyIriMatch = clickedLine.match(/<((?:https?|urn|file):[^\s>]+|[^\s>]*:\/\/[^\s>]+)>/);
          if (anyIriMatch) {
            referencedEntity = anyIriMatch[1];
            console.log("[Dashboard] FALLBACK: Extracted IRI from angle brackets:", referencedEntity);
          }

          if (!referencedEntity) {
            const anyPrefixedMatch = clickedLine.match(/\b([a-zA-Z_][a-zA-Z0-9_-]*:[a-zA-Z_][a-zA-Z0-9_-]+)\b/);
            if (
              anyPrefixedMatch &&
              !anyPrefixedMatch[1].startsWith("http:") &&
              !anyPrefixedMatch[1].startsWith("https:")
            ) {
              referencedEntity = anyPrefixedMatch[1];
              console.log("[Dashboard] FALLBACK: Extracted prefixed name:", referencedEntity);
            }
          }

          if (!referencedEntity && lineNumber >= 0) {
            console.log("[Dashboard] SUPER FALLBACK: Searching nearby lines (±3) for entity URL...");
            const contextLines = lines.slice(Math.max(0, lineNumber - 3), Math.min(lines.length, lineNumber + 3));
            for (let i = 0; i < contextLines.length; i++) {
              const contextLine = contextLines[i];
              const contextAbout = contextLine.match(/rdf:about="([^"]+)"/);
              const contextIri = contextLine.match(/IRI="([^"]+)"/);
              const contextResource = contextLine.match(/rdf:resource="([^"]+)"/);

              if (contextAbout) {
                referencedEntity = contextAbout[1];
                console.log(
                  `[Dashboard] SUPER FALLBACK: Found rdf:about in line ${lineNumber - 3 + i}:`,
                  referencedEntity,
                );
                break;
              } else if (contextIri) {
                referencedEntity = contextIri[1];
                console.log(`[Dashboard] SUPER FALLBACK: Found IRI in line ${lineNumber - 3 + i}:`, referencedEntity);
                break;
              } else if (contextResource) {
                referencedEntity = contextResource[1];
                console.log(
                  `[Dashboard] SUPER FALLBACK: Found rdf:resource in line ${lineNumber - 3 + i}:`,
                  referencedEntity,
                );
                break;
              }
            }

            if (!referencedEntity) {
              for (let i = 0; i < contextLines.length; i++) {
                const contextLine = contextLines[i];
                const contextIri = contextLine.match(/<((?:https?|urn|file):[^\s>]+|[^\s>]*:\/\/[^\s>]+)>/);
                if (contextIri) {
                  referencedEntity = contextIri[1];
                  console.log("[Dashboard] SUPER FALLBACK: Found IRI in nearby line:", referencedEntity);
                  break;
                }
                const contextPrefixed = contextLine.match(/\b([a-zA-Z_][a-zA-Z0-9_-]*:[a-zA-Z_][a-zA-Z0-9_-]*)\b/);
                if (
                  contextPrefixed &&
                  !contextPrefixed[1].startsWith("http:") &&
                  !contextPrefixed[1].startsWith("https:")
                ) {
                  referencedEntity = contextPrefixed[1];
                  console.log("[Dashboard] SUPER FALLBACK: Found prefixed name in nearby line:", referencedEntity);
                  break;
                }
              }
            }
          }
        }

        console.log("[Dashboard] ========== ENTITY EXTRACTION DEBUG ==========");
        console.log("[Dashboard] Clicked line content:", clickedLine);
        console.log("[Dashboard] Format:", codeViewFormat);
        console.log("[Dashboard] Referenced entity extracted:", referencedEntity || "(none detected)");
        console.log("[Dashboard] =============================================");

        const escapeTurtle = (str: string): string => {
          if (!str) return "";
          return str
            .replace(/\\/g, "\\\\")
            .replace(/"/g, '\\"')
            .replace(/\n/g, "\\n")
            .replace(/\r/g, "\\r")
            .replace(/\t/g, "\\t");
        };

        const escapeXml = (str: string): string => {
          if (!str) return "";
          return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&apos;");
        };

        const title = citationData.title || "Untitled";
        const authors =
          citationData.creators?.map((c: any) => `${c.firstName || ""} ${c.lastName || ""}`.trim()).join(", ") ||
          "Unknown";
        const year = citationData.date ? citationData.date.match(/\d{4}/)?.[0] || "" : "";
        const doi = citationData.DOI || citationData.doi || "";
        const url = citationData.url || "";
        const abstractNote = citationData.abstractNote || "";
        const publicationTitle = citationData.publicationTitle || "";
        const volume = citationData.volume || "";
        const issue = citationData.issue || "";
        const pages = citationData.pages || "";
        const publisher = citationData.publisher || "";
        const itemType = citationData.itemType || "document";
        const tags = citationData.tags?.map((t: any) => t.tag || t).filter(Boolean) || [];
        const isbn = citationData.ISBN || "";
        const issn = citationData.ISSN || "";
        const language = citationData.language || "";
        const rights = citationData.rights || "";

        const citationLines: string[] = [];

        if (codeViewFormat === "turtle" || codeViewFormat === "ntriples") {
          citationLines.push("");
          citationLines.push("###  Citation: " + escapeTurtle(title));
          citationLines.push(
            `<urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}> rdf:type owl:NamedIndividual ,`,
          );
          citationLines.push("         prov:Entity ;");
          citationLines.push(`    dc:title "${escapeTurtle(title)}" ;`);
          citationLines.push(`    dc:creator "${escapeTurtle(authors)}" ;`);

          if (year) {
            citationLines.push(`    dc:date "${year}"^^xsd:gYear ;`);
          }

          if (publicationTitle) {
            citationLines.push(`    dc:source "${escapeTurtle(publicationTitle)}" ;`);
          }

          if (publisher) {
            citationLines.push(`    dc:publisher "${escapeTurtle(publisher)}" ;`);
          }

          if (doi) {
            citationLines.push(`    dc:identifier "doi:${escapeTurtle(doi)}" ;`);
            citationLines.push(`    bibo:doi "${escapeTurtle(doi)}" ;`);
          }

          if (isbn) {
            citationLines.push(`    bibo:isbn "${escapeTurtle(isbn)}" ;`);
          }

          if (issn) {
            citationLines.push(`    bibo:issn "${escapeTurtle(issn)}" ;`);
          }

          if (url) {
            citationLines.push(`    foaf:homepage <${url}> ;`);
          }

          if (volume) {
            citationLines.push(`    bibo:volume "${escapeTurtle(volume)}" ;`);
          }

          if (issue) {
            citationLines.push(`    bibo:issue "${escapeTurtle(issue)}" ;`);
          }

          if (pages) {
            citationLines.push(`    bibo:pages "${escapeTurtle(pages)}" ;`);
          }

          if (language) {
            citationLines.push(`    dc:language "${escapeTurtle(language)}" ;`);
          }

          if (rights) {
            citationLines.push(`    dc:rights "${escapeTurtle(rights)}" ;`);
          }

          if (itemType) {
            citationLines.push(`    dc:type "${escapeTurtle(itemType)}" ;`);
          }

          if (tags.length > 0) {
            tags.forEach((tag: string) => {
              citationLines.push(`    dc:subject "${escapeTurtle(tag)}" ;`);
            });
          }

          if (abstractNote) {
            citationLines.push(`    dc:description "${escapeTurtle(abstractNote)}" ;`);
          }

          citationLines[citationLines.length - 1] = citationLines[citationLines.length - 1].replace(/ ;$/, " .");
          citationLines.push("");
        } else if (codeViewFormat === "manchester") {
          const escManchester = (s: string) => s.replace(/"/g, '\\"').replace(/\n/g, " ");
          citationLines.push("");
          citationLines.push(`# Citation: ${title}`);
          citationLines.push(`Individual: <urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}>`);
          citationLines.push(`    Types: prov:Entity`);
          citationLines.push(`    Annotations:`);
          citationLines.push(`        dc:title "${escManchester(title)}",`);
          citationLines.push(
            `        dc:creator "${escManchester(authors)}"${year || publicationTitle || doi || abstractNote ? "," : ""}`,
          );
          if (year)
            citationLines.push(
              `        dc:date "${year}"^^xsd:gYear${publicationTitle || doi || abstractNote ? "," : ""}`,
            );
          if (publicationTitle)
            citationLines.push(
              `        dc:source "${escManchester(publicationTitle)}"${doi || abstractNote ? "," : ""}`,
            );
          if (publisher)
            citationLines.push(`        dc:publisher "${escManchester(publisher)}"${doi || abstractNote ? "," : ""}`);
          if (doi) citationLines.push(`        bibo:doi "${escManchester(doi)}"${abstractNote ? "," : ""}`);
          if (url) citationLines.push(`        foaf:homepage <${url}>${abstractNote ? "," : ""}`);
          if (abstractNote) citationLines.push(`        dc:description "${escManchester(abstractNote)}"`);
          citationLines.push("");
        } else if (codeViewFormat === "functional") {
          const escFunc = (s: string) => s.replace(/"/g, '\\"').replace(/\n/g, " ");
          const citUri = `<urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}>`;
          citationLines.push("");
          citationLines.push(`# Citation: ${title}`);
          citationLines.push(`Declaration(NamedIndividual(${citUri}))`);
          citationLines.push(`ClassAssertion(<http://www.w3.org/ns/prov#Entity> ${citUri})`);
          citationLines.push(
            `AnnotationAssertion(<http://purl.org/dc/elements/1.1/title> ${citUri} "${escFunc(title)}")`,
          );
          citationLines.push(
            `AnnotationAssertion(<http://purl.org/dc/elements/1.1/creator> ${citUri} "${escFunc(authors)}")`,
          );
          if (year)
            citationLines.push(
              `AnnotationAssertion(<http://purl.org/dc/elements/1.1/date> ${citUri} "${year}"^^xsd:gYear)`,
            );
          if (publicationTitle)
            citationLines.push(
              `AnnotationAssertion(<http://purl.org/dc/elements/1.1/source> ${citUri} "${escFunc(publicationTitle)}")`,
            );
          if (publisher)
            citationLines.push(
              `AnnotationAssertion(<http://purl.org/dc/elements/1.1/publisher> ${citUri} "${escFunc(publisher)}")`,
            );
          if (doi)
            citationLines.push(`AnnotationAssertion(<http://purl.org/ontology/bibo/doi> ${citUri} "${escFunc(doi)}")`);
          if (url) citationLines.push(`AnnotationAssertion(<http://xmlns.com/foaf/0.1/homepage> ${citUri} <${url}>)`);
          if (abstractNote)
            citationLines.push(
              `AnnotationAssertion(<http://purl.org/dc/elements/1.1/description> ${citUri} "${escFunc(abstractNote)}")`,
            );
          citationLines.push("");
        } else if (codeViewFormat === "owlxml") {
          citationLines.push("");
          citationLines.push(`    <!-- Citation: ${escapeXml(title)} -->`);
          citationLines.push(`    <Declaration>`);
          citationLines.push(
            `        <NamedIndividual IRI="urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}"/>`,
          );
          citationLines.push(`    </Declaration>`);
          citationLines.push(`    <ClassAssertion>`);
          citationLines.push(`        <Class IRI="http://www.w3.org/ns/prov#Entity"/>`);
          citationLines.push(
            `        <NamedIndividual IRI="urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}"/>`,
          );
          citationLines.push(`    </ClassAssertion>`);
          citationLines.push(`    <AnnotationAssertion>`);
          citationLines.push(`        <AnnotationProperty IRI="http://purl.org/dc/elements/1.1/title"/>`);
          citationLines.push(`        <IRI>urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}</IRI>`);
          citationLines.push(`        <Literal>${escapeXml(title)}</Literal>`);
          citationLines.push(`    </AnnotationAssertion>`);
          citationLines.push(`    <AnnotationAssertion>`);
          citationLines.push(`        <AnnotationProperty IRI="http://purl.org/dc/elements/1.1/creator"/>`);
          citationLines.push(`        <IRI>urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}</IRI>`);
          citationLines.push(`        <Literal>${escapeXml(authors)}</Literal>`);
          citationLines.push(`    </AnnotationAssertion>`);
          if (year) {
            citationLines.push(`    <AnnotationAssertion>`);
            citationLines.push(`        <AnnotationProperty IRI="http://purl.org/dc/elements/1.1/date"/>`);
            citationLines.push(`        <IRI>urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}</IRI>`);
            citationLines.push(
              `        <Literal datatypeIRI="http://www.w3.org/2001/XMLSchema#gYear">${year}</Literal>`,
            );
            citationLines.push(`    </AnnotationAssertion>`);
          }
          if (doi) {
            citationLines.push(`    <AnnotationAssertion>`);
            citationLines.push(`        <AnnotationProperty IRI="http://purl.org/ontology/bibo/doi"/>`);
            citationLines.push(`        <IRI>urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}</IRI>`);
            citationLines.push(`        <Literal>${escapeXml(doi)}</Literal>`);
            citationLines.push(`    </AnnotationAssertion>`);
          }
          if (abstractNote) {
            citationLines.push(`    <AnnotationAssertion>`);
            citationLines.push(`        <AnnotationProperty IRI="http://purl.org/dc/elements/1.1/description"/>`);
            citationLines.push(`        <IRI>urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}</IRI>`);
            citationLines.push(`        <Literal>${escapeXml(abstractNote)}</Literal>`);
            citationLines.push(`    </AnnotationAssertion>`);
          }
          citationLines.push("");
        } else if (codeViewFormat === "rdfxml") {
          citationLines.push("");
          citationLines.push(`    <!-- Citation: ${escapeXml(title)} -->`);
          citationLines.push(
            `    <owl:NamedIndividual rdf:about="urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}">`,
          );
          citationLines.push(`        <rdf:type rdf:resource="http://www.w3.org/ns/prov#Entity"/>`);
          citationLines.push(`        <dc:title>${escapeXml(title)}</dc:title>`);
          citationLines.push(`        <dc:creator>${escapeXml(authors)}</dc:creator>`);

          if (year) {
            citationLines.push(
              `        <dc:date rdf:datatype="http://www.w3.org/2001/XMLSchema#gYear">${year}</dc:date>`,
            );
          }

          if (publicationTitle) {
            citationLines.push(`        <dc:source>${escapeXml(publicationTitle)}</dc:source>`);
          }

          if (publisher) {
            citationLines.push(`        <dc:publisher>${escapeXml(publisher)}</dc:publisher>`);
          }

          if (doi) {
            citationLines.push(`        <dc:identifier>doi:${escapeXml(doi)}</dc:identifier>`);
            citationLines.push(
              `        <bibo:doi xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(doi)}</bibo:doi>`,
            );
          }

          if (isbn) {
            citationLines.push(
              `        <bibo:isbn xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(isbn)}</bibo:isbn>`,
            );
          }

          if (issn) {
            citationLines.push(
              `        <bibo:issn xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(issn)}</bibo:issn>`,
            );
          }

          if (url) {
            citationLines.push(`        <foaf:homepage rdf:resource="${escapeXml(url)}"/>`);
          }

          if (volume) {
            citationLines.push(
              `        <bibo:volume xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(volume)}</bibo:volume>`,
            );
          }

          if (issue) {
            citationLines.push(
              `        <bibo:issue xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(issue)}</bibo:issue>`,
            );
          }

          if (pages) {
            citationLines.push(
              `        <bibo:pages xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(pages)}</bibo:pages>`,
            );
          }

          if (language) {
            citationLines.push(`        <dc:language>${escapeXml(language)}</dc:language>`);
          }

          if (rights) {
            citationLines.push(`        <dc:rights>${escapeXml(rights)}</dc:rights>`);
          }

          if (itemType) {
            citationLines.push(`        <dc:type>${escapeXml(itemType)}</dc:type>`);
          }

          if (tags.length > 0) {
            tags.forEach((tag: string) => {
              citationLines.push(`        <dc:subject>${escapeXml(tag)}</dc:subject>`);
            });
          }

          if (abstractNote) {
            citationLines.push(`        <dc:description>${escapeXml(abstractNote)}</dc:description>`);
          }

          citationLines.push(`    </owl:NamedIndividual>`);
          citationLines.push("");
        }

        console.log("[Dashboard] Inserting full citation details at index:", insertAtIndex);
        console.log("[Dashboard] Citation lines count:", citationLines.length);
        console.log("[Dashboard] Total lines before insertion:", lines.length);

        let modifiedContent: string;

        if (codeViewFormat === "jsonld") {
          const citationNode = buildZoteroCitationNode({
            key: citationKey,
            title,
            authors,
            year,
            doi,
            url,
            abstractNote,
            publicationTitle,
            volume,
            issue,
            pages,
            publisher,
            itemType,
            tags,
            isbn,
            issn,
            language,
            rights,
          });
          const afterIndex = findGraphInsertionIndex(codeViewContent, lineNumber);
          modifiedContent = insertCitationNodeIntoJsonLd(codeViewContent, citationNode, afterIndex);
          console.log("[Dashboard] JSON-LD citation node inserted into @graph after index", afterIndex ?? "(end)");
        } else {
          if (codeViewFormat === "rdfxml" || codeViewFormat === "owlxml") {
            let rootElementLine = -1;
            for (let i = 0; i < Math.min(50, lines.length); i++) {
              const trimmed = lines[i].trim();
              if (
                trimmed.startsWith("<rdf:RDF") ||
                trimmed.startsWith("<Ontology") ||
                trimmed.startsWith("<owl:Ontology")
              ) {
                rootElementLine = i;
                break;
              }
            }

            let rootTagCloseLine = rootElementLine;
            if (rootElementLine >= 0) {
              for (let j = rootElementLine; j < Math.min(rootElementLine + 100, lines.length); j++) {
                if (lines[j].includes(">")) {
                  const lastQuote = lines[j].lastIndexOf('"');
                  const lastGt = lines[j].lastIndexOf(">");
                  if (lastGt > lastQuote || lastQuote === -1) {
                    rootTagCloseLine = j;
                    break;
                  }
                }
              }
            }

            if (rootElementLine >= 0 && insertAtIndex <= rootTagCloseLine) {
              insertAtIndex = rootTagCloseLine + 1;
              console.log(
                `[Dashboard] ${codeViewFormat.toUpperCase()}: Adjusted insertion to line`,
                insertAtIndex,
                "to respect XML structure",
              );
            }

            for (let i = lines.length - 1; i >= Math.max(0, lines.length - 10); i--) {
              const trimmed = lines[i].trim();
              if (trimmed === "</rdf:RDF>" || trimmed === "</Ontology>" || trimmed === "</owl:Ontology>") {
                if (insertAtIndex > i) {
                  insertAtIndex = i;
                  console.log(
                    `[Dashboard] ${codeViewFormat.toUpperCase()}: Adjusted insertion to line`,
                    insertAtIndex,
                    "to stay inside root element",
                  );
                }
                break;
              }
            }
          }

          console.log("[Dashboard] Final insertion index after adjustments:", insertAtIndex);

          lines.splice(insertAtIndex, 0, ...citationLines);

          console.log("[Dashboard] Total lines after insertion:", lines.length);

          modifiedContent = lines.join("\n");
        }
        console.log("[Dashboard] Modified content length:", modifiedContent.length, "bytes");

        console.log(
          "[Dashboard] Inserting citation - current format at line",
          insertAtIndex,
          ", other formats near entity:",
          referencedEntity || "(none)",
        );

        const allFormats = ["turtle", "rdfxml", "ntriples", "owlxml", "manchester", "functional", "jsonld"] as const;
        const otherFormats = allFormats.filter((f) => f !== codeViewFormat);

        function generateTurtleCitationBlock(): string[] {
          const citLines: string[] = [];
          citLines.push("");
          citLines.push("###  Citation: " + escapeTurtle(title));
          citLines.push(`<urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}> rdf:type owl:NamedIndividual ,`);
          citLines.push("         prov:Entity ;");
          citLines.push(`    dc:title "${escapeTurtle(title)}" ;`);
          citLines.push(`    dc:creator "${escapeTurtle(authors)}" ;`);
          if (year) citLines.push(`    dc:date "${year}"^^xsd:gYear ;`);
          if (publicationTitle) citLines.push(`    dc:source "${escapeTurtle(publicationTitle)}" ;`);
          if (publisher) citLines.push(`    dc:publisher "${escapeTurtle(publisher)}" ;`);
          if (doi) {
            citLines.push(`    dc:identifier "doi:${escapeTurtle(doi)}" ;`);
            citLines.push(`    bibo:doi "${escapeTurtle(doi)}" ;`);
          }
          if (isbn) citLines.push(`    bibo:isbn "${escapeTurtle(isbn)}" ;`);
          if (issn) citLines.push(`    bibo:issn "${escapeTurtle(issn)}" ;`);
          if (url) citLines.push(`    foaf:homepage <${url}> ;`);
          if (volume) citLines.push(`    bibo:volume "${escapeTurtle(volume)}" ;`);
          if (issue) citLines.push(`    bibo:issue "${escapeTurtle(issue)}" ;`);
          if (pages) citLines.push(`    bibo:pages "${escapeTurtle(pages)}" ;`);
          if (language) citLines.push(`    dc:language "${escapeTurtle(language)}" ;`);
          if (rights) citLines.push(`    dc:rights "${escapeTurtle(rights)}" ;`);
          if (itemType) citLines.push(`    dc:type "${escapeTurtle(itemType)}" ;`);
          tags.forEach((tag: string) => {
            citLines.push(`    dc:subject "${escapeTurtle(tag)}" ;`);
          });
          if (abstractNote) citLines.push(`    dc:description "${escapeTurtle(abstractNote)}" ;`);
          citLines[citLines.length - 1] = citLines[citLines.length - 1].replace(/ ;$/, " .");
          citLines.push("");
          return citLines;
        }

        function generateRdfXmlCitationBlock(): string[] {
          const citLines: string[] = [];
          citLines.push("");
          citLines.push(`    <!-- Citation: ${escapeXml(title)} -->`);
          citLines.push(
            `    <owl:NamedIndividual rdf:about="urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}">`,
          );
          citLines.push(`        <rdf:type rdf:resource="http://www.w3.org/ns/prov#Entity"/>`);
          citLines.push(`        <dc:title>${escapeXml(title)}</dc:title>`);
          citLines.push(`        <dc:creator>${escapeXml(authors)}</dc:creator>`);
          if (year)
            citLines.push(`        <dc:date rdf:datatype="http://www.w3.org/2001/XMLSchema#gYear">${year}</dc:date>`);
          if (publicationTitle) citLines.push(`        <dc:source>${escapeXml(publicationTitle)}</dc:source>`);
          if (publisher) citLines.push(`        <dc:publisher>${escapeXml(publisher)}</dc:publisher>`);
          if (doi) {
            citLines.push(`        <dc:identifier>doi:${escapeXml(doi)}</dc:identifier>`);
            citLines.push(`        <bibo:doi xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(doi)}</bibo:doi>`);
          }
          if (isbn)
            citLines.push(
              `        <bibo:isbn xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(isbn)}</bibo:isbn>`,
            );
          if (issn)
            citLines.push(
              `        <bibo:issn xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(issn)}</bibo:issn>`,
            );
          if (url) citLines.push(`        <foaf:homepage rdf:resource="${escapeXml(url)}"/>`);
          if (volume)
            citLines.push(
              `        <bibo:volume xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(volume)}</bibo:volume>`,
            );
          if (issue)
            citLines.push(
              `        <bibo:issue xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(issue)}</bibo:issue>`,
            );
          if (pages)
            citLines.push(
              `        <bibo:pages xmlns:bibo="http://purl.org/ontology/bibo/">${escapeXml(pages)}</bibo:pages>`,
            );
          if (language) citLines.push(`        <dc:language>${escapeXml(language)}</dc:language>`);
          if (rights) citLines.push(`        <dc:rights>${escapeXml(rights)}</dc:rights>`);
          if (itemType) citLines.push(`        <dc:type>${escapeXml(itemType)}</dc:type>`);
          tags.forEach((tag: string) => {
            citLines.push(`        <dc:subject>${escapeXml(tag)}</dc:subject>`);
          });
          if (abstractNote) citLines.push(`        <dc:description>${escapeXml(abstractNote)}</dc:description>`);
          citLines.push(`    </owl:NamedIndividual>`);
          citLines.push("");
          return citLines;
        }

        function generateNTriplesCitationBlock(): string[] {
          const citLines: string[] = [];
          const uri = `<urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}>`;
          const escNt = (s: string) =>
            s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r");
          citLines.push("");
          citLines.push(`# Citation: ${title}`);
          citLines.push(
            `${uri} <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#NamedIndividual> .`,
          );
          citLines.push(
            `${uri} <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/ns/prov#Entity> .`,
          );
          citLines.push(`${uri} <http://purl.org/dc/elements/1.1/title> "${escNt(title)}" .`);
          citLines.push(`${uri} <http://purl.org/dc/elements/1.1/creator> "${escNt(authors)}" .`);
          if (year)
            citLines.push(
              `${uri} <http://purl.org/dc/elements/1.1/date> "${year}"^^<http://www.w3.org/2001/XMLSchema#gYear> .`,
            );
          if (publicationTitle)
            citLines.push(`${uri} <http://purl.org/dc/elements/1.1/source> "${escNt(publicationTitle)}" .`);
          if (publisher) citLines.push(`${uri} <http://purl.org/dc/elements/1.1/publisher> "${escNt(publisher)}" .`);
          if (doi) {
            citLines.push(`${uri} <http://purl.org/dc/elements/1.1/identifier> "doi:${escNt(doi)}" .`);
            citLines.push(`${uri} <http://purl.org/ontology/bibo/doi> "${escNt(doi)}" .`);
          }
          if (isbn) citLines.push(`${uri} <http://purl.org/ontology/bibo/isbn> "${escNt(isbn)}" .`);
          if (url) citLines.push(`${uri} <http://xmlns.com/foaf/0.1/homepage> <${url}> .`);
          if (abstractNote)
            citLines.push(`${uri} <http://purl.org/dc/elements/1.1/description> "${escNt(abstractNote)}" .`);
          citLines.push("");
          return citLines;
        }

        function generateManchesterCitationBlock(): string[] {
          const citLines: string[] = [];
          const escManchester = (s: string) => s.replace(/"/g, '\\"').replace(/\n/g, " ");
          citLines.push("");
          citLines.push(`# Citation: ${title}`);
          citLines.push(`Individual: <urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}>`);
          citLines.push(`    Types: prov:Entity`);
          citLines.push(`    Annotations:`);
          citLines.push(`        dc:title "${escManchester(title)}",`);
          citLines.push(
            `        dc:creator "${escManchester(authors)}"${year || publicationTitle || doi || abstractNote ? "," : ""}`,
          );
          if (year)
            citLines.push(`        dc:date "${year}"^^xsd:gYear${publicationTitle || doi || abstractNote ? "," : ""}`);
          if (publicationTitle)
            citLines.push(`        dc:source "${escManchester(publicationTitle)}"${doi || abstractNote ? "," : ""}`);
          if (doi) citLines.push(`        bibo:doi "${escManchester(doi)}"${abstractNote ? "," : ""}`);
          if (abstractNote) citLines.push(`        dc:description "${escManchester(abstractNote)}"`);
          citLines.push("");
          return citLines;
        }

        function generateFunctionalCitationBlock(): string[] {
          const citLines: string[] = [];
          const escFunc = (s: string) => s.replace(/"/g, '\\"').replace(/\n/g, " ");
          const citUri = `<urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}>`;
          citLines.push("");
          citLines.push(`# Citation: ${title}`);
          citLines.push(`Declaration(NamedIndividual(${citUri}))`);
          citLines.push(`ClassAssertion(<http://www.w3.org/ns/prov#Entity> ${citUri})`);
          citLines.push(`AnnotationAssertion(<http://purl.org/dc/elements/1.1/title> ${citUri} "${escFunc(title)}")`);
          citLines.push(
            `AnnotationAssertion(<http://purl.org/dc/elements/1.1/creator> ${citUri} "${escFunc(authors)}")`,
          );
          if (year)
            citLines.push(`AnnotationAssertion(<http://purl.org/dc/elements/1.1/date> ${citUri} "${year}"^^xsd:gYear)`);
          if (publicationTitle)
            citLines.push(
              `AnnotationAssertion(<http://purl.org/dc/elements/1.1/source> ${citUri} "${escFunc(publicationTitle)}")`,
            );
          if (doi)
            citLines.push(`AnnotationAssertion(<http://purl.org/ontology/bibo/doi> ${citUri} "${escFunc(doi)}")`);
          if (abstractNote)
            citLines.push(
              `AnnotationAssertion(<http://purl.org/dc/elements/1.1/description> ${citUri} "${escFunc(abstractNote)}")`,
            );
          citLines.push("");
          return citLines;
        }

        function generateOwlXmlCitationBlock(): string[] {
          const citLines: string[] = [];
          citLines.push("");
          citLines.push(`    <!-- Citation: ${escapeXml(title)} -->`);
          citLines.push(`    <Declaration>`);
          citLines.push(`        <NamedIndividual IRI="urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}"/>`);
          citLines.push(`    </Declaration>`);
          citLines.push(`    <ClassAssertion>`);
          citLines.push(`        <Class IRI="http://www.w3.org/ns/prov#Entity"/>`);
          citLines.push(`        <NamedIndividual IRI="urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}"/>`);
          citLines.push(`    </ClassAssertion>`);
          citLines.push(`    <AnnotationAssertion>`);
          citLines.push(`        <AnnotationProperty IRI="http://purl.org/dc/elements/1.1/title"/>`);
          citLines.push(`        <IRI>urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}</IRI>`);
          citLines.push(`        <Literal>${escapeXml(title)}</Literal>`);
          citLines.push(`    </AnnotationAssertion>`);
          citLines.push(`    <AnnotationAssertion>`);
          citLines.push(`        <AnnotationProperty IRI="http://purl.org/dc/elements/1.1/creator"/>`);
          citLines.push(`        <IRI>urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}</IRI>`);
          citLines.push(`        <Literal>${escapeXml(authors)}</Literal>`);
          citLines.push(`    </AnnotationAssertion>`);
          if (year) {
            citLines.push(`    <AnnotationAssertion>`);
            citLines.push(`        <AnnotationProperty IRI="http://purl.org/dc/elements/1.1/date"/>`);
            citLines.push(`        <IRI>urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}</IRI>`);
            citLines.push(`        <Literal datatypeIRI="http://www.w3.org/2001/XMLSchema#gYear">${year}</Literal>`);
            citLines.push(`    </AnnotationAssertion>`);
          }
          if (doi) {
            citLines.push(`    <AnnotationAssertion>`);
            citLines.push(`        <AnnotationProperty IRI="http://purl.org/ontology/bibo/doi"/>`);
            citLines.push(`        <IRI>urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}</IRI>`);
            citLines.push(`        <Literal>${escapeXml(doi)}</Literal>`);
            citLines.push(`    </AnnotationAssertion>`);
          }
          citLines.push("");
          return citLines;
        }

        const citationUrn = `urn:citation:${citationKey.replace(/[^a-zA-Z0-9]/g, "")}`;
        const formatContents = new Map<string, string>([[codeViewFormat, modifiedContent]]);

        function findEntityLocation(content: string, entity: string): number {
          if (!entity) {
            console.log("[findEntityLocation] No entity provided");
            return -1;
          }

          const lines = content.split("\n");

          let localName = entity.includes("#")
            ? entity.split("#").pop() || ""
            : entity.includes("/")
              ? entity.split("/").pop() || ""
              : entity.includes(":") && !entity.includes("://")
                ? entity.split(":").pop() || ""
                : entity;

          localName = localName.replace(/["'>]+$/, "").replace(/^["'<]+/, "");

          const prefix = entity.includes(":") && !entity.includes("://") ? entity.split(":")[0] : "";

          console.log(`[findEntityLocation] ========== SEARCHING FOR ENTITY ==========`);
          console.log(`[findEntityLocation] Full entity: '${entity}'`);
          console.log(`[findEntityLocation] Local name: '${localName}'`);
          console.log(`[findEntityLocation] Prefix: '${prefix || "(none)"}'`);
          console.log(`[findEntityLocation] Total lines to search: ${lines.length}`);
          console.log(`[findEntityLocation] =============================================`);

          const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const safeEntity = escapeRegex(entity);
          const safeLocalName = escapeRegex(localName);
          const safePrefix = prefix ? escapeRegex(prefix) : "";

          const patterns: Array<{ pattern: string | RegExp; desc: string; priority: number }> = [
            { pattern: entity, desc: "Exact entity string", priority: 100 },
            { pattern: `<${entity}>`, desc: "Entity in angle brackets", priority: 99 },

            { pattern: `rdf:about="${entity}"`, desc: "RDF about attribute", priority: 95 },
            { pattern: `rdf:resource="${entity}"`, desc: "RDF resource attribute", priority: 94 },
            { pattern: `IRI="${entity}"`, desc: "OWL/XML IRI attribute", priority: 93 },
            ...(prefix
              ? [{ pattern: `abbreviatedIRI="${prefix}:${localName}"`, desc: "OWL/XML abbreviated IRI", priority: 92 }]
              : []),

            ...(prefix
              ? [
                {
                  pattern: new RegExp(`\\b${safePrefix}:${safeLocalName}(?![a-zA-Z0-9_-])`),
                  desc: "Exact prefixed name",
                  priority: 88,
                },
              ]
              : []),
            {
              pattern: new RegExp(`\\b[a-zA-Z_][a-zA-Z0-9_-]*:${safeLocalName}(?![a-zA-Z0-9_-])`),
              desc: "Any prefix with local name",
              priority: 85,
            },

            ...(entity.includes("#") || entity.includes("/")
              ? [
                { pattern: `#${localName}>`, desc: "Fragment in angle brackets", priority: 78 },
                { pattern: `#${localName}`, desc: "Fragment reference", priority: 77 },
                { pattern: `/${localName}>`, desc: "Path in angle brackets", priority: 76 },
                { pattern: `/${localName}`, desc: "Path reference", priority: 75 },
              ]
              : []),

            { pattern: `rdf:about="#${localName}"`, desc: "RDF about with fragment", priority: 68 },
            { pattern: `rdf:ID="${localName}"`, desc: "RDF ID attribute", priority: 67 },
            { pattern: `rdf:resource="#${localName}"`, desc: "RDF resource with fragment", priority: 66 },
            { pattern: `IRI="#${localName}"`, desc: "IRI with fragment", priority: 65 },
            {
              pattern: new RegExp(`abbreviatedIRI="[^"]*:${safeLocalName}"`),
              desc: "Abbreviated IRI any prefix",
              priority: 64,
            },

            {
              pattern: new RegExp(
                `(?:Class|Individual|ObjectProperty|DataProperty|AnnotationProperty|Datatype):\\s*<[^>]*${safeLocalName}>`,
              ),
              desc: "Manchester declaration with IRI",
              priority: 55,
            },
            {
              pattern: new RegExp(
                `(?:Class|Individual|ObjectProperty|DataProperty):\\s*[a-zA-Z_][a-zA-Z0-9_-]*:${safeLocalName}(?![a-zA-Z0-9_-])`,
              ),
              desc: "Manchester declaration prefixed",
              priority: 54,
            },
            {
              pattern: new RegExp(`Declaration\\s*\\([^)]*<[^>]*${safeLocalName}>`),
              desc: "Functional declaration",
              priority: 53,
            },
            {
              pattern: new RegExp(
                `(?:NamedIndividual|Class|ObjectProperty|DataProperty)\\s*\\(<[^>]*${safeLocalName}>`,
              ),
              desc: "Functional construct",
              priority: 52,
            },
            ...(prefix
              ? [
                {
                  pattern: new RegExp(
                    `(?:Declaration|ClassAssertion|SubClassOf)\\s*\\([^)]*${safePrefix}:${safeLocalName}`,
                  ),
                  desc: "Functional with prefix",
                  priority: 51,
                },
              ]
              : []),

            { pattern: new RegExp(`^<[^>]*${safeLocalName}>\\s+<`), desc: "N-Triples subject", priority: 35 },
            {
              pattern: new RegExp(`\\b${safeLocalName}\\b`, "i"),
              desc: "Word boundary match (case-insensitive)",
              priority: 20,
            },
          ];

          let bestMatch = -1;
          let bestMatchPriority = -1;
          let bestMatchDesc = "";
          let matchCount = 0;

          for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
            const line = lines[lineIdx];

            for (const { pattern, desc, priority } of patterns) {
              const matched = pattern instanceof RegExp ? pattern.test(line) : line.includes(pattern);

              if (matched) {
                matchCount++;
                console.log(
                  `[findEntityLocation] ✓ Match #${matchCount} at line ${lineIdx} (priority ${priority}): ${desc}`,
                );
                console.log(
                  `[findEntityLocation]   Line preview: ${line.substring(0, 120)}${line.length > 120 ? "..." : ""}`,
                );

                if (priority > bestMatchPriority) {
                  bestMatch = lineIdx;
                  bestMatchPriority = priority;
                  bestMatchDesc = desc;
                  console.log(`[findEntityLocation]   >>> NEW BEST MATCH (priority ${priority})`);

                  if (priority >= 90) {
                    console.log(
                      `[findEntityLocation] High-priority match found (${priority} >= 90), using immediately`,
                    );
                    const endLine = findEntityBlockEnd(lines, lineIdx);
                    console.log(`[findEntityLocation] ========== MATCH FOUND ==========`);
                    console.log(`[findEntityLocation] Line: ${lineIdx}, End: ${endLine}, Reason: ${desc}`);
                    console.log(`[findEntityLocation] ===================================`);
                    return endLine;
                  }
                }
              }
            }
          }

          if (bestMatch >= 0) {
            const endLine = findEntityBlockEnd(lines, bestMatch);
            console.log(`[findEntityLocation] ========== BEST MATCH FOUND ==========`);
            console.log(`[findEntityLocation] Total matches: ${matchCount}`);
            console.log(`[findEntityLocation] Best match line: ${bestMatch}`);
            console.log(`[findEntityLocation] Best match priority: ${bestMatchPriority}`);
            console.log(`[findEntityLocation] Best match reason: ${bestMatchDesc}`);
            console.log(`[findEntityLocation] Inserting after line: ${endLine}`);
            console.log(`[findEntityLocation] =====================================`);
            return endLine;
          }

          console.log(`[findEntityLocation] ========== NO MATCH FOUND ==========`);
          console.log(`[findEntityLocation] Entity '${entity}' not found in ${lines.length} lines`);
          console.log(`[findEntityLocation] Showing first 10 lines for debugging:`);
          for (let i = 0; i < Math.min(10, lines.length); i++) {
            console.log(`[findEntityLocation]   Line ${i}: ${lines[i].substring(0, 100)}`);
          }
          console.log(`[findEntityLocation] ===================================`);

          return -1;
        }

        function findEntityBlockEnd(lines: string[], startLine: number): number {
          const line = lines[startLine];

          const isTurtle = line.includes("@prefix") || line.match(/^\s*[<:a-zA-Z].*[;.]$/);
          const isXml =
            line.includes("<owl:") || line.includes("<rdf:") || line.includes("<rdfs:") || line.includes("IRI=");
          const isManchester = line.match(/(?:Class|Individual|ObjectProperty|DataProperty):/);
          const isFunctional = line.match(/(?:Declaration|ClassAssertion|SubClassOf)\s*\(/);
          const isNTriples = line.match(/^<[^>]+>\s+<[^>]+>\s+/);

          for (let j = startLine; j < lines.length; j++) {
            const checkLine = lines[j];

            if ((isTurtle || isNTriples) && checkLine.trim().endsWith(".") && !checkLine.trim().startsWith("@")) {
              return j + 1;
            }

            if (
              isXml &&
              (checkLine.includes("</owl:") ||
                checkLine.includes("</rdf:") ||
                checkLine.includes("</rdfs:") ||
                checkLine.includes("</Declaration>") ||
                checkLine.includes("</ClassAssertion>") ||
                checkLine.includes("</AnnotationAssertion>") ||
                checkLine.includes("</NamedIndividual>"))
            ) {
              return j + 1;
            }

            if (
              isManchester &&
              j > startLine &&
              checkLine.match(/^(?:Class|Individual|ObjectProperty|DataProperty|AnnotationProperty|Datatype):/)
            ) {
              return j;
            }

            if (isFunctional && j > startLine && (checkLine.match(/^\)/) || checkLine.match(/^[A-Z][a-zA-Z]+\s*\(/))) {
              return j;
            }

            if (j > startLine && checkLine.trim() === "") {
              return j;
            }

            if (j > startLine + 50) {
              return startLine + 1;
            }
          }

          return startLine + 1;
        }

        const succeededFormats: string[] = [];
        const failedFormats: string[] = [];

        for (const fmt of otherFormats) {
          try {
            let fmtContent: string | null = null;
            try {
              const response = await apiClient.get<{ success: boolean; content: string }>(
                `/api/ontology/${projectId}/content`,
                { format: fmt, forceRefresh: "false" },
              );
              if (response.success && response.content) {
                fmtContent = response.content;
              }
            } catch (fetchError) {
              console.warn(
                `[Dashboard] Could not fetch ${fmt} content from server, will generate minimal document:`,
                fetchError,
              );
            }

            if (fmt === "jsonld") {
              const jsonLdCitationNode = buildZoteroCitationNode({
                key: citationKey,
                title,
                authors,
                year,
                doi,
                url,
                abstractNote,
                publicationTitle,
                volume,
                issue,
                pages,
                publisher,
                itemType,
                tags,
                isbn,
                issn,
                language,
                rights,
              });
              const jsonLdBase = fmtContent || JSON.stringify({ "@context": DEFAULT_JSONLD_CONTEXT, "@graph": [] });
              const fmtModifiedContent = insertCitationNodeIntoJsonLd(jsonLdBase, jsonLdCitationNode);
              formatContents.set(fmt, fmtModifiedContent);
              continue;
            }

            if (!fmtContent) {
              console.log(`[Dashboard] Generating minimal ${fmt} skeleton for citation storage`);
              if (fmt === "turtle") {
                fmtContent = `@prefix owl: <http://www.w3.org/2002/07/owl#> .\n@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n@prefix dc: <http://purl.org/dc/elements/1.1/> .\n@prefix bibo: <http://purl.org/ontology/bibo/> .\n\n`;
              } else if (fmt === "rdfxml") {
                fmtContent = `<?xml version="1.0"?>\n<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"\n    xmlns:owl="http://www.w3.org/2002/07/owl#"\n    xmlns:dc="http://purl.org/dc/elements/1.1/"\n    xmlns:bibo="http://purl.org/ontology/bibo/">\n\n</rdf:RDF>\n`;
              } else if (fmt === "owlxml") {
                fmtContent = `<?xml version="1.0"?>\n<Ontology xmlns="http://www.w3.org/2002/07/owl#"\n    xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n\n</Ontology>\n`;
              } else if (fmt === "manchester") {
                fmtContent = `Prefix: owl: <http://www.w3.org/2002/07/owl#>\nPrefix: dc: <http://purl.org/dc/elements/1.1/>\nPrefix: bibo: <http://purl.org/ontology/bibo/>\n\nOntology:\n\n`;
              } else if (fmt === "functional") {
                fmtContent = `Prefix(owl:=<http://www.w3.org/2002/07/owl#>)\nPrefix(dc:=<http://purl.org/dc/elements/1.1/>)\nPrefix(bibo:=<http://purl.org/ontology/bibo/>)\n\nOntology(\n\n)\n`;
              } else if (fmt === "ntriples") {
                fmtContent = ``;
              }
            }

            if (fmtContent !== null) {
              const fmtLines = fmtContent.split("\n");

              console.log(
                `[Dashboard] Processing format ${fmt}: ${fmtLines.length} lines, searching for entity: '${referencedEntity || "(none)"}'`,
              );

              let fmtCitationLines: string[] = [];
              if (fmt === "turtle") {
                fmtCitationLines = generateTurtleCitationBlock();
              } else if (fmt === "manchester") {
                fmtCitationLines = generateManchesterCitationBlock();
              } else if (fmt === "functional") {
                fmtCitationLines = generateFunctionalCitationBlock();
              } else if (fmt === "rdfxml") {
                fmtCitationLines = generateRdfXmlCitationBlock();
              } else if (fmt === "owlxml") {
                fmtCitationLines = generateOwlXmlCitationBlock();
              } else if (fmt === "ntriples") {
                fmtCitationLines = generateNTriplesCitationBlock();
              }

              let fmtInsertIndex = -1;
              if (referencedEntity) {
                console.log(`[Dashboard] Searching for entity '${referencedEntity}' in ${fmt} format...`);
                fmtInsertIndex = findEntityLocation(fmtContent, referencedEntity);
                if (fmtInsertIndex >= 0) {
                  console.log(`[Dashboard] ✓ Found entity '${referencedEntity}' at line ${fmtInsertIndex} in ${fmt}`);
                } else {
                  console.log(`[Dashboard] ✗ Entity '${referencedEntity}' NOT found in ${fmt}`);
                  console.log(`[Dashboard] First 5 lines of ${fmt}:`, fmtLines.slice(0, 5).join("\n"));
                  console.log(`[Dashboard] Original clicked line:`, clickedLine.substring(0, 150));
                }
              }

              if (fmtInsertIndex < 0) {
                fmtInsertIndex = Math.max(0, fmtLines.length - 5);
                console.log(
                  `[Dashboard] No entity found - inserting near end of file at line ${fmtInsertIndex} (will be adjusted for XML formats)`,
                );
              }

              if (fmt === "rdfxml" || fmt === "owlxml") {
                let rootElementLine = -1;
                for (let i = 0; i < Math.min(50, fmtLines.length); i++) {
                  const trimmed = fmtLines[i].trim();
                  if (
                    trimmed.startsWith("<rdf:RDF") ||
                    trimmed.startsWith("<Ontology") ||
                    trimmed.startsWith("<owl:Ontology")
                  ) {
                    rootElementLine = i;
                    break;
                  }
                }

                let rootTagCloseLine = rootElementLine;
                if (rootElementLine >= 0) {
                  for (let j = rootElementLine; j < Math.min(rootElementLine + 100, fmtLines.length); j++) {
                    if (fmtLines[j].includes(">")) {
                      const lastQuote = fmtLines[j].lastIndexOf('"');
                      const lastGt = fmtLines[j].lastIndexOf(">");
                      if (lastGt > lastQuote || lastQuote === -1) {
                        rootTagCloseLine = j;
                        break;
                      }
                    }
                  }
                }

                if (rootElementLine >= 0 && fmtInsertIndex <= rootTagCloseLine) {
                  fmtInsertIndex = rootTagCloseLine + 1;
                  console.log(
                    `[Dashboard] ${fmt.toUpperCase()}: Adjusted insertion to line ${fmtInsertIndex} to respect XML structure`,
                  );
                }

                for (let i = fmtLines.length - 1; i >= Math.max(0, fmtLines.length - 10); i--) {
                  const trimmed = fmtLines[i].trim();
                  if (trimmed === "</rdf:RDF>" || trimmed === "</Ontology>" || trimmed === "</owl:Ontology>") {
                    if (fmtInsertIndex > i) {
                      fmtInsertIndex = i;
                      console.log(
                        `[Dashboard] ${fmt.toUpperCase()}: Adjusted insertion to line ${fmtInsertIndex} to stay inside root element`,
                      );
                    }
                    break;
                  }
                }
              }

              fmtLines.splice(fmtInsertIndex, 0, ...fmtCitationLines);

              const fmtModifiedContent = fmtLines.join("\n");
              formatContents.set(fmt, fmtModifiedContent);
            }
          } catch (fmtError) {
            console.warn(`[Dashboard] Failed to update format ${fmt}:`, fmtError);
            failedFormats.push(fmt);
          }
        }

        if (!isCurrentCitationView() || citationViewRef.current.codeViewContent !== codeViewContent) {
          throw new Error("The code view changed while the citation was being prepared. Please insert it again.");
        }
        await recordCitationOnServer(projectId, generateTurtleCitationBlock(), { title }, resolveMutationActor(user?.userId, user?.username));
        const updateEditor = isCurrentCitationView() && citationViewRef.current.codeViewContent === codeViewContent;
        if (updateEditor) {
          setCodeViewContent(modifiedContent);
          setHasLocalCodeViewChanges(true);
        }

        for (const [format, content] of formatContents) {
          try {
            await codeViewCacheService.store(projectId, {
              content,
              format,
              citationUrn,
              referencedEntity: referencedEntity || "",
            }, citationCacheScope);
            succeededFormats.push(format);
          } catch (error) {
            console.warn(`[Dashboard] Failed to store citation in the ${format} cache:`, error);
            failedFormats.push(format);
          }
        }

        if (updateEditor && isCurrentCitationView() && succeededFormats.includes(codeViewFormat)
          && citationViewRef.current.codeViewContent === modifiedContent) {
          setHasLocalCodeViewChanges(false);
        }

        console.log("[Dashboard] ========== CITATION INSERTION SUMMARY ==========");
        console.log("[Dashboard] Current format:", codeViewFormat);
        console.log("[Dashboard] Inserted at line:", insertAtIndex);
        console.log(
          "[Dashboard] Referenced entity:",
          referencedEntity || "(NONE - citations went to default location)",
        );
        console.log(
          "[Dashboard] Entity was",
          referencedEntity
            ? "FOUND and used for cross-format placement"
            : "NOT FOUND - fallback to default location used",
        );
        console.log("[Dashboard] ================================================");

        notificationService.success(
          "Citation Inserted",
          failedFormats.length === 0
            ? `Added "${title}" - synced to all formats (${succeededFormats.join(", ")})`
            : `Added "${title}" - synced to ${succeededFormats.join(", ")}${failedFormats.length > 0 ? `. Could not sync: ${failedFormats.join(", ")} (will sync when format is loaded)` : ""}`,
        );

        setCitationJustInserted(true);
        console.log("[Dashboard] Citation insertion flag set - next format switch will reload from cache");

        setPendingCitation(null);
        setCitationInsertionMode(false);
        setSelectedInsertionLine(null);
        console.log("[Dashboard] Citation insertion mode reset after successful insertion");
      } catch (error) {
        console.error("[Dashboard] Error inserting citation at location:", error);
        notificationService.error("Citation not inserted", error instanceof Error ? error.message : "Failed to insert citation at location");
        setPendingCitation(null);
        setCitationInsertionMode(false);
        setSelectedInsertionLine(null);
        setCitationJustInserted(false);
        console.log("[Dashboard] Citation insertion mode reset due to error");
      }
    },
    [pendingCitation, projectId, codeViewFormat, codeViewContent, user],
  );

  const syncCitationRemovalToOtherFormats = useCallback(
    async (citationUri: string, excludeFormat: string) => {
      const allFormats = ["turtle", "rdfxml", "ntriples", "owlxml", "manchester", "functional", "jsonld"] as const;
      const otherFormats = allFormats.filter((f) => f !== excludeFormat);

      for (const fmt of otherFormats) {
        try {
          const response = await apiClient.get<{ success: boolean; content: string }>(
            `/api/ontology/${projectId}/content`,
            { format: fmt, forceRefresh: "false" },
          );
          if (!response.success || !response.content) continue;

          if (fmt === "jsonld") {
            const result = removeCitationNodeFromJsonLd(response.content, citationUri);
            if (result.removed) {
              await codeViewCacheService.store(projectId, {
                content: result.content,
                format: fmt,
              });
              console.log(`[Dashboard] Format ${fmt} cache updated after removal (JSON-LD node removed)`);
            }
            continue;
          }

          const fmtLines = response.content.split("\n");
          const fmtLinesToRemove = new Set<number>();

          const fmtIsXml = fmt === "rdfxml" || fmt === "owlxml";
          const fmtIsTurtle = fmt === "turtle" || fmt === "ntriples";
          const fmtIsManchester = fmt === "manchester";
          const fmtIsFunctional = fmt === "functional";

          const fmtCitationLines: number[] = [];
          for (let i = 0; i < fmtLines.length; i++) {
            if (fmtLines[i].includes(`urn:citation:${citationUri}`)) {
              fmtCitationLines.push(i);
            }
          }

          for (const uriLineNum of fmtCitationLines) {
            let blockStart = uriLineNum;
            for (let i = uriLineNum - 1; i >= Math.max(0, uriLineNum - 10); i--) {
              const line = fmtLines[i].trim();
              if (line.includes("Zotero Citation") || line.startsWith("###") || line.startsWith("<!--")) {
                blockStart = i;
                break;
              }
              if (line === "") break;
              if (
                fmtIsXml &&
                (line.startsWith("<Declaration>") ||
                  line.startsWith("<owl:NamedIndividual") ||
                  line.startsWith("<ClassAssertion>"))
              ) {
                blockStart = i;
              }
            }

            for (let i = uriLineNum; i < Math.min(fmtLines.length, uriLineNum + 50); i++) {
              const line = fmtLines[i];
              const trimmedLine = line.trim();
              fmtLinesToRemove.add(i);

              if (fmtIsXml) {
                if (
                  trimmedLine === "</owl:NamedIndividual>" ||
                  trimmedLine === "</Declaration>" ||
                  trimmedLine === "</ClassAssertion>" ||
                  trimmedLine === "</AnnotationAssertion>"
                ) {
                  if (i + 1 < fmtLines.length && fmtLines[i + 1].trim() === "") {
                    fmtLinesToRemove.add(i + 1);
                  }
                  break;
                }
              } else if (fmtIsTurtle) {
                if (trimmedLine.endsWith(".") && !trimmedLine.startsWith("@") && !trimmedLine.startsWith("#")) {
                  if (i + 1 < fmtLines.length && fmtLines[i + 1].trim() === "") {
                    fmtLinesToRemove.add(i + 1);
                  }
                  break;
                }
              } else if (fmtIsManchester || fmtIsFunctional) {
                if (
                  trimmedLine === "" ||
                  (fmtIsManchester &&
                    trimmedLine.match(/^(Class|Individual|ObjectProperty|DataProperty|AnnotationProperty|Datatype):/))
                ) {
                  if (trimmedLine === "") fmtLinesToRemove.add(i);
                  break;
                }
              }
            }

            for (let i = blockStart; i < uriLineNum; i++) {
              fmtLinesToRemove.add(i);
            }
          }

          const sortedFmtLines = [...fmtLinesToRemove].sort((a, b) => a - b);
          if (sortedFmtLines.length > 0) {
            const firstLine = sortedFmtLines[0];
            for (let i = firstLine - 1; i >= Math.max(0, firstLine - 3); i--) {
              const line = fmtLines[i].trim();
              if (line.includes("Zotero Citation") || (line.startsWith("#") && line.includes("Citation"))) {
                fmtLinesToRemove.add(i);
              } else if (line === "") {
                if (i > 0 && fmtLines[i - 1].includes("Zotero Citation")) {
                  fmtLinesToRemove.add(i);
                }
              } else {
                break;
              }
            }
          }

          const uniqueFmtLinesToRemove = [...fmtLinesToRemove].sort((a, b) => b - a);
          const newFmtLines = [...fmtLines];
          for (const lineIdx of uniqueFmtLinesToRemove) {
            newFmtLines.splice(lineIdx, 1);
          }

          const fmtModifiedContent = newFmtLines.join("\n");
          await codeViewCacheService.store(projectId, {
            content: fmtModifiedContent,
            format: fmt,
          });
          console.log(
            `[Dashboard] Format ${fmt} cache updated after removal (${uniqueFmtLinesToRemove.length} lines removed)`,
          );
        } catch (fmtError) {
          console.warn(`[Dashboard] Failed to update format ${fmt} after removal:`, fmtError);
        }
      }
    },
    [projectId],
  );

  const handleRemoveCitationAtLocation = useCallback(
    async (lineNumber: number) => {
      if (!codeViewContent) {
        console.warn("[Dashboard] No code view content available for citation removal");
        return;
      }

      notificationService.info("Removing Citation", "Scanning for citation and removing from all formats...");

      console.log("[Dashboard] ========================================");
      console.log("[Dashboard] Attempting to remove citation at line:", lineNumber);

      const lines = codeViewContent.split("\n");

      const clickedLine = lines[lineNumber] || "";
      console.log("[Dashboard] Clicked line content:", clickedLine.substring(0, 100));
      console.log("[Dashboard] Current format:", codeViewFormat);
      console.log("[Dashboard] Total lines in content:", lines.length);

      const citationUriPattern = /urn:citation:([a-zA-Z0-9]+)/i;

      let citationUri = "";
      const searchRange = 20;
      console.log(
        "[Dashboard] Searching for citation URI from line",
        Math.max(0, lineNumber - searchRange),
        "to",
        Math.min(lines.length, lineNumber + searchRange),
      );

      for (let i = Math.max(0, lineNumber - searchRange); i < Math.min(lines.length, lineNumber + searchRange); i++) {
        const match = lines[i].match(citationUriPattern);
        if (match) {
          citationUri = match[1];
          console.log("[Dashboard] Found citation URI at line", i, ":", citationUri);
          console.log("[Dashboard] Full match:", match[0]);
          console.log("[Dashboard] Line content:", lines[i].substring(0, 100));
          break;
        }
      }

      if (!citationUri) {
        console.warn("[Dashboard] No citation URI found near clicked line");
        console.warn(
          "[Dashboard] Searched lines",
          Math.max(0, lineNumber - searchRange),
          "to",
          Math.min(lines.length, lineNumber + searchRange),
        );
        notificationService.warning(
          "Remove Citation",
          `Could not identify a citation near line ${lineNumber + 1}. Please click on a line that is part of a citation block (highlighted in red when in removal mode).`,
        );
        return;
      }

      console.log("[Dashboard] Citation URI to remove:", citationUri);

      if (codeViewFormat === "jsonld") {
        const jsonLdRemoval = removeCitationNodeFromJsonLd(codeViewContent, citationUri);
        if (!jsonLdRemoval.removed) {
          notificationService.warning("Remove Citation", "Could not find the citation node in the JSON-LD document.");
          return;
        }

        setConfirmDialog({
          isOpen: true,
          title: "Remove Citation",
          message: "Are you sure you want to remove this citation from the JSON-LD document?",
          onConfirm: async () => {
            try {
              const modifiedContent = jsonLdRemoval.content;
              setCodeViewContent(modifiedContent);
              setHasLocalCodeViewChanges(true);

              try {
                await codeViewCacheService.store(projectId, {
                  content: modifiedContent,
                  format: "jsonld",
                });
              } catch (e) {
                console.warn("[Dashboard] Failed to store jsonld cache after removal:", e);
              }

              await syncCitationRemovalToOtherFormats(citationUri, "jsonld");

              console.log("[Dashboard] Removing citation from GraphDB:", citationUri);
              window.vscode?.postMessage({
                type: "removeCitationFromGraphDB",
                citationUri: `urn:citation:${citationUri}`,
                projectId: projectId,
              });

              notificationService.success("Citation Removed", "Successfully removed citation from all formats");
              setCitationRemovalMode(false);
              setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
            } catch (error) {
              console.error("[Dashboard] Error removing JSON-LD citation:", error);
              notificationService.error("Citation Error", "Failed to remove citation");
              setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
            }
          },
          onCancel: () => {
            console.log("[Dashboard] Citation removal cancelled by user");
            setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          },
        });
        return;
      }

      const citationUriLines: number[] = [];
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].includes(`urn:citation:${citationUri}`)) {
          citationUriLines.push(i);
        }
      }

      if (citationUriLines.length === 0) {
        notificationService.warning("Remove Citation", "Could not find the citation in the content.");
        return;
      }

      console.log("[Dashboard] Lines containing citation URI:", citationUriLines);

      const linesToRemove = new Set<number>();

      const isXmlFormat = codeViewFormat === "rdfxml" || codeViewFormat === "owlxml";
      const isTurtleFormat = codeViewFormat === "turtle" || codeViewFormat === "ntriples";
      const isManchesterFormat = codeViewFormat === "manchester";
      const isFunctionalFormat = codeViewFormat === "functional";

      for (const uriLineNum of citationUriLines) {
        let blockStart = uriLineNum;
        let foundComment = false;

        for (let i = uriLineNum - 1; i >= Math.max(0, uriLineNum - 15); i--) {
          const line = lines[i].trim();

          if (line.includes("Zotero Citation") || line.startsWith("###") || line.startsWith("<!--")) {
            blockStart = i;
            foundComment = true;
            for (let j = i - 1; j >= Math.max(0, i - 2); j--) {
              if (lines[j].trim() === "") {
                blockStart = j;
              } else {
                break;
              }
            }
            break;
          }

          if (
            isXmlFormat &&
            (line.startsWith("<Declaration>") ||
              line.startsWith("<owl:NamedIndividual") ||
              line.startsWith("<ClassAssertion>"))
          ) {
            blockStart = i;
          }

          if (line !== "" && !line.includes("urn:citation:") && !isXmlFormat) {
            break;
          }
        }

        let blockEnd = uriLineNum;
        for (let i = uriLineNum; i < Math.min(lines.length, uriLineNum + 50); i++) {
          const line = lines[i];
          const trimmedLine = line.trim();

          linesToRemove.add(i);

          if (isXmlFormat) {
            if (
              trimmedLine === "</owl:NamedIndividual>" ||
              trimmedLine === "</Declaration>" ||
              trimmedLine === "</ClassAssertion>" ||
              trimmedLine === "</AnnotationAssertion>"
            ) {
              blockEnd = i;
              if (i + 1 < lines.length && lines[i + 1].trim() === "") {
                linesToRemove.add(i + 1);
                blockEnd = i + 1;
              }
              break;
            }
          } else if (isTurtleFormat) {
            if (trimmedLine.endsWith(".") && !trimmedLine.startsWith("@") && !trimmedLine.startsWith("#")) {
              blockEnd = i;
              if (i + 1 < lines.length && lines[i + 1].trim() === "") {
                linesToRemove.add(i + 1);
                blockEnd = i + 1;
              }
              break;
            }
          } else if (isManchesterFormat) {
            if (
              trimmedLine === "" ||
              trimmedLine.match(/^(Class|Individual|ObjectProperty|DataProperty|AnnotationProperty|Datatype):/)
            ) {
              if (trimmedLine === "") {
                linesToRemove.add(i);
              }
              blockEnd = i;
              break;
            }
          } else if (isFunctionalFormat) {
            if (trimmedLine === "") {
              linesToRemove.add(i);
              blockEnd = i;
              break;
            }
          }
        }

        for (let i = blockStart; i <= blockEnd; i++) {
          linesToRemove.add(i);
        }

        console.log(`[Dashboard] Citation block: lines ${blockStart} to ${blockEnd}`);
      }

      const sortedLines = [...linesToRemove].sort((a, b) => a - b);
      if (sortedLines.length > 0) {
        const firstLine = sortedLines[0];
        for (let i = firstLine - 1; i >= Math.max(0, firstLine - 3); i--) {
          const line = lines[i].trim();
          if (line.includes("Zotero Citation") || (line.startsWith("#") && line.includes("Citation"))) {
            linesToRemove.add(i);
          } else if (line === "") {
            if (i > 0 && lines[i - 1].includes("Zotero Citation")) {
              linesToRemove.add(i);
            }
          } else {
            break;
          }
        }
      }

      const uniqueLinesToRemove = [...linesToRemove].sort((a, b) => b - a);

      if (uniqueLinesToRemove.length === 0) {
        console.error("[Dashboard] No lines to remove - this should not happen");
        notificationService.warning("Remove Citation", "Could not find the citation block to remove.");
        return;
      }

      console.log("[Dashboard] ========================================");
      console.log("[Dashboard] Lines to remove (descending):", uniqueLinesToRemove);
      console.log("[Dashboard] Total lines to remove:", uniqueLinesToRemove.length);
      console.log("[Dashboard] Lines content preview (first 10):");
      uniqueLinesToRemove.slice(0, 10).forEach((idx) => {
        console.log(`  Line ${idx}: ${lines[idx]?.substring(0, 80)}...`);
      });
      console.log("[Dashboard] ========================================");

      const lineCount = uniqueLinesToRemove.length;
      setConfirmDialog({
        isOpen: true,
        title: "Remove Citation",
        message: `Are you sure you want to remove this citation? ${lineCount} line${lineCount !== 1 ? "s" : ""} will be deleted.`,
        onConfirm: async () => {
          try {
            console.log("[Dashboard] ========================================");
            console.log("[Dashboard] User confirmed citation removal");
            console.log("[Dashboard] Performing citation removal for URI:", citationUri);
            console.log("[Dashboard] Removing", uniqueLinesToRemove.length, "lines");

            const newLines = [...lines];
            console.log("[Dashboard] Original line count:", newLines.length);

            for (const lineIdx of uniqueLinesToRemove) {
              console.log("[Dashboard] Removing line", lineIdx, ":", newLines[lineIdx]?.substring(0, 60));
              newLines.splice(lineIdx, 1);
            }

            console.log("[Dashboard] New line count:", newLines.length);
            console.log("[Dashboard] Lines removed:", lines.length - newLines.length);

            const modifiedContent = newLines.join("\n");
            console.log("[Dashboard] Modified content length:", modifiedContent.length, "characters");

            setCodeViewContent(modifiedContent);
            setHasLocalCodeViewChanges(true);
            console.log("[Dashboard] Code view content updated with modified content");
            console.log("[Dashboard] hasLocalCodeViewChanges set to true");

            try {
              await codeViewCacheService.store(projectId, {
                content: modifiedContent,
                format: codeViewFormat,
              });
              console.log("[Dashboard] Current format cache stored after removal");
            } catch (e) {
              console.warn("[Dashboard] Failed to store current format cache:", e);
            }

            await syncCitationRemovalToOtherFormats(citationUri, codeViewFormat);

            console.log("[Dashboard] Removing citation from GraphDB:", citationUri);
            window.vscode?.postMessage({
              type: "removeCitationFromGraphDB",
              citationUri: `urn:citation:${citationUri}`,
              projectId: projectId,
            });

            notificationService.success("Citation Removed", `Successfully removed citation from all formats`);

            setCitationRemovalMode(false);
            console.log("[Dashboard] Citation removal mode reset");

            setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          } catch (error) {
            console.error("[Dashboard] Error in citation removal:", error);
            notificationService.error("Citation Error", "Failed to remove citation");
            setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          }
        },
        onCancel: () => {
          console.log("[Dashboard] Citation removal cancelled by user");
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        },
      });
    },
    [projectId, codeViewFormat, codeViewContent, syncCitationRemovalToOtherFormats],
  );

  function isCitationRelatedLine(line: string, format: string): boolean {
    const commonPatterns = [
      /dc:title/i,
      /dc:creator/i,
      /dc:date/i,
      /dc:source/i,
      /dc:publisher/i,
      /dc:description/i,
      /dc:identifier/i,
      /dc:language/i,
      /dc:rights/i,
      /dc:type/i,
      /dc:subject/i,
      /bibo:doi/i,
      /bibo:isbn/i,
      /bibo:issn/i,
      /bibo:volume/i,
      /bibo:issue/i,
      /bibo:pages/i,
      /foaf:homepage/i,
      /prov:Entity/i,
      /owl:NamedIndividual/i,
      /rdf:type/i,
    ];

    if (format === "rdfxml" || format === "owlxml") {
      if (line.trim().startsWith("</")) return true;
      if (line.trim().startsWith("<")) return true;
    }

    if (format === "turtle" || format === "ntriples") {
      if (line.trim().endsWith(";")) return true;
      if (
        line.trim().startsWith("dc:") ||
        line.trim().startsWith("bibo:") ||
        line.trim().startsWith("foaf:") ||
        line.trim().startsWith("prov:")
      )
        return true;
    }

    if (format === "manchester") {
      if (
        line.trim().startsWith("dc:") ||
        line.trim().startsWith("bibo:") ||
        line.includes("Annotations:") ||
        line.includes("Types:")
      )
        return true;
    }

    if (format === "functional") {
      if (line.includes("AnnotationAssertion(") || line.includes("ClassAssertion(")) return true;
    }

    return commonPatterns.some((pattern) => pattern.test(line));
  }

  useEffect(() => {
    return () => {
      if (projectId) {
        syncService.stopMonitoring(projectId);
        console.log("[Dashboard] Stopped monitoring for project:", projectId);
      }
    };
  }, [projectId]);

  useEffect(() => {
    if (mainTab === "CodeView" && projectId) {
      if (!codeViewContent) {
        fetchCodeViewContent(codeViewFormat);
      } else if (codeViewDirtyRef.current) {
        fetchCodeViewContent(codeViewFormat, false, true);
      }
    }
  }, [mainTab, projectId, codeViewContent, codeViewFormat, fetchCodeViewContent]);

  const ClassHierarchyNode: React.FC<{ node: any; level: number }> = ({ node, level }) => {
    const [showTooltip, setShowTooltip] = useState(false);
    const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

    const handleMouseEnter = (e: React.MouseEvent) => {
      setTooltipPos({ x: e.clientX, y: e.clientY });
      setShowTooltip(true);
    };

    const handleMouseLeave = () => {
      setShowTooltip(false);
    };

    return (
      <div style={{ marginLeft: `${level * 12}px` }} className="relative">
        <div
          className="flex items-center gap-1 py-1 px-2 hover:bg-blue-50 rounded cursor-pointer text-xs group"
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          {node.children && node.children.length > 0 && <ChevronRight size={12} className="text-gray-400" />}
          <span className="font-mono text-blue-700">{node.name || node.label || node}</span>
          {node.inferred && <span className="text-[10px] bg-green-100 text-green-700 px-1 rounded">inferred</span>}
        </div>

        {showTooltip && node.explanation && (
          <div
            className="fixed z-[9999] bg-yellow-50 border-2 border-yellow-400 rounded-lg shadow-xl p-3 max-w-sm"
            style={{
              left: `${tooltipPos.x + 10}px`,
              top: `${tooltipPos.y + 10}px`,
              pointerEvents: "none",
            }}
          >
            <div className="text-xs font-semibold text-gray-800 mb-1">Why inferred:</div>
            <div className="text-xs text-gray-700">{node.explanation}</div>
          </div>
        )}

        {Array.isArray(node.children) &&
          node.children.length > 0 &&
          node.children.map((child: any, idx: number) => (
            <ClassHierarchyNode key={idx} node={child} level={level + 1} />
          ))}
      </div>
    );
  };

  const renderClassHierarchy = (nodes: any[]): React.ReactNode => {
    if (!Array.isArray(nodes) || nodes.length === 0) return null;

    const validNodes = nodes.filter((node) => node && (node.iri || node.id));

    return validNodes.map((node: any, idx: number) => (
      <ClassHierarchyNode key={node.iri || node.id || idx} node={node} level={0} />
    ));
  };

  const renderMainContent = () => {
    switch (mainTab) {
      case "CodeView":
        return (
          <div className="flex h-full overflow-hidden code-view-enter" style={{ backgroundColor: "var(--color-background)" }}>
            <div className="flex-1 min-w-0 flex flex-col bg-theme-surface">
              <div className="p-4 border-b border-gray-200">
                <h2 className="text-lg font-semibold inline-block">OWL/RDF Code View</h2>
                <div className="h-0.5 bg-gradient-to-r from-purple-600 to-indigo-500 rounded-full code-view-underline" />
                <p className="text-sm text-gray-600 mt-1">View the ontology in different serialization formats</p>
              </div>
              <div className="flex-1 flex flex-col overflow-hidden p-4">
                <div className="mb-4 flex gap-2 flex-wrap flex-shrink-0">
                  <button
                    onClick={() => {
                      fetchCodeViewContent("turtle", false, citationJustInserted);
                      setCitationJustInserted(false);
                    }}
                    className={`px-3 py-1 text-sm rounded-md ${codeViewFormat === "turtle"
                        ? "bg-purple-600 text-white hover:bg-purple-700"
                        : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                      }`}
                  >
                    Turtle
                  </button>
                  <button
                    onClick={() => {
                      fetchCodeViewContent("rdfxml", false, citationJustInserted);
                      setCitationJustInserted(false);
                    }}
                    className={`px-3 py-1 text-sm rounded-md ${codeViewFormat === "rdfxml"
                        ? "bg-purple-600 text-white hover:bg-purple-700"
                        : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                      }`}
                  >
                    RDF/XML
                  </button>
                  <button
                    onClick={() => {
                      fetchCodeViewContent("ntriples", false, citationJustInserted);
                      setCitationJustInserted(false);
                    }}
                    className={`px-3 py-1 text-sm rounded-md ${codeViewFormat === "ntriples"
                        ? "bg-purple-600 text-white hover:bg-purple-700"
                        : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                      }`}
                  >
                    N-Triples
                  </button>
                  <button
                    onClick={() => {
                      fetchCodeViewContent("owlxml", false, citationJustInserted);
                      setCitationJustInserted(false);
                    }}
                    className={`px-3 py-1 text-sm rounded-md ${codeViewFormat === "owlxml"
                        ? "bg-purple-600 text-white hover:bg-purple-700"
                        : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                      }`}
                  >
                    OWL/XML
                  </button>
                  <button
                    onClick={() => {
                      fetchCodeViewContent("manchester", false, citationJustInserted);
                      setCitationJustInserted(false);
                    }}
                    className={`px-3 py-1 text-sm rounded-md ${codeViewFormat === "manchester"
                        ? "bg-purple-600 text-white hover:bg-purple-700"
                        : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                      }`}
                  >
                    Manchester
                  </button>
                  <button
                    onClick={() => {
                      fetchCodeViewContent("functional", false, citationJustInserted);
                      setCitationJustInserted(false);
                    }}
                    className={`px-3 py-1 text-sm rounded-md ${codeViewFormat === "functional"
                        ? "bg-purple-600 text-white hover:bg-purple-700"
                        : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                      }`}
                  >
                    Functional
                  </button>
                  <button
                    onClick={() => {
                      fetchCodeViewContent("jsonld", false, citationJustInserted);
                      setCitationJustInserted(false);
                    }}
                    className={`px-3 py-1 text-sm rounded-md ${codeViewFormat === "jsonld"
                        ? "bg-purple-600 text-white hover:bg-purple-700"
                        : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                      }`}
                  >
                    JSON-LD
                  </button>
                  <button
                    onClick={() => {
                      if (isViewOnlyMember) { handleViewOnlyAction(); return; }
                      if (codeViewPage || codeViewTruncation) {
                        notificationService.error("Unavailable for Large Files", "Citations can't be edited in the large-file preview. Export the file to edit it.");
                        return;
                      }
                      setShowCitationPicker(true);
                    }}
                    className="ml-auto px-3 py-1 text-sm bg-green-600 text-white rounded-md hover:bg-green-700 flex items-center gap-1"
                    title={isViewOnlyMember ? "Pro feature: citations require a Pro plan" : "Insert citation via Sci2Code"}
                  >
                    <BookOpen size={16} />
                    Citation (Sci2Code)
                  </button>
                  <button
                    onClick={() => {
                      if (isViewOnlyMember) { handleViewOnlyAction(); return; }
                      if (codeViewPage || codeViewTruncation) {
                        notificationService.error("Unavailable for Large Files", "Citations can't be edited in the large-file preview. Export the file to edit it.");
                        return;
                      }
                      setShowManualCitationDialog(true);
                    }}
                    className="px-3 py-1 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 flex items-center gap-1"
                    title={isViewOnlyMember ? "Pro feature: manual citations require a Pro plan" : "Add citation manually"}
                  >
                    <Edit2 size={16} />
                    Manual Citation
                  </button>
                  <button
                    onClick={() => {
                      if (isViewOnlyMember) { handleViewOnlyAction(); return; }
                      if (codeViewPage || codeViewTruncation) {
                        notificationService.error("Unavailable for Large Files", "Citations can't be edited in the large-file preview. Export the file to edit it.");
                        return;
                      }
                      setCitationRemovalMode(!citationRemovalMode);
                      if (citationInsertionMode) {
                        setCitationInsertionMode(false);
                        setPendingCitation(null);
                        setCitationJustInserted(false);
                      }
                    }}
                    className={`px-3 py-1 text-sm rounded-md flex items-center gap-1 ${citationRemovalMode
                        ? "bg-red-700 text-white hover:bg-red-800"
                        : "bg-red-600 text-white hover:bg-red-700"
                      }`}
                    title="Click to enter removal mode, then click on a citation to remove it"
                  >
                    <Trash2 size={16} />
                    Remove Citation
                  </button>
                  <button
                    onClick={() => {
                      fetchCodeViewContent(codeViewFormat, false, true);
                    }}
                    className="px-3 py-1 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700"
                    disabled={codeViewLoading}
                    title="Reload content (preserves inserted citations)"
                  >
                    {codeViewLoading ? "Refreshing..." : "Refresh"}
                  </button>
                  <CodeViewAskAiToggle open={showCodeAssistant} onToggle={() => setShowCodeAssistant((v) => !v)} />
                </div>
                <div className="flex-1 overflow-hidden flex flex-col min-h-0">
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    {citationInsertionMode && (
                      <div className="bg-blue-900 border-b-2 border-blue-600 p-3 text-blue-100 text-sm flex items-center gap-2">
                        <div className="flex-1">
                          <strong>📍 Citation Insertion Mode Active</strong>
                          <div className="text-xs mt-1">
                            Search for the location in your ontology where you want to insert the citation "
                            {pendingCitation?.title || "Citation"}", then click <strong>Insert Here</strong> on the
                            matching line.
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setCitationInsertionMode(false);
                            setPendingCitation(null);
                          }}
                          className="px-2 py-1 text-xs bg-blue-700 hover:bg-blue-600 rounded flex-shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                    {citationRemovalMode && (
                      <div className="bg-red-900 border-b-2 border-red-600 p-3 text-red-100 text-sm flex items-center gap-2">
                        <div className="flex-1">
                          <strong>🗑️ Citation Removal Mode Active</strong>
                          <div className="text-xs mt-1">
                            Citation lines are highlighted in <span className="bg-red-800 px-1 rounded">red</span>. Click
                            on any citation line to remove it. Search for "Citation" or "urn:citation" to find
                            citations.
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setCitationRemovalMode(false);
                          }}
                          className="px-2 py-1 text-xs bg-red-700 hover:bg-red-600 rounded flex-shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                    {!codeViewLoading && codeViewTruncation && !codeViewPage && (
                      <div className="flex items-center gap-2 px-4 py-2 bg-amber-500/10 border-b border-amber-400/30 text-amber-700 dark:text-amber-300 text-sm">
                        <AlertTriangle size={14} className="flex-shrink-0" />
                        <span>
                          This ontology is {(codeViewTruncation.totalChars / (1024 * 1024)).toFixed(0)} MB in this
                          format — too large to edit here
                          {CODE_VIEW_STREAMING_FORMATS.has(codeViewFormat)
                            ? "."
                            : " (OWL/XML, Manchester, and Functional Syntax always require a full reparse to save, so they stay capped regardless of file size)."}
                          {" "}Showing a read-only preview of the first{" "}
                          {codeViewTruncation.previewLines.toLocaleString()} lines. Export the file to view or edit
                          the full content
                          {CODE_VIEW_STREAMING_FORMATS.has(codeViewFormat)
                            ? "."
                            : ", or switch to Turtle/RDF-XML/N-Triples/JSON-LD for a higher editable size limit."}
                        </span>
                        <button
                          onClick={downloadFullCodeViewFile}
                          disabled={isDownloadingCodeView}
                          className="ml-auto px-3 py-1 rounded-md bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0"
                        >
                          Download full file
                        </button>
                      </div>
                    )}
                    {codeViewPage && (
                      <div className="flex items-center gap-3 px-4 py-2 bg-amber-500/10 border-b border-amber-400/30 text-amber-700 dark:text-amber-300 text-sm flex-wrap">
                        <AlertTriangle size={14} className="flex-shrink-0" />
                        <span>
                          {(codeViewPage.totalBytes / (1024 * 1024)).toFixed(0)} MB — read-only. Showing lines{" "}
                          {(codeViewPage.startLine + 1).toLocaleString()}–
                          {(codeViewPage.startLine + codeViewPage.lineCount).toLocaleString()} of{" "}
                          {codeViewPage.totalLines.toLocaleString()}. Export the file to edit it
                          {CODE_VIEW_STREAMING_FORMATS.has(codeViewFormat)
                            ? "."
                            : ", or switch to Turtle/RDF-XML/N-Triples/JSON-LD for a higher editable size limit."}
                        </span>
                        <div className="flex items-center gap-2 ml-auto flex-shrink-0">
                          <button
                            onClick={() => loadCodeViewPage(codeViewPage.startLine - CODE_VIEW_PAGE_LINES)}
                            disabled={codeViewLoading || codeViewPage.startLine <= 0}
                            className="px-2 py-1 rounded-md bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            ← Prev
                          </button>
                          <button
                            onClick={() => loadCodeViewPage(codeViewPage.startLine + codeViewPage.lineCount)}
                            disabled={
                              codeViewLoading ||
                              codeViewPage.startLine + codeViewPage.lineCount >= codeViewPage.totalLines
                            }
                            className="px-2 py-1 rounded-md bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            Next →
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={codeViewPage.totalLines}
                            placeholder="Go to line…"
                            disabled={codeViewLoading}
                            className="w-28 px-2 py-1 rounded-md border border-amber-400/40 bg-transparent text-xs"
                            onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                              if (e.key !== "Enter") return;
                              const line = parseInt((e.target as HTMLInputElement).value, 10);
                              if (!Number.isFinite(line) || line < 1) return;
                              loadCodeViewPage(line - 1);
                            }}
                          />
                          <button
                            onClick={downloadFullCodeViewFile}
                            disabled={isDownloadingCodeView}
                            className="px-3 py-1 rounded-md bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            Download full file
                          </button>
                        </div>
                      </div>
                    )}
                    <CodeViewAskAiStatus recovery={recovery} refreshing={codeViewRefreshing} />
                    {codeViewLoading ? (
                      <CodeViewLoadingNotice />
                    ) : (
                      <CodeHighlighter
                        ref={codeHighlighterRef}
                        content={codeViewContent || "// No content available"}
                        format={codeViewFormat}
                        citationInsertionMode={citationInsertionMode}
                        citationRemovalMode={citationRemovalMode}
                        pendingCitation={pendingCitation}
                        onInsertCitationAt={handleInsertCitationAtLocation}
                        onRemoveCitationAt={handleRemoveCitationAtLocation}
                        onRequestZoteroCitation={() => setShowCitationPicker(true)}
                        onContentChange={handleCodeContentChange}
                        onSaveContent={handleSaveCodeContent}
                        syntaxError={codeViewSyntaxError}
                        readOnly={isViewOnlyMember || !!codeViewTruncation || !!codeViewPage}
                        canExport={subscription.canAccessFeature('hasExport') && !isViewOnlyMember}
                        onExportProAction={handleExportProAction}
                        onUnsavedChangesChange={setCodeViewHasUnsavedEdits}
                        highlightedLineNumbers={highlightedLineNumbers}
                        onSelectionChange={setCodeViewSelection}
                        searchScopeNote={searchScopeNoteFor(codeViewPage, codeViewTruncation)}
                      />
                    )}
                  </div>
                  <LintProblemsPanel
                    issues={codeViewLintIssues}
                    onJumpToLine={(line) => codeHighlighterRef.current?.goToLine(line)}
                    onSaveAnyway={() => {
                      if (codeViewLintIsPostSaveWarning) {
                      setCodeViewLintIssues([]);
                        return;
                      }
                      const pending = lastCodeViewSaveContentRef.current;
                      setCodeViewLintIssues([]);
                      void handleSaveCodeContent(pending, true);
                    }}
                    onDismiss={() => setCodeViewLintIssues([])}
                  />
                </div>
              </div>
            </div>
            {showCodeAssistant && (
              <CodeAssistantLabelOverlayProvider
                value={{
                  enabled: showLabelOverlay,
                  setEnabled: setShowLabelOverlay,
                  labelMap: codeAssistantLabelMap,
                  prefixMappings,
                }}
              >
                <CodeViewAskAiSidebar
                  resize={codeAssistantResize}
                  projectName={projectId || undefined}
                  projectId={projectId || undefined}
                  documentPath={activeFileName || undefined}
                  hasUnsavedCodeViewChanges={codeViewHasUnsavedEdits}
                  onClose={() => setShowCodeAssistant(false)}
                  onApplySuccess={handleCodeAssistantApplied}
                  onShowInCodeView={handleShowInCodeView}
                  recoveryVersion={recoveryVersion}
                  onRecoveryChanged={() => void recovery.refreshRecovery()}
                  onProjectRestored={() => {
                    void fetchCodeViewContent(codeViewFormat, false, true);
                    refreshAfterBulkWriteRef.current("projectRestored");
                  }}
                  editorSelection={
                    codeViewSelection
                      ? { ...codeViewSelection, format: codeViewFormat, pageStartLine: codeViewPage?.startLine ?? 0 }
                      : null
                  }
                  onClearEditorSelection={() => setCodeViewSelection(null)}
                />
              </CodeAssistantLabelOverlayProvider>
            )}
          </div>
        );
      case "SPARQL": {
        const sparqlPlugin = pluginLoader.getInstalledPlugins().find((p: any) => p.id === "sparql-query-plugin");
        const sparqlLoadingState = pluginLoadingStates["sparql-query-plugin"];

        if (sparqlPlugin?.component && projectId) {
          const SparqlPluginComponent = sparqlPlugin.component;
          return (
            <div className="h-full flex flex-col">
              {renderDesktopFusekiBanner()}
              <div className="flex-1 min-h-0">
                <SparqlPluginComponent
                  projectId={projectId}
                  storage={isScopedDemo() ? localStorage : undefined}
                  draftMode={pluginDraftMode}
                  prefixes={(metadata as any)?.prefixes || []}
                  context={{
                    apiClient,
                    showNotification: (msg: string, type: "info" | "success" | "warning" | "error") => {
                      console.log(`[${type}] ${msg}`);
                    },
                  }}
                />
              </div>
            </div>
          );
        }

        return (
          <PluginPlaceholder
            pluginId="sparql-query-plugin"
            pluginName="SPARQL Query Editor"
            description="Full-featured SPARQL query editor with syntax highlighting, query management, CSV export, and live results."
            icon={<DatabaseZap size={32} className="text-white" />}
            features={[
              "Query management (save/load)",
              "Sample queries library",
              "Live query execution",
              "Results in table or JSON",
              "CSV/JSON export",
              "Prefix management",
            ]}
            accentColor="from-purple-500 via-indigo-500 to-blue-600"
            onInstall={() => handleInstallPlugin("sparql-query-plugin")}
            onRetryLoad={() => handleRetryLoadPlugin("sparql-query-plugin")}
            isInstalled={installedPlugins.has("sparql-query-plugin")}
            isLoading={sparqlLoadingState?.loading || false}
            error={sparqlLoadingState?.error}
          />
        );
      }
      case "Graph": {
        if (desktopFusekiBlocked) return renderDesktopFusekiGate();
        const plugin = pluginLoader.getInstalledPlugins().find((p: any) => p.id === "graph-view-plugin");
        const loadingState = pluginLoadingStates["graph-view-plugin"];

        if (plugin?.component && projectId) {
          const PluginComponent = plugin.component;
          const graphActor = resolveMutationActor(user?.userId, user?.username);
          return (
            <PluginComponent
              projectId={projectId}
              context={{
                projectId,
                apiBaseUrl: getBaseUrl(),
                draftMode: pluginDraftMode,
                initialGraphCode: pendingGraphCode,
                userId: graphActor.userId,
                username: graphActor.username,
                assistantKey: assistantKeyBridge,
                permissions: {
                  canEdit: !readonlyMode && !isViewOnlyMember,
                  canDelete: !readonlyMode && !isViewOnlyMember,
                  canShare: true,
                  canExport: true,
                  viewOnly: isViewOnlyMember,
                  draftRequired: !isDesktop() && syncMode !== 'private' && (isProjectDraftEditorRole || (requireDraftForMembers && !isProjectOwner)),
                },
              }}
              onNodeClick={handleGraphNodeClick}
            />
          );
        }

        return (
          <PluginPlaceholder
            pluginId="graph-view-plugin"
            pluginName="Graph Visualization"
            description="Next-generation D3.js-powered graph visualization with hierarchical lazy loading, instant load times, and enterprise-grade 60 FPS performance."
            icon={<Network size={32} className="text-white" />}
            features={[
              "Hierarchical lazy loading",
              "60 FPS performance",
              "Drag-and-drop nodes",
              "Multi-select support",
              "SVG/PNG export",
              "Physics simulation",
            ]}
            accentColor="from-cyan-500 via-blue-500 to-indigo-600"
            onInstall={() => handleInstallPlugin("graph-view-plugin")}
            onRetryLoad={() => handleRetryLoadPlugin("graph-view-plugin")}
            isInstalled={installedPlugins.has("graph-view-plugin")}
            isLoading={loadingState?.loading || false}
            error={loadingState?.error}
          />
        );
      }
      case "SWRL": {
        const plugin = pluginLoader.getInstalledPlugins().find((p: any) => p.id === "swrl-editor-plugin");
        const loadingState = pluginLoadingStates["swrl-editor-plugin"];

        if (plugin?.component && projectId) {
          const PluginComponent = plugin.component;
          return <div className="swrl-workspace h-full min-w-0">
            <PluginComponent key={swrlDraftRevision} projectId={projectId} draftMode={pluginDraftMode}
              draftUserId={pluginDraftMode ? readerUserId(user) : undefined} />
          </div>;
        }

        return (
          <PluginPlaceholder
            pluginId="swrl-editor-plugin"
            pluginName="SWRL Rules Editor"
            description="Create, edit, and execute Semantic Web Rule Language (SWRL) rules with syntax validation and built-in function support."
            icon={<Brain size={32} className="text-white" />}
            features={[
              "Visual rule editor",
              "Syntax validation",
              "Built-in functions",
              "Rule execution engine",
              "Template library",
              "Inference results",
            ]}
            accentColor="from-purple-500 via-violet-500 to-indigo-600"
            onInstall={() => handleInstallPlugin("swrl-editor-plugin")}
            onRetryLoad={() => handleRetryLoadPlugin("swrl-editor-plugin")}
            isInstalled={installedPlugins.has("swrl-editor-plugin")}
            isLoading={loadingState?.loading || false}
            error={loadingState?.error}
          />
        );
      }
      case "Fuzzy": {
        if (desktopFusekiBlocked) return renderDesktopFusekiGate();
        const plugin = pluginLoader.getInstalledPlugins().find((p: any) => p.id === "fuzzy-ontology-plugin");
        const loadingState = pluginLoadingStates["fuzzy-ontology-plugin"];

        if (plugin?.component && projectId) {
          const PluginComponent = plugin.component;
          return <PluginComponent projectId={projectId} draftMode={pluginDraftMode} />;
        }

        return (
          <PluginPlaceholder
            pluginId="fuzzy-ontology-plugin"
            pluginName="Fuzzy Ontology"
            description="Advanced fuzzy ontology support with 5 fuzzy modifiers, 5 membership functions, visual canvas editor, and comprehensive SPARQL integration."
            icon={<Sparkles size={32} className="text-white" />}
            features={[
              "5 fuzzy modifiers",
              "5 membership functions",
              "Visual canvas editor",
              "Real-time curve rendering",
              "T-norms/T-conorms",
              "SPARQL integration",
            ]}
            accentColor="from-amber-500 via-orange-500 to-red-500"
            onInstall={() => handleInstallPlugin("fuzzy-ontology-plugin")}
            onRetryLoad={() => handleRetryLoadPlugin("fuzzy-ontology-plugin")}
            isInstalled={installedPlugins.has("fuzzy-ontology-plugin")}
            isLoading={loadingState?.loading || false}
            error={loadingState?.error}
          />
        );
      }
      case "SpreadsheetImport": {
        const plugin = pluginLoader.getInstalledPlugins().find((p: any) => p.id === "spreadsheet-import-plugin");
        const loadingState = pluginLoadingStates["spreadsheet-import-plugin"];

        if (plugin?.component && projectId) {
          const PluginComponent = plugin.component;
          const actor = resolveMutationActor(user?.userId, user?.username);
          return (
            <PluginComponent
              projectId={projectId}
              context={{ apiClient }}
              userId={actor.userId}
              username={actor.username}
              draftMode={pluginDraftMode}
              onViewOnlyAction={isViewOnlyMember ? handleViewOnlyAction : undefined}
              onDraftRequired={!isDesktop() && isProjectDraftEditorRole && syncMode !== 'private'
                ? () => setShowProPromptType('draftRequired')
                : undefined}
              isDraftEditor={!isDesktop() && isProjectDraftEditorRole}
              onImported={() => {
                codeViewDirtyRef.current = true;
                refreshAfterBulkWriteRef.current("spreadsheetImport");
                if (metadataRefreshTimerRef.current) clearTimeout(metadataRefreshTimerRef.current);
                metadataRefreshTimerRef.current = setTimeout(() => silentRefreshMetadata(), 1500);
              }}
            />
          );
        }

        return (
          <PluginPlaceholder
            pluginId="spreadsheet-import-plugin"
            pluginName="Spreadsheet Import"
            description="Turn spreadsheet rows into classes, individuals and property values with transformation rules, preview the axioms, and import them as one undoable change."
            icon={<FileSpreadsheet size={32} className="text-white" />}
            features={[
              "Excel and CSV",
              "Cellfie-style rules",
              "Axiom preview",
              "Per-row errors",
              "One-step undo",
              "Saved rule sets",
            ]}
            accentColor="from-lime-500 via-green-500 to-emerald-600"
            onInstall={() => handleInstallPlugin("spreadsheet-import-plugin")}
            onRetryLoad={() => handleRetryLoadPlugin("spreadsheet-import-plugin")}
            isInstalled={installedPlugins.has("spreadsheet-import-plugin")}
            isLoading={loadingState?.loading || false}
            error={loadingState?.error}
          />
        );
      }
      case "Changes": {
        const plugin = pluginLoader.getInstalledPlugins().find((p: any) => p.id === "change-assistant-plugin");
        const loadingState = pluginLoadingStates["change-assistant-plugin"];

        if (plugin?.component && projectId) {
          const PluginComponent = plugin.component;
          return <PluginComponent projectId={projectId} draftMode={pluginDraftMode} />;
        }

        return (
          <PluginPlaceholder
            pluginId="change-assistant-plugin"
            pluginName="Change Assistant"
            description="Comprehensive change tracking and collaboration tool with real-time monitoring, conflict detection, approval workflows, and version control integration."
            icon={<GitMerge size={32} className="text-white" />}
            features={[
              "Real-time tracking",
              "Conflict detection",
              "Approval workflows",
              "Diff visualization",
              "Team comments",
              "Rollback support",
            ]}
            accentColor="from-emerald-500 via-teal-500 to-cyan-600"
            onInstall={() => handleInstallPlugin("change-assistant-plugin")}
            onRetryLoad={() => handleRetryLoadPlugin("change-assistant-plugin")}
            isInstalled={installedPlugins.has("change-assistant-plugin")}
            isLoading={loadingState?.loading || false}
            error={loadingState?.error}
          />
        );
      }
      case "Reasoner": {
        const plugin = pluginLoader.getInstalledPlugins().find((p) => p.id === "reasoner-plugin");
        const loadingState = pluginLoadingStates["reasoner-plugin"];

        if (plugin?.component) {
          const PluginComponent = plugin.component;
          return (
            <div className="h-full flex flex-col">
              {renderDesktopFusekiBanner()}
              <div className="flex-1 min-h-0">
                <PluginComponent
                  projectId={projectId || ""}
                  apiBaseUrl={getBaseUrl()}
                  draftUserId={isDraftScopeActive() ? (resolveMutationActor().userId || undefined) : undefined}
                  selectedReasoner={selectedReasoner}
                  reasonerAdvice={reasonerAdvice}
                  isReasonerRunning={isReasonerRunning}
                  isReasonerLoading={isReasonerLoading}
                  reasonerResults={reasonerResults}
                  consistencyResult={consistencyResult}
                  inferredClassHierarchy={inferredClassHierarchy}
                  inferredObjectPropertyHierarchy={inferredObjectPropertyHierarchy}
                  inferredDataPropertyHierarchy={inferredDataPropertyHierarchy}
                  inferredAxioms={inferredAxioms}
                  inferredAxiomsTotal={inferredAxiomsTotal}
                  onStartReasoner={startReasoner}
                  onStopReasoner={stopReasoner}
                  onSelectReasoner={handleSelectReasoner}
                  onToggleSync={toggleReasonerSync}
                  isReasonerSynced={isReasonerSynced}
                  onInferredHierarchyChange={(data: { classHierarchy: any[]; objectPropertyHierarchy: any[]; dataPropertyHierarchy: any[] }) => {
                    inferredClassSnapshotRef.current = null;
                    setInferredClassHierarchy(data.classHierarchy);
                    setInferredObjectPropertyHierarchy(data.objectPropertyHierarchy);
                    setInferredDataPropertyHierarchy(data.dataPropertyHierarchy);
                  }}
                />
              </div>
            </div>
          );
        }

        return (
          <PluginPlaceholder
            pluginId="reasoner-plugin"
            pluginName="OWL Reasoner"
            description="Advanced OWL 2 DL reasoning with classification, consistency checking, explanations, and inferred hierarchies."
            icon={<Zap size={32} className="text-white" />}
            features={[
              "HermiT, ELK, Structural support",
              "Full classification with inferred hierarchy",
              "Consistency checks with unsat explanations",
              "Auto-sync with ontology edits",
              "Export inferred hierarchy (JSON/CSV)",
              "Detailed reasoner statistics",
            ]}
            accentColor="from-indigo-500 via-purple-500 to-pink-500"
            onInstall={() => handleInstallPlugin("reasoner-plugin")}
            onRetryLoad={() => handleRetryLoadPlugin("reasoner-plugin")}
            isInstalled={installedPlugins.has("reasoner-plugin")}
            isLoading={loadingState?.loading || false}
            error={loadingState?.error}
          />
        );
      }
      case "ActiveOntology":
        return (
          <div className="flex flex-col lg:flex-row h-full min-h-0 overflow-hidden">
            <div
              className="flex-1 flex flex-col border-r m-2 rounded shadow-sm overflow-y-auto overflow-x-hidden min-w-0 min-h-0"
              style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)" }}
            >
              {isMetadataLoading && (
                <div
                  className="flex items-center gap-2 px-4 py-2 text-xs border-b shrink-0"
                  style={{ borderColor: "var(--border)", color: "var(--accent)" }}
                >
                  <Loader2 size={14} className="animate-spin flex-shrink-0" />
                  <span>Loading ontology metadata (IRI, annotations, imports)…</span>
                </div>
              )}
              <div
                className="p-4 border-b shrink-0"
                style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-2)" }}
              >
                <div className="flex justify-between items-start mb-4">
                  <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-primary)" }}>
                    Ontology header
                  </h2>
                  {!isViewOnlyMember && (
                    <button
                      onClick={() => setEditOntologyIRIDialogOpen(true)}
                      className="p-1 rounded transition-colors"
                      style={{ color: "var(--accent)" }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--hover-overlay)")}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                      title="Edit Ontology IRIs"
                    >
                      <Edit2 size={14} />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4">
                  <div
                    className="p-3 border rounded shadow-sm"
                    style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)" }}
                  >
                    <div className="text-[10px] font-bold uppercase mb-1" style={{ color: "var(--text-tertiary)" }}>
                      Ontology IRI
                    </div>
                    <div className="flex items-center gap-2">
                      <Globe size={14} className="flex-shrink-0" style={{ color: "var(--accent)" }} />
                      <a
                        data-testid="ontology-iri-value"
                        href={safeHref((metadata as any)?.ontologyIRI)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs break-all font-medium hover:underline"
                        style={{ color: "var(--accent)" }}
                      >
                        {(metadata as any)?.ontologyIRI || "http://www.semanticweb.org/ontology"}
                      </a>
                    </div>
                  </div>

                  <div
                    className="p-3 border rounded shadow-sm"
                    style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)" }}
                  >
                    <div className="text-[10px] font-bold uppercase mb-1" style={{ color: "var(--text-tertiary)" }}>
                      Ontology Version IRI
                    </div>
                    <div className="flex items-center gap-2">
                      <LinkIcon size={14} className="flex-shrink-0" style={{ color: "var(--success)" }} />
                      <div data-testid="ontology-version-iri-value" className="text-xs break-all font-medium" style={{ color: "var(--text-primary)" }}>
                        {(metadata as any)?.versionIRI || "Not specified"}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4" style={{ minHeight: "120px" }}>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
                    Annotations
                  </h3>
                  {!isViewOnlyMember && (
                    <button
                      onClick={() => {
                        setOntologyAnnotationEditTarget(null);
                        setIsOntologyAnnotationDialogOpen(true);
                      }}
                      className="px-2 py-1 text-xs rounded transition-colors"
                      style={{ backgroundColor: "var(--accent)", color: "var(--on-accent)" }}
                      onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.9")}
                      onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}
                    >
                      Add
                    </button>
                  )}
                </div>
                {ontologyAnnotations.length > 0 ? (
                  <div className="space-y-2">
                    {ontologyAnnotations.map((annotation, idx) => {
                      const key = `${annotation.propertyIri}-${annotation.value}-${idx}`;
                      const propertyIri = annotation.propertyIri || "";
                      const propertyLabel = propertyIri.includes("#")
                        ? propertyIri.split("#").pop()
                        : propertyIri.includes("/")
                          ? propertyIri.split("/").pop()
                          : propertyIri;
                      return (
                        <div
                          key={key}
                          data-testid="ontology-annotation-card"
                          className="border rounded-md transition-colors"
                          style={{ borderColor: "var(--border)" }}
                          onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--accent)")}
                          onMouseLeave={(e) => (e.currentTarget.style.borderColor = "var(--border)")}
                        >
                          <div
                            className="px-3 py-2 border-b flex items-center justify-between"
                            style={{ backgroundColor: "var(--accent-tint)", borderColor: "var(--border)" }}
                          >
                            <div>
                              <div className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
                                {propertyLabel}
                              </div>
                              <div
                                className="text-[10px] font-mono truncate"
                                style={{ color: "var(--text-tertiary)" }}
                                title={annotation.propertyIri}
                              >
                                {annotation.propertyIri}
                              </div>
                            </div>
                            {!isViewOnlyMember && (
                              <div className="flex gap-2">
                                <button
                                  onClick={() => {
                                    setOntologyAnnotationEditTarget({
                                      propertyIri: annotation.propertyIri,
                                      value: annotation.value,
                                      datatype: annotation.datatype,
                                    });
                                    setIsOntologyAnnotationDialogOpen(true);
                                  }}
                                  className="px-2 py-1 text-[10px] rounded transition-colors"
                                  style={{ backgroundColor: "var(--surface-2)", color: "var(--text-primary)" }}
                                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--hover-overlay)")}
                                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--surface-2)")}
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() =>
                                    handleDeleteOntologyAnnotation(
                                      annotation.propertyIri,
                                      annotation.value,
                                      annotation.datatype,
                                    )
                                  }
                                  className="px-2 py-1 text-[10px] rounded transition-colors"
                                  style={{ backgroundColor: "var(--error-tint)", color: "var(--error)" }}
                                  onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.8")}
                                  onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}
                                >
                                  Delete
                                </button>
                              </div>
                            )}
                          </div>
                          <div
                            className="px-3 py-2 text-xs"
                            style={{ backgroundColor: "var(--bg)", color: "var(--text-primary)" }}
                          >
                            <div className="break-words">{annotation.value}</div>
                            {annotation.datatype && (
                              <div className="text-[10px] mt-1" style={{ color: "var(--text-tertiary)" }}>
                                Datatype: {shortenDatatype(annotation.datatype)}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className="text-xs italic p-8 text-center border border-dashed rounded"
                    style={{
                      color: "var(--text-tertiary)",
                      backgroundColor: "var(--surface-2)",
                      borderColor: "var(--border)",
                    }}
                  >
                    No annotations defined for this ontology
                  </div>
                )}
              </div>

              <div
                className="relative cursor-ns-resize group"
                style={{
                  height: "6px",
                  backgroundColor: isResizing ? "var(--accent)" : "var(--border)",
                  transition: "background-color 0.2s",
                }}
                onMouseDown={(e) => {
                  setIsResizing(true); e.preventDefault();
                  const startY = e.clientY;
                  const startHeight = bottomTabsHeight;

                  const handleMouseMove = (moveEvent: MouseEvent) => {
                    const deltaY = startY - moveEvent.clientY;
                    const newHeight = Math.max(150, Math.min(600, startHeight + deltaY));
                    setBottomTabsHeight(newHeight);
                  };

                  const handleMouseUp = () => {
                    setIsResizing(false);
                    document.removeEventListener("mousemove", handleMouseMove);
                    document.removeEventListener("mouseup", handleMouseUp);
                  };

                  document.addEventListener("mousemove", handleMouseMove);
                  document.addEventListener("mouseup", handleMouseUp);
                }}
              >
                <div
                  className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1 mx-auto w-12 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                  style={{ backgroundColor: "var(--accent)" }}
                />
              </div>

              <div
                className="border-t flex flex-col"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--surface-2)",
                  height: `${bottomTabsHeight}px`,
                  minHeight: "min(150px, 50%)", maxHeight: "50%", flexShrink: 0,
                }}
              >
                <div
                  className="flex text-[10px] font-bold uppercase tracking-tighter border-b select-none"
                  style={{ backgroundColor: "var(--surface-3)", borderColor: "var(--border)" }}
                >
                  {[
                    { id: "prefixes", label: "Ontology Prefixes", icon: Hash },
                    { id: "imports", label: "Ontology Imports", icon: Download },
                    { id: "axioms", label: "General Class Axioms", icon: Code },
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setActiveOntologySubTab(t.id)}
                      className="px-4 py-2 flex items-center gap-2 border-r transition-all"
                      style={{
                        borderColor: "var(--border)",
                        backgroundColor: activeOntologySubTab === t.id ? "var(--bg)" : "transparent",
                        color: activeOntologySubTab === t.id ? "var(--accent)" : "var(--text-secondary)",
                        borderBottom: activeOntologySubTab === t.id ? "2px solid var(--accent)" : "none",
                      }}
                      onMouseEnter={(e) => {
                        if (activeOntologySubTab !== t.id)
                          e.currentTarget.style.backgroundColor = "var(--hover-overlay)";
                      }}
                      onMouseLeave={(e) => {
                        if (activeOntologySubTab !== t.id) e.currentTarget.style.backgroundColor = "transparent";
                      }}
                    >
                      <t.icon size={12} />
                      {t.label}
                    </button>
                  ))}
                </div>
                <div
                  className="p-2 text-sm overflow-hidden flex-1 flex flex-col"
                  style={{ backgroundColor: "var(--bg)" }}
                >
                  {activeOntologySubTab === "prefixes" && (
                    <div
                      className="border rounded flex flex-col flex-1 overflow-hidden"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <div
                        className="flex items-center justify-between px-3 py-2 border-b flex-shrink-0"
                        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-2)" }}
                      >
                        <div className="text-[11px] font-semibold" style={{ color: "var(--text-primary)" }}>
                          Prefix mappings
                        </div>
                        <button
                          onClick={isViewOnlyMember ? handleViewOnlyAction : handleAddPrefixDialog}
                          className="px-2 py-1 text-[10px] rounded flex items-center gap-1"
                          style={{ backgroundColor: "var(--accent)", color: "var(--on-accent)" }}
                        >
                          <Plus size={12} /> Add Prefix
                        </button>
                      </div>
                      <div className="flex-1 overflow-y-auto">
                        {prefixMappings.length === 0 ? (
                          <div className="p-4 text-center text-xs italic" style={{ color: "var(--text-tertiary)" }}>
                            No prefix mappings defined
                          </div>
                        ) : (
                          <table className="w-full text-left text-xs">
                            <thead className="sticky top-0" style={{ backgroundColor: "var(--surface-1)" }}>
                              <tr className="border-b" style={{ borderColor: "var(--border)" }}>
                                <th className="p-2 font-semibold w-1/4" style={{ color: "var(--text-primary)" }}>
                                  Prefix
                                </th>
                                <th className="p-2 font-semibold" style={{ color: "var(--text-primary)" }}>
                                  Namespace IRI
                                </th>
                                <th className="p-2 w-24" style={{ color: "var(--text-primary)" }}>
                                  Actions
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {prefixMappings.map((p, idx) => (
                                <tr
                                  key={`${p.prefix}-${idx}`}
                                  data-testid="prefix-row"
                                  data-prefix={p.prefix}
                                  className="border-b"
                                  style={{ borderColor: "var(--border)" }}
                                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--hover-overlay)")}
                                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                                >
                                  <td className="p-2 font-mono" style={{ color: "var(--text-primary)" }}>
                                    {p.prefix}
                                  </td>
                                  <td className="p-2 break-all" style={{ color: "var(--accent)" }}>
                                    {p.namespace}
                                  </td>
                                  <td className="p-2">
                                    <div className="flex gap-1">
                                      <button
                                        onClick={isViewOnlyMember ? handleViewOnlyAction : () => handleEditPrefixDialog(p.prefix, p.namespace)}
                                        className="p-1 rounded text-[10px]"
                                        style={{ backgroundColor: "var(--surface-3)", color: "var(--text-primary)" }}
                                        title={isViewOnlyMember ? "View-only: upgrade to edit" : "Edit"}
                                      >
                                        <Edit2 size={12} />
                                      </button>
                                      {isBuiltInPrefix(p.prefix, p.namespace) ? (
                                        <span className="px-1 text-[10px] opacity-60" title="Standard prefix, always available">built-in</span>
                                      ) : (
                                      <button
                                        onClick={isViewOnlyMember ? handleViewOnlyAction : () => handleDeletePrefix(p.prefix)}
                                        className="p-1 rounded text-[10px]"
                                        style={{ backgroundColor: "var(--error-tint)", color: "var(--error)" }}
                                        title={isViewOnlyMember ? "View-only: upgrade to edit" : "Delete"}
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    </div>
                  )}
                  {activeOntologySubTab === "imports" && (
                    <div
                      className="border rounded flex flex-col flex-1 overflow-hidden"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <div
                        className="flex items-center justify-between px-3 py-2 border-b flex-shrink-0"
                        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-2)" }}
                      >
                        <div className="flex items-center gap-3">
                          <div className="text-[11px] font-semibold" style={{ color: "var(--text-primary)" }}>
                            Ontology Imports
                          </div>
                          <div
                            className="flex items-center gap-1 text-[10px]"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            <span>
                              ({ontologyImports.length} {ontologyImports.length === 1 ? "import" : "imports"})
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <label
                            className="flex items-center gap-1.5 text-[10px] cursor-pointer"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            <input
                              type="checkbox"
                              checked={showImportClosure}
                              onChange={(e) => setShowImportClosure(e.target.checked)}
                              className="w-3 h-3"
                            />
                            <span>Show import closure</span>
                          </label>
                          <button
                            onClick={isViewOnlyMember ? handleViewOnlyAction : handleAddImportDialog}
                            className="px-2 py-1 text-[10px] rounded flex items-center gap-1"
                            style={{ backgroundColor: "var(--accent)", color: "var(--on-accent)" }}
                          >
                            <Plus size={12} /> Add Import
                          </button>
                        </div>
                      </div>
                      <div className="flex-1 overflow-y-auto">
                        {ontologyImports.length === 0 ? (
                          <div className="p-6 text-center">
                            <div className="mb-2" style={{ color: "var(--text-tertiary)" }}>
                              <Download size={32} className="mx-auto opacity-30" />
                            </div>
                            <div className="text-xs italic" style={{ color: "var(--text-tertiary)" }}>
                              No ontology imports
                            </div>
                            <div className="text-[10px] mt-1" style={{ color: "var(--text-quaternary)" }}>
                              Click "Add Import" to import an ontology
                            </div>
                          </div>
                        ) : (
                          <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                            {ontologyImports.map((iri, idx) => {
                              const fileName = iri.substring(iri.lastIndexOf("/") + 1) || iri;
                              const isLocal =
                                iri.startsWith("file://") ||
                                (!iri.startsWith("http://") && !iri.startsWith("https://"));
                              const isExpanded = expandedImports.has(iri);
                              const resolutionStatus = getImportResolutionStatus(iri);
                              const statusStyle =
                                resolutionStatus.tone === "success"
                                  ? { backgroundColor: "rgba(34,197,94,0.14)", color: "rgb(34,197,94)" }
                                  : resolutionStatus.tone === "warning"
                                    ? { backgroundColor: "rgba(245,158,11,0.14)", color: "rgb(245,158,11)" }
                                    : resolutionStatus.tone === "error"
                                      ? { backgroundColor: "var(--error-tint)", color: "var(--error)" }
                                      : { backgroundColor: "var(--surface-3)", color: "var(--text-secondary)" };

                              return (
                                <div
                                  key={`${iri}-${idx}`}
                                  className="group"
                                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--hover-overlay)")}
                                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                                >
                                  <div className="flex items-start gap-2 p-2.5">
                                    {showImportClosure && (
                                      <button
                                        onClick={() => {
                                          const newExpanded = new Set(expandedImports);
                                          if (isExpanded) {
                                            newExpanded.delete(iri);
                                          } else {
                                            newExpanded.add(iri);
                                          }
                                          setExpandedImports(newExpanded);
                                        }}
                                        className="p-0.5 rounded hover:bg-opacity-10"
                                        style={{ color: "var(--text-tertiary)" }}
                                      >
                                        {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                      </button>
                                    )}
                                    <div className="flex-shrink-0 mt-0.5">
                                      {isLocal ? (
                                        <FileCode size={14} style={{ color: "var(--accent)" }} />
                                      ) : (
                                        <Globe size={14} style={{ color: "var(--accent)" }} />
                                      )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <div
                                        className="text-[11px] font-medium truncate"
                                        style={{ color: "var(--text-primary)" }}
                                        title={fileName}
                                      >
                                        {fileName}
                                      </div>
                                      <div
                                        className="text-[10px] font-mono break-all mt-0.5"
                                        style={{ color: "var(--text-tertiary)" }}
                                      >
                                        {iri}
                                      </div>
                                      {isLocal && (
                                        <div className="flex items-center gap-1 mt-1">
                                          <span
                                            className="px-1.5 py-0.5 text-[9px] rounded"
                                            style={{
                                              backgroundColor: "var(--surface-3)",
                                              color: "var(--text-secondary)",
                                            }}
                                          >
                                            LOCAL
                                          </span>
                                        </div>
                                      )}
                                      <div className="flex items-center gap-1 mt-1">
                                        <span
                                          className="px-1.5 py-0.5 text-[9px] rounded"
                                          style={statusStyle}
                                          title={resolutionStatus.detail}
                                        >
                                          {resolutionStatus.label}
                                        </span>
                                      </div>
                                      {showImportClosure && isExpanded && (
                                        <div
                                          className="mt-2 ml-4 pl-3 border-l-2 text-[10px] space-y-1"
                                          style={{ borderColor: "var(--border)", color: "var(--text-tertiary)" }}
                                        >
                                          {(importClosureMap[iri] || []).length === 0 ? (
                                            <div className="italic">No transitive imports declared</div>
                                          ) : (
                                            (importClosureMap[iri] || []).map((child, childIdx) => {
                                              const renderClosure = (node: { iri: string; children?: any[] }, depth = 0): React.ReactNode => (
                                                <div key={`${node.iri}-${depth}`} style={{ marginLeft: depth * 12 }}>
                                                  <div className="font-mono break-all">{node.iri}</div>
                                                  {(node.children || []).map((c) => renderClosure(c, depth + 1))}
                                                </div>
                                              );
                                              return <div key={`${child.iri}-${childIdx}`}>{renderClosure(child)}</div>;
                                            })
                                          )}
                                        </div>
                                      )}
                                    </div>
                                    <div className="flex-shrink-0 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                      <button
                                        onClick={isViewOnlyMember ? handleViewOnlyAction : () => handleEditImportDialog(iri)}
                                        className="p-1.5 rounded"
                                        style={{ backgroundColor: "var(--surface-3)", color: "var(--text-primary)" }}
                                        title={isViewOnlyMember ? "View-only: upgrade to edit" : "Edit import"}
                                      >
                                        <Edit2 size={11} />
                                      </button>
                                      <button
                                        onClick={isViewOnlyMember ? handleViewOnlyAction : () => handleRemoveImport(iri)}
                                        className="p-1.5 rounded"
                                        style={{ backgroundColor: "var(--error-tint)", color: "var(--error)" }}
                                        title={isViewOnlyMember ? "View-only: upgrade to edit" : "Remove import"}
                                      >
                                        <Trash2 size={11} />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      {ontologyImports.length > 0 && (
                        <div
                          className="px-3 py-2 border-t text-[10px] flex items-center justify-between"
                          style={{
                            borderColor: "var(--border)",
                            backgroundColor: "var(--surface-2)",
                            color: "var(--text-tertiary)",
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <Info size={12} />
                            <span>
                              Imports are owl:imports declarations. Loaded imports are included in the project graph;
                              declared-only imports were not resolved on this server.
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {activeOntologySubTab === "axioms" && (
                    <div
                      className="border rounded flex flex-col flex-1 overflow-hidden"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <div
                        className="flex items-center justify-between px-3 py-2 border-b flex-shrink-0"
                        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-2)" }}
                      >
                        <div className="text-[11px] font-semibold" style={{ color: "var(--text-primary)" }}>
                          General Class Axioms
                        </div>
                        <button
                          onClick={isViewOnlyMember ? handleViewOnlyAction : () => {
                            setEditingAxiomIndex(null);
                            setAxiomDraft({ definition: "", superClassIri: "" });
                            setAxiomDialogOpen(true);
                          }}
                          className="px-2 py-1 text-[10px] rounded flex items-center gap-1"
                          style={{ backgroundColor: "var(--accent)", color: "var(--on-accent)" }}
                        >
                          <Plus size={12} /> Add Axiom
                        </button>
                      </div>
                      <div className="flex-1 overflow-y-auto">
                        {generalClassAxioms.length === 0 ? (
                          <div className="p-4 text-center italic text-xs" style={{ color: "var(--text-tertiary)" }}>
                            No general class axioms detected
                          </div>
                        ) : (
                          <div style={{ borderColor: "var(--border)" }}>
                            {generalClassAxioms.map((axiomUntyped, idx) => {
                              const axiom = axiomUntyped as any;
                              return (
                              <AxiomRow
                                key={axiom.id || `${axiom.subExpression}-${idx}`}
                                axiom={{
                                  id: axiom.id || `gci_${idx}`,
                                  type: axiom.type || "SubClassOf",
                                  definition: axiom.value || `${axiom.subExpression || axiom.definition || "Anonymous class expression"} SubClassOf ${axiom.superClassIri || axiom.superClass || ""}`,
                                } as any}
                                onEditClick={isViewOnlyMember || (axiom.type && axiom.type !== "SubClassOf") ? undefined : () => handleEditAxiom(idx)}
                                onDelete={isViewOnlyMember ? undefined : () => handleDeleteAxiom(idx)}
                                isViewOnly={isViewOnlyMember}
                                onViewOnlyAction={handleViewOnlyAction}
                              />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="w-full lg:w-80 flex-shrink-0 p-4 overflow-y-auto space-y-4 max-h-[40dvh] lg:max-h-none" style={{ backgroundColor: "var(--bg)" }}>
              {[
                {
                  title: "Ontology metrics",
                  data: {
                    Axiom: (metadata as any)?.axiomCount,
                    "Logical axiom": (metadata as any)?.logicalAxiomCount,
                    "Declaration axiom": (metadata as any)?.declarationAxiomCount,
                    Class: (metadata as any)?.classCount,
                    "Object property": (metadata as any)?.objectPropertyCount,
                    "Data property": (metadata as any)?.dataPropertyCount,
                    Individual: (metadata as any)?.individualCount,
                    "Annotation property": (metadata as any)?.annotationPropertyCount ?? annotationProperties.length,
                    Datatype: (metadata as any)?.datatypeCount,
                    Imports: (metadata as any)?.importsCount,
                    Prefixes: (metadata as any)?.prefixCount,
                    Triples: (metadata as any)?.tripleCount,
                  },
                },
                {
                  title: "Class axioms",
                  data: {
                    SubClassOf: (metadata as any)?.subClassOfAxiomCount,
                    EquivalentClasses: (metadata as any)?.equivalentClassesAxiomCount,
                    DisjointClasses: (metadata as any)?.disjointClassesAxiomCount,
                    "GCI count": (metadata as any)?.gciCount,
                    "Hidden GCI Count": (metadata as any)?.hiddenGciCount,
                  },
                },
                {
                  title: "Property axioms",
                  data: {
                    SubObjectPropertyOf: (metadata as any)?.subObjectPropertyOfAxiomCount,
                    InverseObjectProperties: (metadata as any)?.inverseObjectPropertiesAxiomCount,
                    "Object domain": (metadata as any)?.objectPropertyDomainAxiomCount,
                    "Object range": (metadata as any)?.objectPropertyRangeAxiomCount,
                    "Data domain": (metadata as any)?.dataPropertyDomainAxiomCount,
                    "Data range": (metadata as any)?.dataPropertyRangeAxiomCount,
                  },
                },
                {
                  title: "Assertion axioms",
                  data: {
                    "Class assertions": (metadata as any)?.classAssertionAxiomCount,
                    "Object assertions": (metadata as any)?.objectPropertyAssertionAxiomCount,
                    "Data assertions": (metadata as any)?.dataPropertyAssertionAxiomCount,
                    "Annotation assertions": (metadata as any)?.annotationAssertionAxiomCount,
                  },
                },
              ].map((metricSection) => (
                <div key={metricSection.title}>
                  <h3
                    className="font-semibold text-sm mb-2 border-b pb-1"
                    style={{ color: "var(--text-primary)", borderColor: "var(--border)" }}
                  >
                    {metricSection.title}
                  </h3>
                  <div className="space-y-1 text-xs">
                    {Object.entries(metricSection.data).map(([key, value]) => {
                      if ((value ?? null) === null) return null;

                      const toggleableMetrics: Record<string, number> = {
                        "Annotation property": annotationProperties.length,
                        Datatype: datatypes.length,
                      };
                      const availableCount = toggleableMetrics[key];
                      const mode = metricViewMode[key] || "used";
                      const isToggleable = availableCount !== undefined;
                      const displayValue = isToggleable && mode === "available" ? availableCount : value;
                      const noun = key === "Datatype" ? "datatypes" : "properties";
                      const tooltip = isToggleable
                        ? mode === "used"
                          ? `Showing ${noun} used in this file. Click to see all ${noun} available to pick from.`
                          : `Showing all ${noun} available to pick from. Click to see only what's used in this file.`
                        : undefined;
                      const isHovered = hoveredMetricKey === key;

                      return (
                        <div key={key} className="flex justify-between items-center">
                          <span style={{ color: "var(--text-primary)" }} className="flex items-center gap-1.5">
                            {key}
                            {isToggleable && (
                              <div className="relative flex items-center">
                                <button
                                  onMouseEnter={(e) => {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setMetricTooltipPos({ x: rect.left + rect.width / 2, y: rect.top });
                                    setHoveredMetricKey(key);
                                  }}
                                  onMouseLeave={() => {
                                    setHoveredMetricKey(null);
                                    setMetricTooltipPos(null);
                                  }}
                                  onClick={() =>
                                    setMetricViewMode((prev) => ({
                                      ...prev,
                                      [key]: mode === "used" ? "available" : "used",
                                    }))
                                  }
                                  className="flex items-center justify-center w-5 h-5 rounded-full transition-colors"
                                  style={{
                                    color: mode === "available" ? "var(--accent)" : "var(--text-tertiary)",
                                    backgroundColor: isHovered ? "var(--hover-overlay)" : "transparent",
                                  }}
                                >
                                  {mode === "used" ? <Eye size={12} /> : <EyeOff size={12} />}
                                </button>
                                {isHovered && tooltip && metricTooltipPos && (
                                  <div
                                    className="fixed z-[9999] w-48 px-2.5 py-1.5 rounded-md text-[10px] leading-snug shadow-lg pointer-events-none"
                                    style={{
                                      left: Math.min(
                                        Math.max(metricTooltipPos.x - 96, 8),
                                        window.innerWidth - 192 - 8,
                                      ),
                                      top: metricTooltipPos.y - 8,
                                      transform: "translateY(-100%)",
                                      backgroundColor: "var(--text-primary)",
                                      color: "var(--bg)",
                                    }}
                                  >
                                    {tooltip}
                                  </div>
                                )}
                              </div>
                            )}
                          </span>
                          <span
                            className="font-bold px-1.5 py-0.5 rounded"
                            style={{ color: "var(--text-primary)", backgroundColor: "var(--surface-2)" }}
                          >
                            {Number(displayValue).toLocaleString()}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      case "IndividualsByClass": {
        const filteredInstances = classInstances.filter((ind) => {
          if (!classInstancesQuery) return true;
          const query = classInstancesQuery.toLowerCase();
          return (ind.label || "").toLowerCase().includes(query) || (ind.id || "").toLowerCase().includes(query);
        });
        const directInstances = filteredInstances.filter((ind) => !ind.isInferred);
        const inferredInstances = filteredInstances.filter((ind) => ind.isInferred);
        const visibleInstances =
          classInstancesView === "direct"
            ? directInstances
            : classInstancesView === "inferred"
              ? inferredInstances
              : filteredInstances;

        return (
          <div className="flex flex-col md:flex-row h-full min-h-0 overflow-hidden">
            <ResizableAside storageKey="individuals-hierarchy" defaultWidth={320} stackBelow={768} className="w-full bg-white border-r border-gray-200 flex flex-col max-h-[42dvh] md:max-h-none">
              <div className="p-2 border-b text-sm font-semibold text-gray-700 flex items-center justify-between">
                <span>Class hierarchy</span>
                {selectedClassForIndividuals && (
                  <span className="text-xs text-gray-500">({filteredInstances.length} instances)</span>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-1">
                <EntityHierarchy
                  entitiesTab="Classes"
                  filteredData={classHierarchy}
                  selectedItem={selectedClassForIndividuals}
                  expandedNodes={expandedNodes}
                  searchQuery={classTreeSearchQuery}
                  onSearchQueryChange={setClassTreeSearchQuery}
                  onSelectItem={(item) => {
                    const node = item as TreeNode;
                    setSelectedClassForIndividuals(node);
                    setSelectedItem(node);
                  }}
                  onToggleNode={toggleNode}
                  onAddItem={handleAddItem}
                  onDeleteItem={() =>
                    handleDeleteItem(selectedClassForIndividuals ?? undefined, "Classes")
                  }
                  onMakeSiblingsDisjoint={handleMakeSiblingsDisjoint}
                  onOpenPreferences={() => setEntityPreferencesDialogOpen(true)}
                  onRenameItem={handleRenameItem}
                  onChangeEntityIri={handleChangeEntityIri}
                  onDeprecateItem={(item) => openDeprecate(item, "Classes")}
                  deprecatedIds={deprecatedIds}
                  onMoveClass={handleMoveClass}
                  viewMode={hierarchyViewModes.Classes || "asserted"}
                  onViewModeChange={(mode) =>
                    setHierarchyViewModes((prev) => ({ ...prev, Classes: mode }))
                  }
                  displayMode={hierarchyDisplayMode}
                  onDisplayModeChange={setHierarchyDisplayMode}
                  displayAnnotationPropIri={hierarchyAnnotationPropIri}
                  onDisplayAnnotationPropChange={setHierarchyAnnotationPropIri}
                  customTemplate={hierarchyCustomTemplate}
                  onCustomTemplateChange={setHierarchyCustomTemplate}
                  annotationProperties={hierarchyAnnotationProperties}
                  annotationValues={hierarchyAnnotationValues}
                  importsScope={hierarchyImportsScope}
                  onImportsScopeChange={setHierarchyImportsScope}
                  isReasonerRunning={isReasonerRunning}
                  loadingNodes={loadingNodes}
                  isViewOnly={isViewOnlyMember}
                  onViewOnlyAction={handleViewOnlyAction}
                  isLoading={isEntitiesSectionLoading}
                  onLoadMoreTopLevel={topLevelTruncated ? handleLoadMoreTopLevel : undefined}
                  isLoadingMoreTopLevel={isLoadingMoreTopLevel}
                  topLevelTotal={topLevelTotal}
                />
              </div>
            </ResizableAside>
            <main className="flex-1 p-2 bg-gray-50">
              <div className="border bg-white h-full flex flex-col">
                <div className="flex items-center justify-between text-xs border-b flex-shrink-0">
                  <div className="flex">
                    <button
                      onClick={() => setClassInstancesView("direct")}
                      className={`px-3 py-1.5 border-r font-semibold ${classInstancesView === "direct" ? "bg-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}
                    >
                      Direct instances ({directInstances.length})
                    </button>
                    <button
                      onClick={() => setClassInstancesView("inferred")}
                      className={`px-3 py-1.5 border-r font-semibold ${classInstancesView === "inferred" ? "bg-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}
                    >
                      Inferred ({inferredInstances.length})
                    </button>
                    <button
                      onClick={() => setClassInstancesView("all")}
                      className={`px-3 py-1.5 font-semibold ${classInstancesView === "all" ? "bg-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}
                    >
                      All ({filteredInstances.length})
                    </button>
                  </div>
                  <div className="px-2 flex items-center gap-2">
                    <input
                      value={classInstancesQuery}
                      onChange={(e) => setClassInstancesQuery(e.target.value)}
                      placeholder="Filter individuals..."
                      className="px-2 py-1 text-xs border rounded"
                    />
                    {selectedClassForIndividuals && (
                      <button
                        onClick={() => setCreateIndividualForClassOpen(true)}
                        className="px-2 py-1 text-xs bg-purple-600 text-white rounded hover:bg-purple-700"
                      >
                        + Add Individual
                      </button>
                    )}
                  </div>
                </div>
                {selectedClassForIndividuals ? (
                  <div className="flex-1 flex min-h-0">
                    <div className="w-1/2 border-r border-gray-200 overflow-y-auto">
                      {classInstancesLoading ? (
                        <div className="p-4 text-sm text-gray-600 italic flex items-center justify-center h-full">
                          Loading individuals for {selectedClassForIndividuals.label}...
                        </div>
                      ) : visibleInstances.length > 0 ? (
                        visibleInstances.map((ind) => (
                          <div
                            key={ind.id}
                            onClick={() => setSelectedClassIndividual(ind)}
                            className={`group flex items-center justify-between p-1.5 text-xs hover:bg-gray-100 rounded cursor-pointer ${selectedClassIndividual?.id === ind.id ? "bg-purple-50" : ""}`}
                          >
                            <div className="flex items-center">
                              <User size={12} className="mr-2 text-purple-600" />
                              {ind.label}
                              {ind.isInferred && (
                                <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-purple-100 text-purple-700">
                                  Inferred
                                </span>
                              )}
                            </div>
                            {!ind.isInferred && (
                              <button
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if (!projectId || !selectedClassForIndividuals) return;
                                  try {
                                    await ontologyMutationService.removeClassAssertion(
                                      projectId,
                                      ind.id,
                                      selectedClassForIndividuals.id,
                                    );
                                    markAsUnsaved();
                                    await loadClassInstances();
                                  } catch (error) {
                                    console.error("[Dashboard] Failed to remove class assertion:", error);
                                    notificationService.error("Remove Failed", "Could not remove class assertion.");
                                  }
                                }}
                                className="opacity-0 group-hover:opacity-100 px-2 py-0.5 text-[10px] bg-red-100 text-red-700 rounded hover:bg-red-200"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        ))
                      ) : (
                        <div className="p-4 text-sm text-gray-600 italic flex items-center justify-center h-full">
                          No instances found for {selectedClassForIndividuals.label}.
                        </div>
                      )}
                    </div>
                    <div className="w-1/2 overflow-y-auto bg-gray-50">
                      {selectedClassIndividualLoading ? (
                        <div className="p-4 text-sm text-gray-600 italic flex items-center justify-center h-full">
                          Loading individual details...
                        </div>
                      ) : selectedClassIndividualDetails ? (
                        <div className="p-3 space-y-3 text-xs">
                          <div className="bg-white border border-gray-200 rounded p-2">
                            <div className="font-semibold text-gray-800">{selectedClassIndividualDetails.label}</div>
                            <div className="text-[11px] text-gray-500 font-mono break-all">
                              {selectedClassIndividualDetails.id}
                            </div>
                          </div>
                          <div className="bg-white border border-gray-200 rounded overflow-hidden">
                            <div className="flex bg-purple-50 border-b border-purple-200">
                              <button
                                onClick={() => setClassIndividualInfoTab("annotations")}
                                className={`px-3 py-1.5 text-[11px] font-semibold border-r border-purple-200 ${classIndividualInfoTab === "annotations"
                                    ? "bg-white text-purple-800"
                                    : "text-purple-600 hover:bg-purple-100"
                                  }`}
                              >
                                Annotations
                              </button>
                              <button
                                onClick={() => setClassIndividualInfoTab("usage")}
                                className={`px-3 py-1.5 text-[11px] font-semibold ${classIndividualInfoTab === "usage"
                                    ? "bg-white text-purple-800"
                                    : "text-purple-600 hover:bg-purple-100"
                                  }`}
                              >
                                Usage
                              </button>
                            </div>
                            <div className="min-h-[110px] max-h-[180px] overflow-y-auto p-2">
                              {classIndividualInfoTab === "annotations" ? (
                                selectedClassIndividualDetails.annotations &&
                                  Object.keys(selectedClassIndividualDetails.annotations).length > 0 ? (
                                  <div className="space-y-1">
                                    {Object.entries(selectedClassIndividualDetails.annotations).map(([key, value]) => (
                                      <div
                                        key={key}
                                        className="group flex items-center justify-between text-[11px] text-gray-600"
                                      >
                                        <span className="truncate">
                                          <span className="font-mono">{getLocalName(key) || key}</span>: {String(value)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-[11px] text-gray-400">No annotations</div>
                                )
                              ) : classIndividualUsageLoading ? (
                                <div className="text-[11px] text-gray-400">Loading usage...</div>
                              ) : classIndividualUsages.length > 0 ? (
                                <div className="space-y-1">
                                  {classIndividualUsages.map((usage, index) => (
                                    <div key={index} className="text-[11px] text-gray-600 bg-gray-50 rounded px-2 py-1">
                                      <span className="font-semibold text-purple-700 uppercase mr-2">
                                        {usage.type || "usage"}
                                      </span>
                                      <span className="font-mono">
                                        {usage.subjectLabel || usage.subject || usage.context || JSON.stringify(usage)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-[11px] text-gray-400">No usage found</div>
                              )}
                            </div>
                          </div>
                          <div className="bg-white border border-gray-200 rounded p-2">
                            <div className="flex items-center justify-between mb-1">
                              <div className="font-semibold text-gray-700">Types</div>
                              <button
                                onClick={() => setClassIndividualTypeDialogOpen(true)}
                                className="px-2 py-0.5 text-[10px] bg-purple-100 text-purple-700 rounded hover:bg-purple-200"
                              >
                                Add
                              </button>
                            </div>
                            {selectedClassIndividualDetails.types?.length ? (
                              <div className="space-y-1">
                                {selectedClassIndividualDetails.types.map((type) => (
                                  <div
                                    key={type}
                                    className="group flex items-center justify-between text-[11px] text-gray-600"
                                  >
                                    <span className="truncate">{getLocalName(type)}</span>
                                    <button
                                      onClick={async () => {
                                        if (!projectId || !selectedClassIndividualDetails) return;
                                        try {
                                          await ontologyMutationService.removeClassAssertion(
                                            projectId,
                                            selectedClassIndividualDetails.id,
                                            type,
                                          );
                                          markAsUnsaved();
                                          if (selectedClassForIndividuals?.id === type) {
                                            await loadClassInstances();
                                          }
                                          await refreshSelectedClassIndividualDetails(true);
                                        } catch (error) {
                                          console.error("[Dashboard] Failed to remove type assertion:", error);
                                          notificationService.error(
                                            "Remove Failed",
                                            "Could not remove type assertion.",
                                          );
                                        }
                                      }}
                                      className="opacity-0 group-hover:opacity-100 px-2 py-0.5 text-[10px] bg-red-100 text-red-700 rounded hover:bg-red-200"
                                    >
                                      Remove
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] text-gray-400">No types</div>
                            )}
                          </div>
                          <div className="bg-white border border-gray-200 rounded p-2">
                            <div className="font-semibold text-gray-700 mb-1">Same / Different individuals</div>
                            <div className="space-y-2">
                              <div>
                                <div className="flex items-center justify-between">
                                  <div className="text-[10px] uppercase text-gray-500 font-semibold">Same Individual As</div>
                                  <button
                                    onClick={() => openClassIndividualSameDiffDialog("same")}
                                    className="px-2 py-0.5 text-[10px] bg-purple-100 text-purple-700 rounded hover:bg-purple-200"
                                  >
                                    Add
                                  </button>
                                </div>
                                {selectedClassIndividualDetails.sameIndividualAs?.length ? (
                                  <div className="space-y-1">
                                    {selectedClassIndividualDetails.sameIndividualAs.map((iri) => (
                                      <div key={iri} className="group flex items-center justify-between text-[11px] text-gray-600">
                                        <span className="truncate">{getLocalName(iri) || iri}</span>
                                        <button
                                          onClick={() => deleteClassIndividualSameDifferent("same", iri)}
                                          className="opacity-0 group-hover:opacity-100 px-2 py-0.5 text-[10px] bg-red-100 text-red-700 rounded hover:bg-red-200"
                                        >
                                          Remove
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-[11px] text-gray-400">No same individual assertions</div>
                                )}
                              </div>
                              <div>
                                <div className="flex items-center justify-between">
                                  <div className="text-[10px] uppercase text-gray-500 font-semibold">Different Individuals</div>
                                  <button
                                    onClick={() => openClassIndividualSameDiffDialog("different")}
                                    className="px-2 py-0.5 text-[10px] bg-purple-100 text-purple-700 rounded hover:bg-purple-200"
                                  >
                                    Add
                                  </button>
                                </div>
                                {selectedClassIndividualDetails.differentIndividualFrom?.length ? (
                                  <div className="space-y-1">
                                    {selectedClassIndividualDetails.differentIndividualFrom.map((iri) => (
                                      <div key={iri} className="group flex items-center justify-between text-[11px] text-gray-600">
                                        <span className="truncate">{getLocalName(iri) || iri}</span>
                                        <button
                                          onClick={() => deleteClassIndividualSameDifferent("different", iri)}
                                          className="opacity-0 group-hover:opacity-100 px-2 py-0.5 text-[10px] bg-red-100 text-red-700 rounded hover:bg-red-200"
                                        >
                                          Remove
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-[11px] text-gray-400">No different individual assertions</div>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="bg-white border border-gray-200 rounded p-2">
                            <div className="flex items-center justify-between mb-1">
                              <div className="font-semibold text-gray-700">Annotations</div>
                              <button
                                onClick={() => setClassIndividualAnnotationDialogOpen(true)}
                                className="px-2 py-0.5 text-[10px] bg-purple-100 text-purple-700 rounded hover:bg-purple-200"
                              >
                                Add
                              </button>
                            </div>
                            {selectedClassIndividualDetails.annotations &&
                              Object.keys(selectedClassIndividualDetails.annotations).length > 0 ? (
                              <div className="space-y-1">
                                {Object.entries(selectedClassIndividualDetails.annotations).map(([key, value]) => (
                                  <div
                                    key={key}
                                    className="group flex items-center justify-between text-[11px] text-gray-600"
                                  >
                                    <span className="truncate">
                                      <span className="font-mono">{getLocalName(key) || key}</span>: {String(value)}
                                    </span>
                                    <button
                                      onClick={async () => {
                                        if (!projectId || !selectedClassIndividualDetails) return;
                                        try {
                                          await ontologyMutationService.deleteAnnotation(
                                            projectId,
                                            selectedClassIndividualDetails.id,
                                            key,
                                            String(value),
                                          );
                                          await refreshSelectedClassIndividualDetails(true);
                                        } catch (error) {
                                          console.error("[Dashboard] Failed to remove annotation:", error);
                                          notificationService.error("Remove Failed", "Could not remove annotation.");
                                        }
                                      }}
                                      className="opacity-0 group-hover:opacity-100 px-2 py-0.5 text-[10px] bg-red-100 text-red-700 rounded hover:bg-red-200"
                                    >
                                      Remove
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] text-gray-400">No annotations</div>
                            )}
                          </div>
                          <div className="bg-white border border-gray-200 rounded p-2">
                            <div className="flex items-center justify-between mb-1">
                              <div className="font-semibold text-gray-700">Property assertions</div>
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => {
                                    setClassIndividualPropertyIsObject(true);
                                    setClassIndividualPropertyDialogOpen(true);
                                  }}
                                  className="px-2 py-0.5 text-[10px] bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
                                >
                                  Add object
                                </button>
                                <button
                                  onClick={() => {
                                    setClassIndividualPropertyIsObject(false);
                                    setClassIndividualPropertyDialogOpen(true);
                                  }}
                                  className="px-2 py-0.5 text-[10px] bg-green-100 text-green-700 rounded hover:bg-green-200"
                                >
                                  Add data
                                </button>
                              </div>
                            </div>
                            {selectedClassIndividualDetails.propertyAssertions?.length ? (
                              <div className="space-y-1">
                                {selectedClassIndividualDetails.propertyAssertions.map((assertion) => (
                                  <div
                                    key={assertion.id}
                                    className={`group flex items-center justify-between text-[11px] ${assertion.isInferred ? "text-amber-800 bg-amber-50 border border-amber-100 rounded px-1" : "text-gray-600"
                                      }`}
                                  >
                                    <span className="truncate">
                                      <span className="font-semibold">{assertion.propertyLabel}</span>
                                      {assertion.isNegative ? " (not)" : ""}:{" "}
                                      {assertion.targetLabel || assertion.targetIri || assertion.targetLiteral}
                                      {assertion.isInferred && (
                                        <span className="ml-1 text-[9px] uppercase font-semibold text-amber-700">inferred</span>
                                      )}
                                    </span>
                                    {!assertion.isInferred && (
                                      <button
                                        onClick={async () => {
                                          if (!projectId || !selectedClassIndividualDetails) return;
                                          try {
                                            if (assertion.isObjectProperty) {
                                              const target = assertion.targetIri || assertion.targetLabel;
                                              if (!target) return;
                                              if (assertion.isNegative) {
                                                await ontologyMutationService.deleteNegativeObjectPropertyAssertion(
                                                  projectId,
                                                  selectedClassIndividualDetails.id,
                                                  assertion.propertyIri,
                                                  target,
                                                );
                                              } else {
                                                await ontologyMutationService.deleteObjectPropertyAssertion(
                                                  projectId,
                                                  selectedClassIndividualDetails.id,
                                                  assertion.propertyIri,
                                                  target,
                                                );
                                              }
                                            } else {
                                              const value = assertion.targetLiteral;
                                              if (!value) return;
                                              if (assertion.isNegative) {
                                                await ontologyMutationService.deleteNegativeDataPropertyAssertion(
                                                  projectId,
                                                  selectedClassIndividualDetails.id,
                                                  assertion.propertyIri,
                                                  value, undefined, undefined, assertion,
                                                );
                                              } else {
                                                await ontologyMutationService.deleteDataPropertyAssertion(
                                                  projectId,
                                                  selectedClassIndividualDetails.id,
                                                  assertion.propertyIri,
                                                  value, undefined, undefined, assertion,
                                                );
                                              }
                                            }
                                            await refreshSelectedClassIndividualDetails(true);
                                          } catch (error) {
                                            console.error("[Dashboard] Failed to remove property assertion:", error);
                                            notificationService.error(
                                              "Remove Failed",
                                              "Could not remove property assertion.",
                                            );
                                          }
                                        }}
                                        className="opacity-0 group-hover:opacity-100 px-2 py-0.5 text-[10px] bg-red-100 text-red-700 rounded hover:bg-red-200"
                                      >
                                        Remove
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] text-gray-400">No assertions</div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="p-4 text-sm text-gray-400 italic flex items-center justify-center h-full">
                          Select an individual to see details.
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-4 text-sm text-gray-400 italic flex items-center justify-center h-full">
                    Select a class to view its instances.
                  </div>
                )}
              </div>
            </main>
          </div>
        );
      }
      case "DLQuery":
        const builtInIris = new Set([
          "http://www.w3.org/2002/07/owl#Thing",
          "http://www.w3.org/2002/07/owl#topObjectProperty",
          "http://www.w3.org/2002/07/owl#topDataProperty",
        ]);

        const flattenClassHierarchy = (nodes: TreeNode[]): { id: string; label: string }[] => {
          const result: { id: string; label: string }[] = [];
          const traverse = (nodeList: TreeNode[]) => {
            for (const node of nodeList) {
              if (!builtInIris.has(node.id)) {
                result.push({ id: node.id, label: node.label });
              }
              if (node.children && node.children.length > 0) {
                traverse(node.children);
              }
            }
          };
          traverse(nodes);
          return result;
        };

        const flattenPropertyHierarchy = (nodes: Property[]): { id: string; label: string }[] => {
          const result: { id: string; label: string }[] = [];
          const traverse = (nodeList: any[]) => {
            for (const node of nodeList) {
              if (!builtInIris.has(node.id)) {
                result.push({ id: node.id, label: node.label });
              }
              if (node.children && node.children.length > 0) {
                traverse(node.children);
              }
            }
          };
          traverse(nodes);
          return result;
        };

        return (
          <div className="h-full flex flex-col">
            {renderDesktopFusekiBanner()}
            <div className="flex-1 min-h-0">
              <DLQueryPanel
                projectId={projectId || ""}
                classHierarchy={classHierarchy}
                expandedClassNodeIds={expandedNodes}
                onToggleClassNode={toggleNode}
                classes={flattenClassHierarchy(classHierarchy)}
                objectProperties={flattenPropertyHierarchy(objectPropertyHierarchy)}
                dataProperties={flattenPropertyHierarchy(dataPropertyHierarchy)}
                individuals={individuals.map((i) => ({ id: i.id, label: i.label }))}
                metrics={{
                  classCount: (metadata as any)?.classCount,
                  objectPropertyCount: (metadata as any)?.objectPropertyCount,
                  dataPropertyCount: (metadata as any)?.dataPropertyCount,
                  individualCount: (metadata as any)?.individualCount,
                }}
                apiClient={apiClient}
                onAddToOntology={async (expression, className) => {
                  try {
                    await ontologyMutationService.addDlQueryClass(projectId || "", expression, className, user?.email);
                    showToast(`Created class "${className}"`, "success");
                    await refreshClassHierarchy();
                    await fetchData(projectId, false);
                  } catch (e) {
                    const status = (e as any)?.status ?? (e as any)?.response?.status ?? (e as any)?.data?.status;
                    if (status !== 404) {
                      console.warn("DL add failed:", e);
                      showToast(`Failed to create class: ${className}`, "error");
                      return;
                    }

                    const normalizedExpr = (expression || "").trim();
                    const byIri = normalizedExpr.startsWith("http://") || normalizedExpr.startsWith("https://");
                    const target = byIri
                      ? normalizedExpr
                      : flattenClassHierarchy(classHierarchy).find(
                        (c) => c.label?.toLowerCase() === normalizedExpr.toLowerCase(),
                      )?.id;

                    if (!target) {
                      showToast("Only simple class names are supported for Add to Ontology right now.", "warning");
                      return;
                    }

                    const normalizedClassName = (className || "").trim().replace(/\s+/g, "_");
                    const base = target.includes("#")
                      ? target.split("#")[0] + "#"
                      : target.includes("/")
                        ? target.substring(0, target.lastIndexOf("/") + 1)
                        : "http://example.com/ont#";

                    const newIri = base + normalizedClassName;

                    try {
                      await ontologyMutationService.addDlQueryClassViaMutations(
                        projectId || "",
                        newIri,
                        className,
                        target,
                        user?.email,
                        user?.username || user?.email,
                      );
                      showToast(`Created class "${className}"`, "success");
                      await refreshClassHierarchy();
                      await fetchData(projectId, false);
                    } catch (e2) {
                      console.warn("Mutation fallback failed:", e2);
                      showToast(`Failed to create class: ${className}`, "error");
                    }
                  }
                }}
                showNotification={(message, type) => showToast(message, type)}
              />
            </div>
          </div>
        );
      default:
        return <div className="p-6 text-gray-400">Select a tab</div>;
    }
  };

  const handleOpenClassSelector = (target: "domain" | "range", editingItem?: string) => {
    setSelectorTarget(target);
    setSelectorEditingItem(editingItem || null);

    if (target === "range" && (selectedItem as any)?.type === "DatatypeProperty") {
      setIsDataPropertyRangeDialogOpen(true);
      return;
    }

    if (editingItem) {
      const isPlainIri = editingItem.startsWith('http://') || editingItem.startsWith('https://') || editingItem.startsWith('urn:');
      if (isPlainIri) {
        setSelectorAllowedTabs(['hierarchy', 'dataRestriction', 'classExpression']);
        setSelectorInitialTab('hierarchy');
      } else {
        setSelectorAllowedTabs(['objectRestriction', 'dataRestriction', 'classExpression']);
        setSelectorInitialTab('objectRestriction');
      }
    } else {
      setSelectorAllowedTabs(['hierarchy', 'objectRestriction', 'dataRestriction', 'classExpression']);
      setSelectorInitialTab('hierarchy');
    }

    setIsClassExpressionDialogOpen(true);
  };

  const handleDataPropertyRangeConfirm = async (datatypeIri: string) => {
    if (!selectedItem || !projectId) return;

    try {
      const editing = selectorEditingItem;
      const namedRange = namedDatatypeIri(datatypeIri);
      const range = namedRange ?? datatypeIri;
      const oldRange = editing && namedDatatypeIri(editing);
      const ranges = (selectedItem as Property).ranges || [];
      if (editing && !oldRange) {
        showNotification("This range is an expression. Open Code View to replace it.", "warning");
        return;
      }
      if (oldRange && !namedRange) {
        await ontologyMutationService.applyMutations(projectId, [
          { type: "deletePropertyRange", iri: selectedItem.id, target: oldRange },
          { type: "addPropertyRange", iri: selectedItem.id, target: range },
        ], undefined, user?.email, user?.username);
      } else if (oldRange) {
        await ontologyMutationService.editRelation(projectId, {
          operation: "edit", relationshipType: "range", entityIri: selectedItem.id,
          oldTargetIri: oldRange, targetIri: range, userId: user?.userId, username: user?.username,
        });
      } else {
        await ontologyMutationService.addPropertyRange(projectId, selectedItem.id, range, user?.email, user?.username);
      }
      const updated = editing ? ranges.map(value => value === editing ? range : value) : [...ranges, range];
      updateItemInState({ ...selectedItem, ranges: [...new Set(updated)] });
      setIsDataPropertyRangeDialogOpen(false);
      setSelectorTarget(null);
      setSelectorEditingItem(null);
    } catch {
      showNotification("Could not save the data property range.", "error");
    }
  };

  const handleOpenPropertySelector = (target: "subProperty" | "inverse" | "disjoint" | "equivalent", editingItem?: string) => {
    setSelectorTarget(target);
    setSelectorEditingItem(editingItem || null);
    setIsObjectPropertyExpressionDialogOpen(true);
  };

const handleManchesterConfirm = async (expression: string, restrictionData?: any) => {
  if (!selectedItem || !projectId || !selectorTarget) return;
  const target = selectorTarget as "domain" | "range";
  const editing = selectorEditingItem;
  const isDataProperty = (selectedItem as any)?.type === "DatatypeProperty";
  const relationType = target === "domain" ? "Domain" : "Range";
  const userId = user?.userId || "anonymous";
  const username = user?.username || "Anonymous";

  try {
    if (editing) {
      if (isManchesterClassExpression(editing)) {
        await expressionService.deletePropertyExpressionAxiom(
          projectId, selectedItem.id, relationType, editing, isDataProperty, userId, username,
        );
      } else if (isSimpleOntologyIri(editing)) {
        if (target === "domain") {
          await ontologyMutationService.deletePropertyDomain(projectId, selectedItem.id, editing, userId, username);
        } else {
          await ontologyMutationService.deletePropertyRange(projectId, selectedItem.id, editing, userId, username);
        }
      }
    }

    if (restrictionData) {
      if (target === "domain") {
        await ontologyMutationService.addPropertyDomain(projectId, selectedItem.id, expression, userId, username, restrictionData);
      } else {
        await ontologyMutationService.addPropertyRange(projectId, selectedItem.id, expression, userId, username, restrictionData);
      }
    } else if (isManchesterClassExpression(expression)) {
      await expressionService.addPropertyExpressionAxiom(
        projectId, selectedItem.id, relationType, expression, isDataProperty, userId, username,
      );
    } else if (target === "domain") {
      await ontologyMutationService.addPropertyDomain(projectId, selectedItem.id, expression, userId, username);
    } else {
      await ontologyMutationService.addPropertyRange(projectId, selectedItem.id, expression, userId, username);
    }

    const prop = selectedItem as Property;
    if (target === "domain") {
      updateItemInState({
        ...selectedItem,
        domains: editing
          ? (prop.domains || []).map((d) => (d === editing ? expression : d))
          : [...(prop.domains || []), expression],
      });
    } else {
      updateItemInState({
        ...selectedItem,
        ranges: editing
          ? (prop.ranges || []).map((r) => (r === editing ? expression : r))
          : [...(prop.ranges || []), expression],
      });
    }
  } catch (error) {
    console.error(`Failed to ${editing ? 'replace' : 'add'} ${selectorTarget}`, error);
    notificationService.error("Property axiom", `Failed to ${editing ? 'update' : 'add'} ${target}`);
  } finally {
    setIsClassExpressionDialogOpen(false);
    setSelectorTarget(null);
    setSelectorEditingItem(null);
  }
};

  const handlePropertySelected = async (expression: string) => {
    if (!selectedItem || !projectId || !selectorTarget) return;
    const target = selectorTarget as "subProperty" | "inverse" | "disjoint" | "equivalent";
    const editing = selectorEditingItem;
    const prop = selectedItem as Property;

    try {
      if (editing) {
        await ontologyMutationService.editRelation(projectId, {
          operation: 'edit',
          entityIri: selectedItem.id,
          relationshipType: target,
          oldTargetIri: editing,
          targetIri: expression,
          userId: user?.userId || "anonymous",
          username: user?.username || "Anonymous",
        });
        const replace = (arr: string[] | undefined) => (arr || []).map(v => v === editing ? expression : v);
        if (target === "subProperty") updateItemInState({ ...selectedItem, superProperties: replace(prop.superProperties) });
        if (target === "inverse") updateItemInState({ ...selectedItem, inverseProperties: replace(prop.inverseProperties) });
        if (target === "disjoint") updateItemInState({ ...selectedItem, disjointProperties: replace(prop.disjointProperties) });
        if (target === "equivalent") updateItemInState({ ...selectedItem, equivalentProperties: replace(prop.equivalentProperties as string[] | undefined) });
      } else {
        switch (target) {
          case "subProperty":
            await ontologyMutationService.addSubPropertyOf(projectId, selectedItem.id, expression, user?.email || "anonymous", user?.username || "Anonymous");
            updateItemInState({ ...selectedItem, superProperties: [...(prop.superProperties || []), expression] });
            break;
          case "inverse":
            await ontologyMutationService.addInverseProperty(projectId, selectedItem.id, expression, user?.email || "anonymous", user?.username || "Anonymous");
            updateItemInState({ ...selectedItem, inverseProperties: [...(prop.inverseProperties || []), expression] });
            break;
          case "disjoint":
            await ontologyMutationService.addDisjointProperty(projectId, selectedItem.id, expression, user?.email || "anonymous", user?.username || "Anonymous");
            updateItemInState({ ...selectedItem, disjointProperties: [...(prop.disjointProperties || []), expression] });
            break;
          case "equivalent":
            await ontologyMutationService.addEquivalentProperty(projectId, selectedItem.id, expression, user?.email || "anonymous", user?.username || "Anonymous");
            updateItemInState({ ...selectedItem, equivalentProperties: [...(prop.equivalentProperties as string[] || []), expression] });
            break;
        }
      }
      if (target === "subProperty") await refreshProperties();
    } catch (error) {
      console.error(`Failed to ${editing ? 'replace' : 'add'} ${selectorTarget}`, error);
    } finally {
      setIsObjectPropertyExpressionDialogOpen(false);
      setIsPropertyExpressionDialogOpen(false);
      setSelectorTarget(null);
      setSelectorEditingItem(null);
    }
  };

  const handleObjectPropertySelected = async (expression: string, isInverse: boolean) => {
    if (!selectedItem || !projectId || !selectorTarget) return;
    const target = selectorTarget as "subProperty" | "inverse" | "disjoint" | "equivalent";
    const editing = selectorEditingItem;

    try {
      const finalExpression = isInverse ? `inverse(${expression})` : expression;

      if (isInverse && (target === "inverse" || target === "equivalent")) {
        const prop = selectedItem as Property;
        const inverse = prop.inverseProperties || [];
        const equivalent = (prop.equivalentProperties || []) as string[];
        const toEquivalent = target === "inverse";
        const ops = invertedPropertyEdit(prop.id, target, expression, editing);
        await ontologyMutationService.applyMutations(projectId, ops, undefined, user?.email, user?.username);
        updateItemInState({ ...selectedItem,
          inverseProperties: toEquivalent ? inverse.filter(v => v !== editing) : [...new Set([...inverse, expression])],
          equivalentProperties: toEquivalent ? [...new Set([...equivalent, expression])] : equivalent.filter(v => v !== editing),
        });
        return;
      }
      if (editing) {
        await ontologyMutationService.editRelation(projectId, {
          operation: 'edit',
          entityIri: selectedItem.id,
          relationshipType: target,
          oldTargetIri: editing,
          targetIri: finalExpression,
          userId: user?.userId || "anonymous",
          username: user?.username || "Anonymous",
        });
        const replace = (arr: string[] | undefined) =>
          (arr || []).map(v => v === editing ? finalExpression : v);
        const prop = selectedItem as Property;
        if (target === "subProperty") updateItemInState({ ...selectedItem, superProperties: replace(prop.superProperties) });
        if (target === "inverse") updateItemInState({ ...selectedItem, inverseProperties: replace(prop.inverseProperties) });
        if (target === "disjoint") updateItemInState({ ...selectedItem, disjointProperties: replace(prop.disjointProperties) });
        if (target === "equivalent") updateItemInState({ ...selectedItem, equivalentProperties: replace(prop.equivalentProperties as string[] | undefined) });
      } else {
        switch (target) {
          case "subProperty":
            await ontologyMutationService.addSubPropertyOf(
              projectId, selectedItem.id, expression,
              user?.email || "anonymous", user?.username || "Anonymous",
            );
            updateItemInState({
              ...selectedItem,
              superProperties: [...((selectedItem as Property).superProperties || []), expression],
            });
            break;
          case "inverse":
            await ontologyMutationService.addInverseProperty(
              projectId, selectedItem.id, expression,
              user?.email || "anonymous", user?.username || "Anonymous",
            );
            updateItemInState({
              ...selectedItem,
              inverseProperties: [...((selectedItem as Property).inverseProperties || []), expression],
            });
            break;
          case "disjoint":
            await ontologyMutationService.addDisjointProperty(
              projectId, selectedItem.id, finalExpression,
              user?.email || "anonymous", user?.username || "Anonymous",
            );
            updateItemInState({
              ...selectedItem,
              disjointProperties: [...((selectedItem as Property).disjointProperties || []), finalExpression],
            });
            break;
          case "equivalent": {
            const existing = (selectedItem as Property).equivalentProperties || [];
            await ontologyMutationService.addEquivalentProperty(
              projectId, selectedItem.id, finalExpression,
              user?.email || "anonymous", user?.username || "Anonymous",
            );
            updateItemInState({ ...selectedItem, equivalentProperties: [...existing as string[], finalExpression] });
            break;
          }
        }
      }
      if (target === "subProperty") await refreshProperties();
    } catch (error) {
      console.error(`Failed to ${editing ? 'replace' : 'add'} ${target}`, error);
    } finally {
      setIsObjectPropertyExpressionDialogOpen(false);
      setSelectorTarget(null);
      setSelectorEditingItem(null);
    }
  };

  const [annotationEditingItem, setAnnotationEditingItem] = useState<{ rel: 'domain' | 'range' | 'subProperty'; iri: string } | null>(null);

  const handleOpenAnnotationDomainDialog = (editingItem?: string) => {
    if (entitiesTab === "AnnotationProperties") {
      setAnnotationEditingItem(editingItem ? { rel: 'domain', iri: editingItem } : null);
      setIsAnnotationDomainDialogOpen(true);
    }
  };

  const handleOpenAnnotationRangeDialog = (editingItem?: string) => {
    if (entitiesTab === "AnnotationProperties") {
      setAnnotationEditingItem(editingItem ? { rel: 'range', iri: editingItem } : null);
      setIsAnnotationRangeDialogOpen(true);
    }
  };

  const handleOpenAnnotationSuperpropertyDialog = (editingItem?: string) => {
    if (entitiesTab === "AnnotationProperties") {
      setAnnotationEditingItem(editingItem ? { rel: 'subProperty', iri: editingItem } : null);
      setIsAnnotationSuperpropertyDialogOpen(true);
    }
  };

  const handleAnnotationDomainConfirm = async (domainIri: string) => {
    if (!selectedItem || !projectId) return;
    const editing = annotationEditingItem?.rel === 'domain' ? annotationEditingItem.iri : null;
    try {
      if (editing) {
        await ontologyMutationService.editRelation(projectId, { operation: 'edit', entityIri: selectedItem.id, relationshipType: 'domain', oldTargetIri: editing, targetIri: domainIri, userId: user?.email || "anonymous", username: user?.username || "Anonymous" });
        const extendedItem = selectedItem as AnnotationProperty & { domains?: string[] };
        updateItemInState({ ...selectedItem, domains: (extendedItem.domains || []).map(d => d === editing ? domainIri : d) });
      } else {
        await ontologyMutationService.addPropertyDomain(projectId, selectedItem.id, domainIri, user?.email || "anonymous", user?.username || "Anonymous");
        const extendedItem = selectedItem as AnnotationProperty & { domains?: string[] };
        updateItemInState({ ...selectedItem, domains: [...(extendedItem.domains || []), domainIri] });
      }
    } catch (error) {
      console.error("Failed to add/replace annotation property domain", error);
    } finally {
      setIsAnnotationDomainDialogOpen(false);
      setAnnotationEditingItem(null);
    }
  };

  const handleAnnotationRangeConfirm = async (rangeIri: string) => {
    if (!selectedItem || !projectId) return;
    const editing = annotationEditingItem?.rel === 'range' ? annotationEditingItem.iri : null;
    try {
      if (editing) {
        await ontologyMutationService.editRelation(projectId, { operation: 'edit', entityIri: selectedItem.id, relationshipType: 'range', oldTargetIri: editing, targetIri: rangeIri, userId: user?.email || "anonymous", username: user?.username || "Anonymous" });
        const extendedItem = selectedItem as AnnotationProperty & { ranges?: string[] };
        updateItemInState({ ...selectedItem, ranges: (extendedItem.ranges || []).map(r => r === editing ? rangeIri : r) });
      } else {
        await ontologyMutationService.addPropertyRange(projectId, selectedItem.id, rangeIri, user?.email || "anonymous", user?.username || "Anonymous");
        const extendedItem = selectedItem as AnnotationProperty & { ranges?: string[] };
        updateItemInState({ ...selectedItem, ranges: [...(extendedItem.ranges || []), rangeIri] });
      }
    } catch (error) {
      console.error("Failed to add/replace annotation property range", error);
    } finally {
      setIsAnnotationRangeDialogOpen(false);
      setAnnotationEditingItem(null);
    }
  };

  const handleAnnotationSuperpropertyConfirm = async (superpropertyIri: string) => {
    if (!selectedItem || !projectId) return;
    const editing = annotationEditingItem?.rel === 'subProperty' ? annotationEditingItem.iri : null;
    try {
      if (editing) {
        await ontologyMutationService.editRelation(projectId, { operation: 'edit', entityIri: selectedItem.id, relationshipType: 'subProperty', oldTargetIri: editing, targetIri: superpropertyIri, userId: user?.email || "anonymous", username: user?.username || "Anonymous" });
        const extendedItem = selectedItem as AnnotationProperty & { superProperties?: string[] };
        updateItemInState({ ...selectedItem, superProperties: (extendedItem.superProperties || []).map(p => p === editing ? superpropertyIri : p) });
      } else {
        await ontologyMutationService.addSubPropertyOf(projectId, selectedItem.id, superpropertyIri, user?.email || "anonymous", user?.username || "Anonymous");
        const extendedItem = selectedItem as AnnotationProperty & { superProperties?: string[] };
        updateItemInState({ ...selectedItem, superProperties: [...(extendedItem.superProperties || []), superpropertyIri] });
      }
      const entityIri = selectedItem.id;
      await refreshAnnotationPropertiesUntilVisible((props) =>
        props.some((p) => p.id === entityIri && (p as any).superProperties?.includes(superpropertyIri)),
      );
      if (!editing) {
        setExpandedNodes((prev) => (prev.includes(superpropertyIri) ? prev : [...prev, superpropertyIri]));
      }
    } catch (error) {
      console.error("Failed to add/replace annotation property superproperty", error);
    } finally {
      setIsAnnotationSuperpropertyDialogOpen(false);
      setAnnotationEditingItem(null);
    }
  };


  const apiBaseUrl = getBaseUrl();

  const ALL_MAIN_TABS: Record<string, { label: string; icon: React.ElementType }> = {
    ActiveOntology: { label: "Active ontology", icon: FileText },
    Entities: { label: "Entities", icon: List },
    Graph: { label: "Graph", icon: Share2 },
    IndividualsByClass: { label: "Individuals by class", icon: Eye },
    DLQuery: { label: "DL Query", icon: Code },
    CodeView: { label: "Code View", icon: Code },
    SPARQL: { label: "SPARQL Query", icon: DatabaseZap },
    SWRL: { label: "SWRL Rules", icon: Code },
    Fuzzy: { label: "Fuzzy Ontology", icon: Sparkles },
    Changes: { label: "Change Assistant", icon: GitBranch },
    Reasoner: { label: "Reasoner", icon: Zap },
    SpreadsheetImport: { label: "Spreadsheet Import", icon: FileSpreadsheet },
  };


  return (
    <>
      <LoadingDialog
        isOpen={isInitialLoading || showLoadingChoice || isExpectingFileReady || !!loadFailure}
        projectName={loadingProjectName || undefined}
        loadingStatusMessage={loadingStatusMessage || undefined}
        progress={backgroundImportProgress}
        queuePosition={queuePosition}
        totalInQueue={totalInQueue}
        estimatedWaitTimeMs={estimatedWaitTimeMs}
        inImportQueue={inImportQueue}
        readyToBrowse={importReadyToBrowse}
        failed={!!loadFailure}
        failureMessage={loadFailure?.message}
        onRetry={handleLoadRetry}
        onOpenAnotherFile={handleLoadOpenAnother}
        onBrowseNow={() => {
          setImportReadyToBrowse(false);
          setLoadFailure(null);
          setIsInitialLoading(false);
          setShowLoadingChoice(false);
          setIsExpectingFileReady(false);
          setBackgroundImportActive(false);
          setShowProjectSelector(false);
          if (projectId) {
            void fetchData(projectId);
          }
        }}
      />
      <CreateIndividualModal
        isOpen={isCreateIndividualModalOpen}
        onClose={() => setCreateIndividualModalOpen(false)}
        onCreate={handleAddIndividual}
        ontologyIri={effectiveOntologyIri}
        iriPreferences={preferences}
        existingIris={individualExistingIris}
      />
      <CreateIndividualModal
        isOpen={isCreateIndividualForClassOpen}
        onClose={() => setCreateIndividualForClassOpen(false)}
        onCreate={async (name: string, computedIri: string) => {
          if (!projectId || !selectedClassForIndividuals) return;
          try {
            await ontologyMutationService.createIndividual(projectId, computedIri, name, selectedClassForIndividuals.id);
            await loadClassInstances();
            setCreateIndividualForClassOpen(false);
          } catch (error) {
            console.error("[Dashboard] Failed to create individual:", error);
            notificationService.error("Create Failed", "Could not create individual.");
          }
        }}
        ontologyIri={effectiveOntologyIri}
        iriPreferences={preferences}
        existingIris={individualExistingIris}
      />
      <AddClassDialog
        isOpen={isAddClassDialogOpen}
        onClose={() => setAddClassDialogOpen(false)}
        onCreate={handleCreateClass}
        type={addClassType}
        parentLabel={classParentLabel}
        syncMode={syncMode}
        ontologyIri={effectiveOntologyIri}
        iriPreferences={preferences}
        existingIris={classExistingIris}
      />
      <AddObjectPropertyDialog
        isOpen={isAddPropertyDialogOpen}
        onClose={() => setAddPropertyDialogOpen(false)}
        onCreate={
          entitiesTab === "ObjectProperties"
            ? handleCreateObjectProperty
            : entitiesTab === "DataProperties"
              ? handleCreateDataProperty
              : handleCreateAnnotationProperty
        }
        type={addPropertyType}
        parentLabel={propertyParentLabel}
        propertyType={
          entitiesTab === "ObjectProperties" ? "object" : entitiesTab === "DataProperties" ? "data" : "annotation"
        }
        ontologyIri={effectiveOntologyIri}
        iriPreferences={preferences}
        existingIris={
          entitiesTab === "ObjectProperties"
            ? objectPropertyExistingIris
            : entitiesTab === "DataProperties"
              ? dataPropertyExistingIris
              : annotationPropertyExistingIris
        }
      />
      <AddDatatypeDialog
        isOpen={isAddDatatypeDialogOpen}
        onClose={() => setAddDatatypeDialogOpen(false)}
        onCreate={handleCreateDatatype}
        ontologyIri={effectiveOntologyIri}
        iriPreferences={preferences}
        existingIris={datatypeExistingIris}
      />
      <AddAnnotationDialog
        isOpen={isAddAnnotationDialogOpen}
        onClose={() => setAddAnnotationDialogOpen(false)}
        onAdd={handleAnnotationDialogAdd}
        availableProperties={annotationProperties}
        entities={{
          classes: classHierarchy,
          objectProperties: objectProperties,
          dataProperties: dataProperties,
          individuals: individuals,
        }}
        onCreateProperty={handleDialogCreateAnnotationProperty}
        onRefreshProperties={handleRefreshAnnotationProperties}
        ontologyNamespace={effectiveOntologyIri ? `${effectiveOntologyIri}#` : undefined}
      />
      <AddAnnotationDialog
        isOpen={isEditAnnotationDialogOpen}
        onClose={() => {
          setEditAnnotationDialogOpen(false);
          setEditAnnotationData(null);
        }}
        onAdd={(propertyIri, newValue, datatype, lang) => {
          if (editAnnotationData) {
            handleAnnotationDialogEdit(
              propertyIri,
              editAnnotationData.currentValue,
              newValue,
              datatype,
              lang,
              editAnnotationData.originalPropertyIri || editAnnotationData.propertyIri,
              editAnnotationData.language,
              editAnnotationData.datatype,
            );
          }
          setEditAnnotationDialogOpen(false);
          setEditAnnotationData(null);
        }}
        availableProperties={annotationProperties}
        entities={{
          classes: classHierarchy,
          objectProperties: objectProperties,
          dataProperties: dataProperties,
          individuals: individuals,
        }}
        editMode={true}
        initialProperty={editAnnotationData?.propertyIri || ""}
        initialValue={editAnnotationData?.currentValue || ""}
        initialLang={editAnnotationData?.language || ""}
        initialDatatype={editAnnotationData?.datatype ? shortenDatatype(editAnnotationData.datatype) : ""}
        onCreateProperty={handleDialogCreateAnnotationProperty}
        onRefreshProperties={handleRefreshAnnotationProperties}
        ontologyNamespace={effectiveOntologyIri ? `${effectiveOntologyIri}#` : undefined}
      />
      <AddImportDialog
        isOpen={showImportDialog}
        onClose={() => setShowImportDialog(false)}
        onAdd={async (importIri) => {
          if (!projectId) return;
          await apiClient.post(withDraftScope(`/api/ontology/metadata/${projectId}/imports`), { importIri, ...draftBodyFields() });
          const importsRes = await apiClient.get<any>(withDraftScope(`/api/ontology/metadata/${projectId}/imports`));
          const importsPayload = importsRes?.data?.data ?? importsRes?.data ?? importsRes;
          const importsData = Array.isArray(importsPayload) ? importsPayload : [];
          setOntologyImports(importsData);
          showNotification("Import added successfully", "info");
        }}
      />
      <GCIEditorDialog
        isOpen={isGCIEditorDialogOpen}
        onClose={() => {
          setGCIEditorDialogOpen(false);
          setEditGCIData(null);
        }}
        onSave={handleSaveGCI}
        initialSubClass={editGCIData?.subClass}
        initialSuperClass={editGCIData?.superClass}
        editMode={!!editGCIData}
        availableClasses={(() => {
          const extractClasses = (nodes: TreeNode[]): Array<{ id: string; label: string }> => {
            const classes: Array<{ id: string; label: string }> = [];
            const traverse = (node: TreeNode) => {
              classes.push({ id: node.id, label: node.label });
              if (node.children) {
                node.children.forEach(traverse);
              }
            };
            nodes.forEach(traverse);
            return classes;
          };
          return extractClasses(classHierarchy);
        })()}
        projectId={projectId}
      />
      <EditOntologyIRIDialog
        isOpen={isEditOntologyIRIDialogOpen}
        onClose={() => setEditOntologyIRIDialogOpen(false)}
        onSave={handleSaveOntologyIRIs}
        initialOntologyIri={(metadata as any)?.ontologyIRI || ""}
        initialVersionIri={(metadata as any)?.versionIRI || ""}
      />
      <EditEntityIRIDialog
        isOpen={isEditEntityIRIDialogOpen}
        onClose={() => {
          setIsEditEntityIRIDialogOpen(false);
          setEditEntityIRITarget(null);
        }}
        onSave={handleSaveEntityIri}
        currentIri={editEntityIRITarget?.id || ""}
        entityLabel={editEntityIRITarget?.label}
      />
      <GCIEditorDialog
        isOpen={axiomDialogOpen}
        onClose={() => {
          setAxiomDialogOpen(false);
          setEditingAxiomIndex(null);
          setAxiomDraft({ definition: "", superClassIri: "" });
        }}
        onSave={async (subClass, superClass) => {
          if (editingAxiomIndex !== null) {
            await handleUpdateAxiom(subClass, superClass);
          } else {
            await handleAddAxiom(subClass, superClass);
          }
        }}
        initialSubClass={axiomDraft.definition}
        initialSuperClass={axiomDraft.superClassIri}
        editMode={editingAxiomIndex !== null}
        availableClasses={(() => {
          const extractClasses = (nodes: TreeNode[]): Array<{ id: string; label: string }> => {
            const classes: Array<{ id: string; label: string }> = [];
            const traverse = (node: TreeNode) => {
              classes.push({ id: node.id, label: node.label });
              if (node.children) {
                node.children.forEach(traverse);
              }
            };
            nodes.forEach(traverse);
            return classes;
          };
          return extractClasses(classHierarchy);
        })()}
        projectId={projectId}
      />
      <AddAnnotationDialog
        isOpen={isOntologyAnnotationDialogOpen}
        onClose={() => {
          setIsOntologyAnnotationDialogOpen(false);
          setOntologyAnnotationEditTarget(null);
        }}
        onAdd={(propertyIri, value, datatype, lang) => {
          if (ontologyAnnotationEditTarget) {
            handleUpdateOntologyAnnotation(
              propertyIri,
              ontologyAnnotationEditTarget.value,
              value,
              ontologyAnnotationEditTarget.datatype,
              datatype,
              lang,
            );
          } else {
            handleAddOntologyAnnotation(propertyIri, value, datatype, lang);
          }
          setIsOntologyAnnotationDialogOpen(false);
          setOntologyAnnotationEditTarget(null);
        }}
        availableProperties={annotationProperties}
        editMode={!!ontologyAnnotationEditTarget}
        initialProperty={ontologyAnnotationEditTarget?.propertyIri || ""}
        initialValue={ontologyAnnotationEditTarget?.value || ""}
        initialDatatype={shortenDatatype(ontologyAnnotationEditTarget?.datatype)}
        onCreateProperty={handleDialogCreateAnnotationProperty}
        onRefreshProperties={handleRefreshAnnotationProperties}
        ontologyNamespace={effectiveOntologyIri ? `${effectiveOntologyIri}#` : undefined}
      />
      <DeprecateEntityDialog
        item={deprecateItem}
        onClose={() => setDeprecateItem(null)}
        projectId={projectId}
        searchType={SEARCH_TYPE_BY_TAB[deprecateTab]}
        axiomKind={deprecateKind === "annotationProperty" || deprecateKind === "individual" ? undefined : deprecateKind}
        draft={isDraftScopeActive()}
        userId={resolveMutationActor(user?.userId || user?.email, user?.username).userId}
        initialNote={deprecationNote(metadata?.versionIRI)}
        replacedByProperty={deprecateReplacedBy}
        onConfirm={async (choices) => {
          if (!projectId || !deprecateItem) return;
          const target = deprecateItem;
          const deprecatedIri = "http://www.w3.org/2002/07/owl#deprecated";
          let replacedByIri = DEFAULT_REPLACED_BY;
          if (choices.replacedById) {
            if (!deprecateReplacedBy) {
              notificationService.error("Deprecate failed", "Could not read the project's \"replaced by\" setting.");
              return;
            }
            replacedByIri = deprecateReplacedBy;
          }
          const editorNoteIri = "http://purl.obolibrary.org/obo/IAO_0000116";
          const removeAxioms = choices.removeLinks
            && (deprecateTab === "Classes" || deprecateTab === "ObjectProperties" || deprecateTab === "DataProperties");
          const knownProperties = await handleRefreshAnnotationProperties();
          const knownIds = new Set(knownProperties.map((p) => p.id));
          const declareOps = knownProperties.length === 0
            ? []
            : [...(choices.replacedById ? [replacedByIri] : []), editorNoteIri]
              .filter((iri) => !knownIds.has(iri))
              .map((iri) => ({ type: "createAnnotationProperty", iri }));
          const ops = [
            ...declareOps,
            {
              type: "addAnnotation",
              iri: target.id,
              property: deprecatedIri,
              label: target.label,
              value: "true",
              datatype: "http://www.w3.org/2001/XMLSchema#boolean",
            },
            ...(choices.replacedById
              ? [{ type: "addAnnotation", iri: target.id, property: replacedByIri, value: "", target: choices.replacedById, label: target.label }]
              : []),
            { type: "addAnnotation", iri: target.id, property: editorNoteIri, value: choices.note, label: target.label },
            ...(removeAxioms ? [{ type: "removeLogicalAxioms", iri: target.id, label: target.label }] : []),
          ];
          try {
            await ontologyMutationService.applyMutations(
              projectId,
              ops,
              undefined,
              user?.email || "anonymous",
              user?.username || "Anonymous",
            );
            const annotations = (target as any).annotations || {};
            if (deprecateTab === entitiesTab) {
              updateItemInState({
                ...target,
                annotations: {
                  ...annotations,
                  [deprecatedIri]: "true",
                  ...(choices.replacedById ? { [replacedByIri]: choices.replacedById } : {}),
                  [editorNoteIri]: choices.note,
                },
              } as SelectableItem);
            }
            setDeprecateItem(null);
            markAsUnsaved();
            if (declareOps.length > 0) void handleRefreshAnnotationProperties();
            if (removeAxioms) {
              void (deprecateTab === "Classes" ? refreshClassHierarchy() : refreshProperties());
              if (selectedItem?.id === target.id) void refreshSelectedEntity();
            }
            setDeprecateResult({ id: target.id, label: target.label || target.id, kind: deprecateKind });
          } catch (error: any) {
            if (error?.reason === "draftRequired" || error?.reason === "viewOnly") {
              setDeprecateItem(null);
              return;
            }
            notificationService.error("Deprecate failed", error?.message || "Could not deprecate the term.");
          }
        }}
      />
      <DeprecateResultDialog
        result={deprecateResult}
        projectId={projectId}
        onClose={() => setDeprecateResult(null)}
      />
      <AddAnnotationDialog
        isOpen={isQuickNoteDialogOpen}
        onClose={() => {
          setQuickNoteDialogOpen(false);
          setQuickEditNoteItem(null);
        }}
        onAdd={async (propertyIri, value) => {
          if (!projectId || !quickEditNoteItem) return;
          try {
            const annotations = (quickEditNoteItem as any).annotations || {};
            const existingValue = annotations[propertyIri];
            if (existingValue) {
              await ontologyMutationService.updateAnnotation(
                projectId,
                quickEditNoteItem.id,
                propertyIri,
                value,
                user?.email || "anonymous",
                user?.username || "Anonymous",
                String(existingValue),
              );
            } else {
              await ontologyMutationService.addAnnotation(
                projectId,
                quickEditNoteItem.id,
                propertyIri,
                value,
                user?.email || "anonymous",
                user?.username || "Anonymous",
              );
            }
            updateItemInState({
              ...quickEditNoteItem,
              annotations: { ...annotations, [propertyIri]: value },
            } as SelectableItem);
          } catch (error) {
            console.error("[Dashboard] Failed to save quick note:", error);
            notificationService.error("Quick Note Failed", "Could not save note.");
          } finally {
            setQuickNoteDialogOpen(false);
            setQuickEditNoteItem(null);
          }
        }}
        availableProperties={annotationProperties}
        editMode={true}
        initialProperty={"http://www.w3.org/2000/01/rdf-schema#comment"}
        initialValue={
          quickEditNoteItem && (quickEditNoteItem as any).annotations
            ? String((quickEditNoteItem as any).annotations["http://www.w3.org/2000/01/rdf-schema#comment"] || "")
            : ""
        }
      />
      <AddAnnotationDialog
        isOpen={isClassIndividualAnnotationDialogOpen}
        onClose={() => setClassIndividualAnnotationDialogOpen(false)}
        onAdd={async (propertyIri, value) => {
          if (!projectId || !selectedClassIndividualDetails) return;
          try {
            await ontologyMutationService.addAnnotation(
              projectId,
              selectedClassIndividualDetails.id,
              propertyIri,
              value,
            );
            markAsUnsaved();
            await refreshSelectedClassIndividualDetails(true);
          } catch (error) {
            console.error("[Dashboard] Failed to add annotation:", error);
            notificationService.error("Annotation Failed", "Could not add annotation.");
          }
        }}
        availableProperties={annotationProperties}
      />
      <ClassSelectorDialog
        isOpen={isClassIndividualTypeDialogOpen}
        onClose={() => setClassIndividualTypeDialogOpen(false)}
        onSelect={async (node) => {
          if (!projectId || !selectedClassIndividualDetails) return;
          try {
            await ontologyMutationService.addClassAssertion(projectId, selectedClassIndividualDetails.id, node.id);
            markAsUnsaved();
            if (selectedClassForIndividuals?.id === node.id) {
              await loadClassInstances();
            }
            await refreshSelectedClassIndividualDetails(true);
          } catch (error) {
            console.error("[Dashboard] Failed to add type assertion:", error);
            notificationService.error("Type Failed", "Could not add type assertion.");
          } finally {
            setClassIndividualTypeDialogOpen(false);
          }
        }}
        classHierarchy={classHierarchy}
        projectId={projectId || undefined}
        onToggleNode={toggleNode}
        externalExpandedNodes={expandedNodes}
        title="Add type"
        onAddClass={handleAddClassInline}
        onDeleteClass={() => showNotification("To delete a class, select it in the main class tree first.", "info")}
        metadata={metadata}
      />
      {classIndividualSameDiffDialog && (
        <IndividualSelectorDialog
          isOpen={true}
          onClose={() => setClassIndividualSameDiffDialog(null)}
          title={
            classIndividualSameDiffDialog.mode === "same"
              ? `Same Individual As: ${selectedClassIndividualDetails?.label || ""}`
              : `Different Individuals: ${selectedClassIndividualDetails?.label || ""}`
          }
          individuals={classIndividualCandidateIndividuals}
          projectId={projectId || undefined}
          excludeIndividualIds={[
            selectedClassIndividualDetails?.id || "",
            ...(classIndividualSameDiffDialog.mode === "same"
              ? selectedClassIndividualDetails?.sameIndividualAs || []
              : selectedClassIndividualDetails?.differentIndividualFrom || []),
          ].filter(Boolean)}
          minSelection={1}
          onConfirm={async (selectedIndividuals) => {
            if (!projectId || !selectedClassIndividualDetails) return;
            try {
              for (const individual of selectedIndividuals) {
                if (classIndividualSameDiffDialog.mode === "same") {
                  await ontologyMutationService.addSameIndividual(
                    projectId,
                    selectedClassIndividualDetails.id,
                    individual.id,
                  );
                } else {
                  await ontologyMutationService.addDifferentIndividual(
                    projectId,
                    selectedClassIndividualDetails.id,
                    individual.id,
                  );
                }
              }
              await refreshSelectedClassIndividualDetails(true);
            } catch (error) {
              console.error("[Dashboard] Failed to add same/different individual assertion:", error);
              notificationService.error("Add Failed", "Could not add same/different individual assertion.");
            } finally {
              setClassIndividualSameDiffDialog(null);
            }
          }}
        />
      )}
      <PropertyAssertionDialog
        isOpen={isClassIndividualPropertyDialogOpen}
        title={classIndividualPropertyIsObject ? "Add object property assertion" : "Add data property assertion"}
        isObjectProperty={classIndividualPropertyIsObject}
        objectPropertiesTree={objectPropertyHierarchy}
        dataPropertiesTree={dataPropertyHierarchy}
        onConfirm={async (data) => {
          if (!projectId || !selectedClassIndividualDetails) return;
          try {
            if (data.isObjectProperty) {
              const propertyIri = resolvePropertyIriByLabel(data.propertyLabel, objectProperties);
              const targetIri = resolveIndividualIriByLabel(data.targetLabel);
              if (!propertyIri || !targetIri) {
                notificationService.error("Add Failed", "Property or target individual not found.");
                return;
              }
              await ontologyMutationService.addObjectPropertyAssertion(
                projectId,
                selectedClassIndividualDetails.id,
                propertyIri,
                targetIri,
              );
            } else {
              const propertyIri = resolvePropertyIriByLabel(data.propertyLabel, dataProperties);
              if (!propertyIri) {
                notificationService.error("Add Failed", "Data property not found.");
                return;
              }
              await ontologyMutationService.addDataPropertyAssertion(
                projectId,
                selectedClassIndividualDetails.id,
                propertyIri,
                data.targetLabel,
              );
            }
            await refreshSelectedClassIndividualDetails(true);
          } catch (error) {
            console.error("[Dashboard] Failed to add property assertion:", error);
            notificationService.error("Add Failed", "Could not add property assertion.");
          } finally {
            setClassIndividualPropertyDialogOpen(false);
          }
        }}
        onCancel={() => setClassIndividualPropertyDialogOpen(false)}
      />
      <OpenFileDialog
        isOpen={showOpenDialog}
        onClose={() => {
          console.log(
            "[Dashboard] Closing OpenFileDialog. myFiles:",
            myFiles.length,
            "sharedFiles:",
            sharedFiles.length,
            "projectFiles:",
            projectFiles.length,
          );
          setShowOpenDialog(false);
        }}
        myFiles={myFiles}
        sharedFiles={sharedFiles}
        currentProjectId={projectId}
        currentFileId={activeFileId}
        currentFileName={activeFileName}
        onDeleteFile={user?.workspaceId ? undefined : handleDeleteFile}
        onSwitchFile={handleSwitchFile}
        parentProjectId={initialProjectId}
        onLoadProjectFile={handleLoadProjectFile}
        projectFiles={projectFiles}
        importMode={importMode}
        partitionStrategy={partitionStrategy}
        onImportModeChange={setImportMode}
        onPartitionStrategyChange={setPartitionStrategy}
        isWorkspaceMode={!!user?.workspaceId}
        onRefresh={
          initialProjectId
            ? () => {
              console.log("[Dashboard] 🔄 Refresh triggered from OpenFileDialog");
              fetchProjectFiles(initialProjectId);
            }
            : undefined
        }
        onCreateNewFile={() => { autoLoadNewFileRef.current = true; }}
        isPlanExpired={openFileIsPlanExpired}
      />
      <DuplicateFileDialog
        isOpen={duplicatePrompt.isOpen}
        fileName={duplicatePrompt.fileName}
        detail={duplicatePrompt.detail}
        copyName={duplicateCopyName}
        onCopyNameChange={setDuplicateCopyName}
        onOpenExisting={() => sendDuplicatePromptResponse("open_existing")}
        onReplace={() => sendDuplicatePromptResponse("replace")}
        onCreateCopy={handleDuplicateCreateCopy}
        onCancel={handleDuplicatePromptCancel}
        allowOpenExisting={duplicatePrompt.allowOpenExisting}
        error={duplicateCopyError}
        isSubmitting={duplicateCopySubmitting}
      />
      <GlobalSearchDialog
        open={globalSearchOpen && mainTab === "Entities"}
        seedQuery={globalSearchSeed}
        projectId={projectId}
        userId={resolveMutationActor(user?.userId || user?.email, user?.username).userId}
        draft={isDraftScopeActive()}
        onClose={() => setGlobalSearchOpen(false)}
        onNavigate={navigateToSearchHit}
      />
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialog.onConfirm}
        onCancel={confirmDialog.onCancel}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmLabel={confirmDialog.confirmLabel}
        cancelLabel={confirmDialog.cancelLabel}
      />
      <DeleteClassDialog
        isOpen={deleteClassDialog.isOpen}
        onClose={() => setDeleteClassDialog((prev) => ({ ...prev, isOpen: false }))}
        label={deleteClassDialog.label}
        fetchDescendants={() =>
          projectId
            ? ontologyMutationService.getDescendants(projectId, deleteClassDialog.iri)
            : Promise.resolve({ iris: [], truncated: false })
        }
        onConfirm={(withDescendants, descendantIris) => {
          void performDeleteClasses(withDescendants ? [deleteClassDialog.iri, ...descendantIris] : [deleteClassDialog.iri]);
        }}
      />
      <SaveErrorDialog
        isOpen={!!codeViewSaveError}
        error={codeViewSaveError || ""}
        isConflict={codeViewSaveConflict}
        onClose={() => {
          setCodeViewSaveError(null);
          setCodeViewSaveConflict(false);
        }}
        onRetry={() => {
          setCodeViewSaveError(null);
          void handleSaveCodeContent(lastCodeViewSaveContentRef.current);
        }}
        onReload={() => {
          setCodeViewSaveError(null);
          setCodeViewSaveConflict(false);
          setHasLocalCodeViewChanges(false);
          void fetchCodeViewContent(codeViewFormat, false, true);
        }}
      />
      <ConfirmDialog
        isOpen={!!codeViewLargeReduction}
        onClose={() => setCodeViewLargeReduction(null)}
        onConfirm={() => {
          void handleSaveCodeContent(lastCodeViewSaveContentRef.current, true, true);
        }}
        title="Delete most of this ontology?"
        message={
          codeViewLargeReduction && codeViewLargeReduction.oldCount > 0
            ? `This save keeps ${codeViewLargeReduction.newCount} of ${codeViewLargeReduction.oldCount} axioms. If Code View hadn't finished loading the whole file, saving now would delete the rest. Cancel and reload Code View if you're not sure.`
            : "This save would delete most of the ontology. If Code View hadn't finished loading the whole file, saving now would delete the rest. Cancel and reload Code View if you're not sure."
        }
        confirmLabel="Save anyway"
        cancelLabel="Cancel"
      />
      {publishConflictDialog.isOpen && (() => {
        const conflicts = publishConflictDialog.conflicts;
        const resolvedCount = conflicts.filter((c) => conflictResolutions[c.entityIRI]).length;
        const allResolved = conflicts.length > 0 && resolvedCount === conflicts.length;
        return (
          <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-[9999] p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center gap-3 px-6 py-4 border-b border-gray-200">
                <div className="flex-shrink-0 w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center">
                  <svg className="w-5 h-5 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-semibold text-gray-900">{publishConflictDialog.title}</h3>
                  <p className="text-xs text-gray-500 mt-0.5">{publishConflictDialog.message}</p>
                </div>
                {conflicts.length > 0 && (
                  <span className="text-xs font-medium px-2 py-1 rounded-full bg-gray-100 text-gray-600 whitespace-nowrap">
                    {resolvedCount}/{conflicts.length} resolved
                  </span>
                )}
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                {conflicts.length === 0 ? (
                  <p className="text-sm text-gray-500 text-center py-8">No per-entity conflicts detected. You can merge or force publish.</p>
                ) : conflicts.map((c) => {
                  const label = c.entityLabel || c.entityIRI.split(/[#/]/).pop() || c.entityIRI;
                  const chosen = conflictResolutions[c.entityIRI];
                  return (
                    <div key={c.entityIRI} className={`border rounded-lg overflow-hidden transition-colors ${chosen ? "border-green-300 bg-green-50/30" : "border-gray-200"}`}>
                      <div className="flex items-center gap-2 px-4 py-2.5 bg-gray-50 border-b border-gray-200">
                        <svg className="w-4 h-4 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                        </svg>
                        <span className="text-sm font-medium text-gray-800 flex-1 truncate" title={c.entityIRI}>{label}</span>
                        {c.changedBy && <span className="text-xs text-gray-400">changed by {c.changedBy}</span>}
                        {chosen && (
                          <span className="text-xs font-medium text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
                            {chosen === "KEEP_TARGET" ? "Keeping theirs" : chosen === "KEEP_SOURCE" ? "Keeping mine" : "Keeping both"}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 divide-x divide-gray-200">
                        <div className="p-3">
                          <div className="text-xs font-semibold text-blue-700 mb-1.5 flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-blue-500 inline-block"></span>
                            Public (theirs)
                          </div>
                          <pre className="text-xs text-gray-700 whitespace-pre-wrap break-all font-mono leading-relaxed min-h-[40px]">
                            {c.mainAxioms || <span className="text-gray-400 italic">No axioms</span>}
                          </pre>
                        </div>
                        <div className="p-3">
                          <div className="text-xs font-semibold text-purple-700 mb-1.5 flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-purple-500 inline-block"></span>
                            Your draft
                          </div>
                          <pre className="text-xs text-gray-700 whitespace-pre-wrap break-all font-mono leading-relaxed min-h-[40px]">
                            {c.yourAxioms || <span className="text-gray-400 italic">No axioms</span>}
                          </pre>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 px-4 py-2.5 bg-gray-50 border-t border-gray-200">
                        <span className="text-xs text-gray-500 mr-1">Use:</span>
                        {(["KEEP_TARGET", "KEEP_SOURCE", "MERGE"] as const).map((action) => {
                          const labels: Record<string, string> = { KEEP_TARGET: "Keep Theirs", KEEP_SOURCE: "Keep Mine", MERGE: "Keep Both" };
                          const colors: Record<string, string> = {
                            KEEP_TARGET: chosen === action ? "bg-blue-600 text-white border-blue-600" : "bg-white text-blue-700 border-blue-300 hover:bg-blue-50",
                            KEEP_SOURCE: chosen === action ? "bg-purple-600 text-white border-purple-600" : "bg-white text-purple-700 border-purple-300 hover:bg-purple-50",
                            MERGE: chosen === action ? "bg-green-600 text-white border-green-600" : "bg-white text-green-700 border-green-300 hover:bg-green-50",
                          };
                          return (
                            <button
                              key={action}
                              onClick={() => setConflictResolutions((prev) => ({ ...prev, [c.entityIRI]: action }))}
                              className={`px-3 py-1 text-xs font-medium rounded border transition-colors ${colors[action]}`}
                            >
                              {labels[action]}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-gray-200 bg-gray-50 rounded-b-xl">
                <button
                  onClick={publishConflictDialog.onForce}
                  className="px-3 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100"
                >
                  Overwrite (force publish)
                </button>
                <div className="flex gap-3">
                  <button
                    onClick={() => setPublishConflictDialog((prev) => ({ ...prev, isOpen: false }))}
                    className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={conflicts.length > 0 && !allResolved}
                    onClick={() => {
                      setPublishConflictDialog((prev) => ({ ...prev, isOpen: false }));
                      const resolutions: Record<string, { action: string }> = {};
                      Object.entries(conflictResolutions).forEach(([iri, action]) => { resolutions[iri] = { action }; });
                      void handleSave({ merge: true, resolutions: Object.keys(resolutions).length > 0 ? resolutions : undefined });
                    }}
                    className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${conflicts.length > 0 && !allResolved
                        ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                        : "bg-purple-600 text-white hover:bg-purple-700"
                      }`}
                  >
                    {allResolved || conflicts.length === 0 ? "Apply & Publish" : `Resolve ${conflicts.length - resolvedCount} more…`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {unsavedChangesDialog.isOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[9999]">
          <div className="bg-white rounded-lg shadow-xl p-6 max-w-md w-full mx-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="flex-shrink-0 w-10 h-10 rounded-full bg-yellow-100 flex items-center justify-center">
                <svg className="w-5 h-5 text-yellow-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-gray-900">Unsaved Changes</h3>
            </div>
            <p className="text-sm text-gray-600 mb-6">
              You have unsaved changes. Are you sure you want to leave? Your changes will be lost.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setUnsavedChangesDialog((prev) => ({ ...prev, isOpen: false }))}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
              >
                Stay
              </button>
              <button
                onClick={unsavedChangesDialog.onLeave}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-md hover:bg-red-700"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        isOpen={deleteFileDialog.isOpen}
        onClose={() => setDeleteFileDialog({ isOpen: false, projectId: "", fileName: "" })}
        onConfirm={confirmDeleteFile}
        onCancel={() => setDeleteFileDialog({ isOpen: false, projectId: "", fileName: "" })}
        title="Delete File"
        message={`Are you sure you want to delete "${deleteFileDialog.fileName}"? This action cannot be undone.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
      />
      <KeyboardShortcutsDialog
        isOpen={isKeyboardShortcutsDialogOpen}
        onClose={() => setKeyboardShortcutsDialogOpen(false)}
      />
      <EntityPreferencesDialog
        isOpen={isEntityPreferencesDialogOpen}
        onClose={() => setEntityPreferencesDialogOpen(false)}
        preferences={preferences}
        onSave={updatePreferences}
      />
      <ReasonerExplanationModal
        isOpen={explanationState.open}
        onClose={() => {
          explanationDismissedRef.current = true;
          setExplanationState((prev) => ({ ...prev, open: false }));
        }}
        data={explanationState.data}
        loading={explanationState.loading}
        error={explanationState.error}
      />
      <ReasonerSettingsDialog
        isOpen={isReasonerSettingsOpen}
        selectedReasoner={selectedReasoner}
        isSynced={isReasonerSynced}
        onSelectReasoner={handleSelectReasoner}
        onToggleSync={toggleReasonerSync}
        onClose={() => setIsReasonerSettingsOpen(false)}
      />

      <div className="h-full bg-gray-50 flex flex-col text-sm overflow-y-auto min-h-0">
        {backgroundImportActive && (
          <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-1.5 bg-blue-50 border-b border-blue-200 text-blue-800 text-xs z-40 shrink-0 min-w-0">
            <Loader2 size={14} className="animate-spin text-blue-600 flex-shrink-0" />
            <span className="font-medium min-w-0 flex-1 truncate sm:whitespace-normal sm:overflow-visible">
              Loading "{loadingProjectName}" in the background
              {loadingStatusMessage ? ` — ${loadingStatusMessage}` : "..."}
              {inImportQueue && queuePosition !== undefined && queuePosition > 0
                ? ` (queue #${queuePosition}${totalInQueue ? `, ${totalInQueue} waiting` : ""}${estimatedWaitTimeMs ? `, est. ${formatQueueWait(estimatedWaitTimeMs)}` : ""})`
                : ""}
            </span>
            {backgroundImportProgress !== undefined && backgroundImportProgress > 0 && (
              <>
                <div className="w-32 h-1.5 bg-blue-200 rounded-full overflow-hidden ml-2">
                  <div
                    className="h-full bg-blue-600 transition-all duration-300 rounded-full"
                    style={{ width: `${backgroundImportProgress}%` }}
                  />
                </div>
                <span className="text-blue-600 font-semibold">{Math.round(backgroundImportProgress)}%</span>
              </>
            )}
          </div>
        )}
        <TopMenuBar
          fileList={listOfFiles}
          myFiles={myFiles}
          sharedFiles={sharedFiles}
            activeFileName={activeFileName} 
          currentProjectId={projectId}
          onShareFile={(fileId) => {
            setShareFileId(fileId);
            setIsShareDialogOpen(true);
          }}
          onSave={handleSave}
          onSwitchFile={handleSwitchFile}
          hasUnsavedChanges={hasUnsavedChanges}
          isSaving={isSaving}
          draftCount={draftCount}
          saveDisabledInDraft={isSaveDisabledInDraft(syncMode, isDesktop())}
          conflictStatus={publishConflictStatus}
          onOpenDialog={() => setShowOpenDialog(true)}
          onOpenPluginMarketplace={() => setShowPluginMarketplace(true)}
          hasPluginUpdates={hasPluginUpdates}
          onOpenHistory={() => setIsHistoryPanelOpen(true)}
           onReportBug={() => openFeedbackPage("bug", { projectName: projectId || undefined, projectId: projectId || undefined, ontologyFilePath: activeFileName || undefined })}
          onRequestFeature={() => openFeedbackPage("feature", { projectName: projectId || undefined, projectId: projectId || undefined, ontologyFilePath: activeFileName || undefined })}
          onOpenUserGuide={() => setIsUserGuideOpen(true)}
          onOpenReleaseNotes={() => setIsReleaseNotesOpen(true)}
          onOpenLicenses={() => setIsLicensesOpen(true)}
          hierarchyDisplayMode={hierarchyDisplayMode}
          onHierarchyDisplayModeChange={setHierarchyDisplayMode}
          hierarchyImportsScope={hierarchyImportsScope}
          onHierarchyImportsScopeChange={setHierarchyImportsScope}
          hierarchyAnnotationProperties={hierarchyAnnotationProperties}
          hierarchyAnnotationPropIri={hierarchyAnnotationPropIri}
          onHierarchyAnnotationPropChange={setHierarchyAnnotationPropIri}
          hierarchyCustomTemplate={hierarchyCustomTemplate}
          onHierarchyCustomTemplateChange={setHierarchyCustomTemplate}
          undoMenu={ontologyUndoRedo.menu}
          onOpenSearch={mainTab === "Entities" ? openGlobalSearch : undefined}
          onOpenMergeWizard={async () => {
            setMergeWizardOpen(true);
            if (projectId && !initialProjectId) {
              try {
                console.log("[Dashboard] 📂 Fetching project files for merge wizard:", projectId);
                await fetchProjectFiles(projectId);
              } catch (error) {
                console.warn("[Dashboard] ⚠️ Could not fetch project files:", error);
              }
            }
          }}
          syncMode={syncMode}
          requireDraftForMembers={requireDraftForMembers}
          isProjectOwner={isProjectOwner}
          isProjectShared={isCurrentFileShared || isProjectSharedBySettings}
          isDraftEditorRole={isProjectDraftEditorRole}
          isViewerRole={isProjectViewerRole}
          autoDraftStatus={autoDraftStatus}
          onSwitchToDraftMode={handleSwitchToDraftMode}
          onToggleRequireDraftForMembers={() => {
            if (!projectId || !isProjectOwner) return;
            const effectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;
            const newValue = !requireDraftForMembers;
            draftTrackingService.setRequireDraftForMembers(projectId, effectiveUserId, newValue)
              .then(() => {
                setRequireDraftForMembers(newValue);
                notificationService.success(
                  newValue ? "Draft Mode Required" : "Public Editing Allowed",
                  newValue
                    ? "Members must now use Draft Mode before editing."
                    : "Members can now edit in Public (Live) mode."
                );
              })
              .catch(() => {
                notificationService.error("Settings Error", "Could not update draft settings.");
              });
          }}
          onToggleSyncMode={() => {
            const effectiveUserId = resolveMutationActor(user?.userId, user?.username).userId;

            if (syncMode === "public") {
              if (!projectId) return;
              ontologyMutationService.setDraftRequired(false);
              startDraftCopySession(projectId, effectiveUserId, {
                showModal: true,
                onReady: () => {
                  setSyncMode('private');
                  ontologyMutationService.setRealTimeSync(false);
                  localStorage.setItem(userScopedKey(`ontocode_sync_mode_${projectId}`), 'private');
                  userPreferencesService.saveSyncMode(projectId, 'private');
                  notificationService.info("Draft Mode Active", "Editing your private draft — changes won't affect others until you publish.");
                  fetchData(projectId, false);
                },
              });
            } else {
              setSyncMode('public');
              ontologyMutationService.setRealTimeSync(true);
              if (projectId) {
                localStorage.setItem(userScopedKey(`ontocode_sync_mode_${projectId}`), 'public');
                userPreferencesService.saveSyncMode(projectId, 'public');
                fetchData(projectId, false);
              }
              notificationService.info("Public View", "Your draft is preserved — toggle back to Draft Mode to resume editing.");
              if (requireDraftForMembers && !isProjectOwner) {
                ontologyMutationService.setDraftRequired(true, () => setShowProPromptType('draftRequired'));
              }
            }
          }}
          isReasonerRunning={isReasonerRunning}
          isReasonerLoading={isReasonerLoading}
          isReasonerSynced={isReasonerSynced}
          selectedReasoner={selectedReasoner}
          onStartReasoner={startReasoner}
          onStopReasoner={stopReasoner}
          onToggleReasonerSync={toggleReasonerSync}
          onSelectReasoner={handleSelectReasoner}
          onCheckConsistency={checkConsistency}
          onExplainInconsistency={explainInconsistency}
          onOpenReasonerSettings={() => setIsReasonerSettingsOpen(true)}
          onClearReasonerCache={clearReasonerCache}
          isConsistencyLoading={isConsistencyLoading}
          onGoToProjectDashboard={onGoToProjectDashboard}
          onGoToWorkspace={onGoToWorkspace}
          onOpenThemeSettings={() => setShowThemeSettings(true)}
          subscription={subscription}
          onExportProAction={handleExportProAction}
          isViewOnly={isViewOnlyMember}
        />

        <div className="bg-white border-b border-gray-200 flex-shrink-0 min-w-0 overflow-hidden">
          <div className="flex flex-col px-2 sm:px-4 py-1.5 gap-2 min-w-0">
            <div className="custom-scrollbar flex items-center flex-nowrap gap-x-1 flex-1 min-w-0 overflow-x-auto">
              {visibleMainTabs.map((tabId) => {
                const tab = ALL_MAIN_TABS[tabId];
                if (!tab) return null;
                return (
                  <button
                    key={tabId}
                    data-main-tab-active={mainTab === tabId ? "true" : undefined}
                    className={`flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 ${mainTab === tabId ? "text-purple-600 border-purple-600" : "text-gray-500 hover:text-gray-800 border-transparent"}`}
                    onClick={() => {
                      if (isDemoBuild()) sessionStorage.setItem("ontocodeDemoTab", tabId);
                      setMainTab(tabId);
                    }}
                  >
                    <tab.icon size={14} /> {tab.label}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0 flex-wrap justify-start min-w-0">
              {isCloudDeployment && projectId && (
                <button
                  onClick={() => {
                    console.log("[Dashboard] Collaboration button clicked", {
                      subscription,
                      deploymentType,
                      isCloudDeployment,
                    });

                    if (isCloudDeployment && !subscription.canAccessFeature('hasAdvancedCollaboration')) {
                      showToast(
                        "Collaboration is only available in Pro and Enterprise plans. Upgrade to enable real-time collaboration.",
                        "warning",
                      );
                      return;
                    }

                    setShowCollaborationPanel(!showCollaborationPanel);
                  }}
                  className={`flex items-center gap-1.5 px-2 py-1 text-xs rounded transition-colors ${isCloudDeployment && !subscription.canAccessFeature('hasAdvancedCollaboration')
                      ? "bg-gray-100 text-gray-400 cursor-not-allowed opacity-50"
                      : showCollaborationPanel
                        ? "bg-blue-600 text-white hover:bg-blue-700"
                        : isCurrentFileShared
                          ? "bg-green-100 text-green-700 hover:bg-green-200"
                          : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                    }`}
                  title={
                    isCloudDeployment && !subscription.canAccessFeature('hasAdvancedCollaboration')
                      ? "Collaboration is only available in Pro and Enterprise plans"
                      : `Toggle Collaboration Panel${hasMultipleActiveUsers ? ` (${activeUsersInProject.length} users)` : isCurrentFileShared ? " (Shared file)" : " (Enable sharing to collaborate)"}`
                  }
                >
                  <Users size={14} />
                  <span>Collaboration</span>
                  {isCloudDeployment && !subscription.canAccessFeature('hasAdvancedCollaboration') && (
                    <span className="bg-amber-500 text-white text-[10px] px-1 rounded">PRO</span>
                  )}
                  {hasMultipleActiveUsers && (
                    <span className="bg-blue-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-semibold">
                      {activeUsersInProject.length}
                    </span>
                  )}
                  {isCurrentFileShared && !hasMultipleActiveUsers && (
                    <span className="bg-green-500 text-white text-[10px] px-1.5 py-0.5 rounded-full">✓</span>
                  )}
                </button>
              )}
              < span className="text-xs text-gray-600 hidden md:inline truncate max-w-[12rem] lg:max-w-none">
              Welcome, {(user?.username || "Guest").split("@")[0]}
              { activeFileName && (
                <span className="ml-2 px-2 py-0.5 bg-purple-100 text-purple-700 rounded text-[10px] font-medium">
                  {` ${activeFileName}`}
                </span>
              )}
              </span>
              {isProjectViewerRole && (
                <span
                  className="flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-600 border border-blue-200 rounded text-[10px] font-semibold select-none"
                  title="You are viewing the published version of this ontology. Contact the project owner for edit access."
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" />
                  </svg>
                  Public View
                </span>
              )}
              {draftControlsVisible(syncMode, isDesktop()) && projectId && (
                <button
                  onClick={() => setShowPullPreview(true)}
                  className="flex items-center gap-1 text-xs px-2 py-1 rounded border transition-colors"
                  style={{ borderColor: "var(--color-border)" }}
                  title={pullPending.pending
                    ? "Public has new changes since your draft started. Pull them into your draft."
                    : "Preview and pull latest public version into your draft"}
                >
                  <Download size={12} />
                  <span className="hidden sm:inline">Pull</span>
                  {pullPending.pending && (
                    <span
                      aria-label="Pull pending"
                      className="inline-block w-2 h-2 rounded-full bg-amber-500"
                    />
                  )}
                </button>
              )}
              {draftControlsVisible(syncMode, isDesktop()) && projectId && (
                <button
                  onClick={handleDiscardDraft}
                  className="flex items-center gap-1 text-xs px-2 py-1 rounded border transition-colors"
                  style={{ borderColor: "var(--color-border)" }}
                  title="Discard all your draft changes and start again from the current public version"
                >
                  <Trash2 size={12} />
                  <span className="hidden sm:inline">Discard</span>
                </button>
              )}
              {projectId && (
                <HealthReport
                  demoRequest={demoHealthRequest}
                  projectId={projectId}
                  ready={!isInitialLoading && !showLoadingChoice && !isExpectingFileReady}
                  draftMode={draftControlsVisible(syncMode, isDesktop())}
                  canEdit={!isViewOnlyMember}
                  userId={resolveMutationActor(user?.userId || user?.email, user?.username).userId}
                  onOpenEntity={navigateToSearchHit}
                  onOpenImports={openOntologyImports} onShapesSaved={() => void refreshOntologyAnnotations()}
                />
              )}
              {showPRButton && (
                <button
                  onClick={() => {
                    setShowDraftPRPanel(true);
                    refreshOpenPRCount();
                  }}
                  className="relative flex items-center gap-1 text-xs px-2 py-1 rounded border transition-colors"
                  style={{ borderColor: "var(--color-border)" }}
                  title={canReviewPR ? "Review pull requests from contributors" : "Raise a pull request for your draft changes"}
                >
                  <GitPullRequest size={12} />
                  <span className="hidden sm:inline">PRs</span>
                  {openPRCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex items-center justify-center w-4 h-4 text-[9px] font-bold rounded-full bg-blue-600 text-white">
                      {openPRCount > 9 ? "9+" : openPRCount}
                    </span>
                  )}
                </button>
              )}
              <ToastNotification
                showHistory
                toasts={collaboration.state.notifications.map((notification) => ({ id: notification.id, type: notification.type,
                  message: notification.message, username: notification.username, color: notification.userColor, duration: notification.durationMs }))}
                onDismiss={collaboration.removeNotification}
              />
              <button
                onClick={() => setShowThemeSettings(true)}
                className="ontocode-icon-hover-accent cursor-pointer disabled:cursor-not-allowed flex items-center gap-1.5 text-xs p-2 rounded-md"
                title="Theme Settings"
              >
                <Palette size={14} />
              </button>
             

              {onBackToProjects && (
                <button
                  onClick={handleBackToProjects}
                  className="flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-50 p-2 rounded-md cursor-pointer"
                  title="Back to Projects"
                >
                  <GitBranch size={14} />
                  {initialProjectName}
                </button>
              )}

              {!isDesktop() && (
                <a
                  href={appPath("/desktop")}
                  onClick={(e) => { e.preventDefault(); window.dispatchEvent(new CustomEvent('navigate-desktop-download')); }}
                  className="flex items-center gap-1.5 text-xs text-purple-600 hover:text-purple-700 hover:bg-purple-50 p-2 rounded-md cursor-pointer"
                  title="Download OntoCode Studio"
                >
                  <Monitor size={14} />
                  <span className="hidden sm:inline">Desktop</span>
                </a>
              )}
              {!isDesktop() && (
                <button
                  onClick={() => logout()}
                  className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-700 hover:bg-red-50 p-2 rounded-md cursor-pointer"
                >
                  <LogOut size={14} />
                  Logout
                </button>
              )}
            </div>
          </div>
        </div>

        {mainTab === "Entities" && (
          <div className="dashboard-subtabs bg-gray-100 border-b border-gray-200 px-4 flex-shrink-0">
            <div className="flex items-center flex-wrap gap-1">
              {entitiesTabs.map((tab) => (
                <button
                  key={tab.id}
                  title={tab.label}
                  className={`flex items-center gap-2 px-3 py-1 text-xs font-medium border-t-2 mt-px whitespace-nowrap flex-shrink-0 ${entitiesTab === tab.id ? "bg-white text-purple-600 border-purple-600" : "text-gray-500 hover:text-gray-800 border-transparent hover:bg-gray-200 rounded-t"}`}
                  onClick={() => {
                    setEntitiesTab(tab.id);
                    setSelectedItem(null);
                  }}
                >
                  <tab.icon size={14} />
                  <span>{tab.label}</span>
                  <TabCountBadge
                    loading={
                      (tab.id === "Classes" &&
                        (isHierarchyLoading || (isMetadataLoading && !(Number((metadata as any)?.classCount) > 0)))) ||
                      ((tab.id === "ObjectProperties" || tab.id === "DataProperties") &&
                        isPropertiesLoading) ||
                      (tab.id === "Individuals" && isIndividualsLoading) ||
                      (tab.id === "AnnotationProperties" && isAnnotationPropertiesLoading) ||
                      (tab.id === "Datatypes" && isDatatypesLoading)
                    }
                    count={tab.count || 0}
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {sectionBarMounted && sectionBarLabels.length > 0 && (
          <SectionLoadingBar
            sections={sectionBarLabels}
            open={showSectionLoadingBar && sectionBarSections.length > 0}
          />
        )}

        <main ref={dashboardMainRef} className="dashboard-main flex flex-1 flex-col overflow-y-auto md:flex-row min-h-0">
          {mainTab === "Entities" ? (
            <>
              <div className="w-full md:w-auto flex-shrink-0 flex flex-col min-h-[75dvh] max-h-[80dvh] md:min-h-[600px] md:max-h-none md:h-full overflow-hidden">
                <EntityHierarchy
                  entitiesTab={entitiesTab}
                  filteredData={filteredData}
                  deprecatedIds={deprecatedIds}
                  selectedItem={selectedItem}
                  expandedNodes={expandedNodes}
                  searchQuery={searchQuery}
                  onSearchQueryChange={setSearchQuery}
                  onSelectItem={setSelectedItem}
                  onOpenItemDetails={openEntityDetails}
                  onToggleNode={toggleNode}
                  onAddItem={handleAddItem}
                  onDeleteItem={handleDeleteItem}
                  onMakeSiblingsDisjoint={handleMakeSiblingsDisjoint}
                  onOpenPreferences={() => setEntityPreferencesDialogOpen(true)}
                  onRenameItem={handleRenameItem}
                  onChangeEntityIri={handleChangeEntityIri}
                  onMoveClass={entitiesTab === "Classes" ? handleMoveClass : undefined}
                  onQuickSetParent={(item) => {
                    setQuickEditParentItem(item);
                    if (entitiesTab === "Classes") {
                      setQuickParentDialogOpen(true);
                    } else if (entitiesTab === "ObjectProperties" || entitiesTab === "DataProperties") {
                      setQuickPropertyParentDialogOpen(true);
                    }
                  }}
                  onQuickAddNote={(item) => {
                    setQuickEditNoteItem(item);
                    setQuickNoteDialogOpen(true);
                  }}
                  onDeprecateItem={(item) => openDeprecate(item, entitiesTab)}
                  viewMode={currentHierarchyViewMode}
                  onViewModeChange={setCurrentHierarchyViewMode}
                  displayMode={hierarchyDisplayMode}
                  onDisplayModeChange={setHierarchyDisplayMode}
                  displayAnnotationPropIri={hierarchyAnnotationPropIri}
                  onDisplayAnnotationPropChange={setHierarchyAnnotationPropIri}
                  customTemplate={hierarchyCustomTemplate}
                  onCustomTemplateChange={setHierarchyCustomTemplate}
                  annotationProperties={hierarchyAnnotationProperties}
                  annotationValues={hierarchyAnnotationValues}
                  importsScope={hierarchyImportsScope}
                  onImportsScopeChange={setHierarchyImportsScope}
                  isReasonerRunning={isReasonerRunning}
                  loadingNodes={loadingNodes}
                  isViewOnly={isViewOnlyMember}
                  onViewOnlyAction={handleViewOnlyAction}
                  isLoading={isEntitiesSectionLoading}
                />
              </div>

              <section ref={entityDetailsRef} className="flex-1 min-w-0 min-h-[90dvh] md:min-h-[600px] overflow-hidden p-2 bg-slate-200 flex flex-col">
                <div ref={entityDetailsScrollRef} className="flex-1 min-w-0 min-h-0 overflow-y-auto flex flex-col">
                  <DetailsPanel
                    key={entityDetailsRefreshKey}
                    selectedItem={selectedItem}
                    entitiesTab={entitiesTab}
                    activeTheme={activeTheme}
                    projectId={projectId}
                    viewMode={currentHierarchyViewMode}
                    onUpdate={updateItemInState}
                    onAddAnnotation={handleAddAnnotation}
                    onEditAnnotation={handleEditAnnotation}
                    onDeleteAnnotation={handleDeleteAnnotation}
                    onAddDomainClick={(editingItem) => handleOpenClassSelector("domain", editingItem)}
                    onAddRangeClick={(editingItem) => handleOpenClassSelector("range", editingItem)}
                    onAddSubPropertyClick={(editingItem) => handleOpenPropertySelector("subProperty", editingItem)}
                    onAddInverseClick={(editingItem) => handleOpenPropertySelector("inverse", editingItem)}
                    onAddDisjointClick={(editingItem) => handleOpenPropertySelector("disjoint", editingItem)}
                    onAddEquivalentClick={(editingItem) => handleOpenPropertySelector("equivalent", editingItem)}
                    onAddAnnotationDomainClick={(editingItem) => handleOpenAnnotationDomainDialog(editingItem)}
                    onAddAnnotationRangeClick={(editingItem) => handleOpenAnnotationRangeDialog(editingItem)}
                    onAddAnnotationSuperpropertyClick={(editingItem) => handleOpenAnnotationSuperpropertyDialog(editingItem)}
                    classHierarchy={classHierarchy}
                    objectProperties={objectProperties}
                    dataProperties={dataProperties}
                    annotationProperties={annotationProperties}
                    expandedNodes={expandedNodes}
                    onToggleNode={toggleNode}
                    onAddClass={(type) => handleAddItem(type)}
                    onAddClassInline={handleAddClassInline}
                    onDeleteClass={() => handleDeleteItem()}
                    onRefreshClasses={refreshClassHierarchy}
                    onAddObjectProperty={handleAddObjectProperty}
                    onAddDataProperty={handleAddDataProperty}
                    metadata={metadata}
                    objectPropertyHierarchy={objectPropertyHierarchy}
                    dataPropertyHierarchy={dataPropertyHierarchy}
                    individuals={individuals}
                    setIndividuals={setIndividuals}
                    datatypes={datatypes}
                    markAsUnsaved={markAsUnsaved}
                    isViewOnly={isViewOnlyMember}
                    onViewOnlyAction={handleViewOnlyAction}
                    isReasonerRunning={isReasonerRunning}
                    selectedReasoner={selectedReasoner}
                    syncMode={syncMode}
                    user={user}
                  />
                </div>
              </section>
            </>
          ) : (
            <section className="flex-1 overflow-y-auto bg-white">{renderMainContent()}</section>
          )}
        </main>
      </div>

      <ClassExpressionDialog
        isOpen={isClassExpressionDialogOpen}
        onClose={() => {
          setIsClassExpressionDialogOpen(false);
          setSelectorTarget(null);
        }}
        onConfirm={handleManchesterConfirm}
        classHierarchy={classHierarchy}
        objectProperties={objectProperties}
        dataProperties={dataProperties}
        objectPropertiesTree={objectPropertyHierarchy}
        dataPropertiesTree={dataPropertyHierarchy}
        title={`Add ${selectorTarget === "domain" ? "Domain" : "Range"} Class Expression`}
        allowedTabs={selectorAllowedTabs}
        initialTab={selectorInitialTab}
        expandedNodes={expandedNodes}
        onToggleNode={toggleNode}
        onAddClass={(type) => handleAddItem(type)}
        onDeleteClass={() => handleDeleteItem()}
        onAddDataProperty={(type) => handleAddItem(type)}
        onDeleteProperty={() => showNotification("To delete a property, select it in the main property tree first.", "info")}
        onRefreshClasses={refreshClassHierarchy}
        metadata={metadata}
      />

      {showProPromptType && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[9999]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && e.button === 0) setShowProPromptType(null);
          }}
        >
          <div
            className="relative bg-white rounded-2xl shadow-2xl w-[420px] max-w-[92vw] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`h-1.5 w-full bg-gradient-to-r ${showProPromptType === 'draftRequired'
                ? 'from-purple-500 via-violet-500 to-indigo-500'
                : 'from-violet-500 via-purple-500 to-indigo-500'
              }`} />

            <div className="px-6 pt-5 pb-4 flex items-start gap-4">
              <div className={`flex-shrink-0 w-11 h-11 rounded-xl flex items-center justify-center ${showProPromptType === 'draftRequired'
                  ? 'bg-purple-50 border border-purple-200'
                  : 'bg-amber-50 border border-amber-200'
                }`}>
                {showProPromptType === 'draftRequired' ? (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-purple-500">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                ) : (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-500">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                    <line x1="2" y1="2" x2="22" y2="22" />
                  </svg>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-[15px] font-semibold text-gray-900 leading-tight">
                  {showProPromptType === 'export' ? 'Pro Feature'
                    : showProPromptType === 'draftRequired' ? 'Draft Mode Required'
                      : 'View-Only Access'}
                </h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  {showProPromptType === 'draftRequired'
                    ? 'This project requires Draft Mode for editing'
                    : showProPromptType === 'viewer'
                      ? 'You are a viewer on this project'
                      : <>Your account is on the <span className="font-medium text-gray-500">Free plan</span></>}
                </p>
              </div>
              <button
                onClick={() => setShowProPromptType(null)}
                className="flex-shrink-0 text-gray-400 hover:text-gray-600 transition-colors p-1 rounded-lg hover:bg-gray-100 -mt-1 -mr-1"
                aria-label="Close"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="px-6 pb-5">
              <div className="bg-gray-50 rounded-xl border border-gray-100 px-4 py-3.5 mb-4 text-sm text-gray-600 leading-relaxed">
                {showProPromptType === 'draftRequired' ? (
                  <>The project owner has configured this project so members must work in <span className="font-medium text-gray-800">Draft Mode</span>. You can browse and explore the shared ontology now — start your private copy to make edits.</>
                ) : showProPromptType === 'export' ? (
                  <>Ontology export is a <span className="font-medium text-gray-800">premium feature</span>. To unlock this and other advanced tools, upgrade to a <span className="font-medium text-gray-800">Pro plan / Enterprise plan</span>.</>
                ) : showProPromptType === 'viewer' ? (
                  <>You can <span className="font-medium text-gray-800">browse and explore</span> this ontology, but editing is restricted to <span className="font-medium text-gray-800">editors and above</span>.</>
                ) : (
                  <>You can <span className="font-medium text-gray-800">browse and explore</span> this ontology, but editing is restricted to the <span className="font-medium text-gray-800">workspace owner</span> on the Free plan.</>
                )}
              </div>

              <div className="flex items-start gap-2.5 text-sm text-gray-600">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0 mt-0.5 text-violet-500">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                </svg>
                {showProPromptType === 'draftRequired' ? (
                  <span>Your edits will be saved to a <span className="font-medium text-gray-800">private copy</span> and won't affect others until you publish.</span>
                ) : showProPromptType === 'viewer' ? (
                  <span>Contact the <span className="font-medium text-gray-800">project owner</span> to request edit permissions.</span>
                ) : (
                  <span>Ask your <span className="font-medium text-gray-800">workspace owner</span> to upgrade to Pro to unlock {showProPromptType === 'export' ? 'exporting' : 'editing for all members'}.</span>
                )}
              </div>
            </div>

            <div className="px-6 pb-5 flex justify-end gap-2">
              {showProPromptType === 'draftRequired' && (
                <button
                  onClick={handleSwitchToDraftMode}
                  className="px-5 py-2 text-sm font-medium rounded-lg bg-purple-600 text-white hover:bg-purple-700 transition-colors"
                >
                  Switch to Draft Mode
                </button>
              )}
              <button
                onClick={() => setShowProPromptType(null)}
                className="px-5 py-2 text-sm font-medium rounded-lg bg-gray-900 text-white hover:bg-gray-700 transition-colors"
              >
                {showProPromptType === 'draftRequired' ? 'Stay in View Mode' : 'Got it'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showImportDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-[500px]">
            <h3 className="text-lg font-semibold mb-4">Add Ontology Import</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const importIRI = formData.get("importIRI") as string;

                if (!projectId || !importIRI) return;

                try {
                  await apiClient.post(withDraftScope(`/api/ontology/metadata/${projectId}/imports`), { importIri: importIRI, ...draftBodyFields() });

                  const metadataRes = await apiClient.get(withDraftScope(`/api/ontology/metadata/${projectId}`));
                  const annotationsRes = await apiClient.get(withDraftScope(`/api/ontology/metadata/${projectId}/annotations`));
                  const importsRes = await apiClient.get(withDraftScope(`/api/ontology/metadata/${projectId}/imports`));
                  const gciRes = await apiClient.get(withDraftScope(`/api/ontology/metadata/${projectId}/gci`));

                  const annotationsPayload = annotationsRes?.data?.data ?? annotationsRes?.data ?? annotationsRes;
                  const annotationsData = Array.isArray(annotationsPayload) ? annotationsPayload : [];
                  const importsPayload2 = importsRes?.data?.data ?? importsRes?.data ?? importsRes;
                  const importsData = Array.isArray(importsPayload2) ? importsPayload2 : [];
                  const gciPayload = gciRes?.data?.data ?? gciRes?.data ?? gciRes;
                  const gciData = Array.isArray(gciPayload) ? gciPayload : [];

                  const updatedMetadata = {
                    ...(metadataRes.data || metadataRes),
                    annotations: annotationsData,
                  };

                  setMetadata(updatedMetadata);
                  setOntologyImports(importsData);
                  setGeneralClassAxioms(gciData);
                  setShowImportDialog(false);
                } catch (err) {
                  console.error("Failed to add import:", err);
                }
              }}
            >
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Ontology IRI to Import</label>
                  <input
                    type="url"
                    name="importIRI"
                    placeholder="https://example.com/ontology.owl"
                    className="w-full px-3 py-2 border rounded text-sm"
                    required
                  />
                  <div className="text-xs text-gray-500 mt-1">Enter the full IRI of the ontology to import</div>
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-6">
                <button
                  type="button"
                  onClick={() => setShowImportDialog(false)}
                  className="px-4 py-2 border rounded hover:bg-gray-50 text-sm"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 text-sm">
                  Add Import
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ClassSelectorDialog
        isOpen={isClassSelectorOpen}
        onClose={() => {
          setIsClassSelectorOpen(false);
          setSelectorTarget(null);
        }}
        onSelect={(node) => {
          setIsClassSelectorOpen(false);
          setSelectorTarget(null);
        }}
        classHierarchy={classHierarchy}
        projectId={projectId || undefined}
        onToggleNode={toggleNode}
        externalExpandedNodes={expandedNodes}
        title="Select Class"
        onAddClass={handleAddClassInline}
        onDeleteClass={() => showNotification("To delete a class, select it in the main class tree first.", "info")}
        metadata={metadata}
      />
      <ClassSelectorDialog
        isOpen={isQuickParentDialogOpen}
        onClose={() => {
          setQuickParentDialogOpen(false);
          setQuickEditParentItem(null);
        }}
        onSelect={async (node) => {
          if (!projectId || !quickEditParentItem) return;
          try {
            await ontologyMutationService.addSubClassOf(
              projectId,
              quickEditParentItem.id,
              node.id,
              user?.email || "anonymous",
              user?.username || "Anonymous",
            );
            await refreshClassHierarchy();
          } catch (error) {
            console.error("[Dashboard] Failed to set parent class:", error);
            notificationService.error("Parent Failed", "Could not set parent class.");
          } finally {
            setQuickParentDialogOpen(false);
            setQuickEditParentItem(null);
          }
        }}
        classHierarchy={classHierarchy}
        projectId={projectId || undefined}
        onToggleNode={toggleNode}
        externalExpandedNodes={expandedNodes}
        title="Set parent class"
        onAddClass={handleAddClassInline}
        onDeleteClass={() => showNotification("To delete a class, select it in the main class tree first.", "info")}
        metadata={metadata}
      />

      <PropertyExpressionDialog
        isOpen={isPropertyExpressionDialogOpen}
        onClose={() => {
          setIsPropertyExpressionDialogOpen(false);
          setSelectorTarget(null);
        }}
        onConfirm={handlePropertySelected}
        propertyHierarchy={objectPropertyHierarchy}
        propertyType={(selectedItem as any)?.type === "DatatypeProperty" ? "data" : "object"}
        title={`Select ${selectorTarget ? selectorTarget.charAt(0).toUpperCase() + selectorTarget.slice(1) : "Property"}`}
      />
      <PropertyExpressionDialog
        isOpen={isQuickPropertyParentDialogOpen}
        onClose={() => {
          setQuickPropertyParentDialogOpen(false);
          setQuickEditParentItem(null);
        }}
        onConfirm={async (expression) => {
          if (!projectId || !quickEditParentItem) return;
          try {
            await ontologyMutationService.addSubPropertyOf(
              projectId,
              quickEditParentItem.id,
              expression,
              user?.email || "anonymous",
              user?.username || "Anonymous",
            );
            await refreshProperties();
          } catch (error) {
            console.error("[Dashboard] Failed to set parent property:", error);
            notificationService.error("Parent Failed", "Could not set parent property.");
          } finally {
            setQuickPropertyParentDialogOpen(false);
            setQuickEditParentItem(null);
          }
        }}
        propertyHierarchy={
          (quickEditParentItem as any)?.type === "DatatypeProperty" ? dataPropertyHierarchy : objectPropertyHierarchy
        }
        propertyType={(quickEditParentItem as any)?.type === "DatatypeProperty" ? "data" : "object"}
        title="Set parent property"
      />

      <ObjectPropertyExpressionDialog
        isOpen={isObjectPropertyExpressionDialogOpen}
        onClose={() => {
          setIsObjectPropertyExpressionDialogOpen(false);
          setSelectorTarget(null);
        }}
        onConfirm={handleObjectPropertySelected}
        objectPropertyHierarchy={
          (selectedItem as any)?.type === "DatatypeProperty" ? dataPropertyHierarchy : objectPropertyHierarchy
        }
        title={
          selectedItem ? `'${(selectedItem as Property).label || selectedItem.id.split("#").pop()}'` : "Select Property"
        }
        projectId={projectId || undefined}
        onRefresh={refreshProperties}
        showInverseOption={selectorTarget !== "subProperty" && (selectedItem as any)?.type !== "DatatypeProperty"}
        propertyType={(selectedItem as any)?.type === "DatatypeProperty" ? "data" : "object"}
      />

      <AnnotationPropertyDomainDialog
        isOpen={isAnnotationDomainDialogOpen}
        onClose={() => setIsAnnotationDomainDialogOpen(false)}
        onConfirm={handleAnnotationDomainConfirm}
        classHierarchy={classHierarchy}
        projectId={projectId || undefined}
        onToggleNode={toggleNode}
        externalExpandedNodes={expandedNodes}
        title="Domain (intersection)"
        selectedDomains={(selectedItem as AnnotationProperty & { domains?: string[] })?.domains}
      />

      <AnnotationPropertyRangeDialog
        isOpen={isAnnotationRangeDialogOpen}
        onClose={() => setIsAnnotationRangeDialogOpen(false)}
        onConfirm={handleAnnotationRangeConfirm}
        datatypes={datatypes}
        title="Range (intersection)"
        selectedRanges={(selectedItem as AnnotationProperty & { ranges?: string[] })?.ranges}
      />

      <AnnotationPropertySuperpropertyDialog
        isOpen={isAnnotationSuperpropertyDialogOpen}
        onClose={() => setIsAnnotationSuperpropertyDialogOpen(false)}
        onConfirm={handleAnnotationSuperpropertyConfirm}
        annotationPropertyHierarchy={annotationProperties.map((ap) => ({
          id: ap.id,
          label: ap.label,
          type: "AnnotationProperty" as const,
          children: [],
          hasChildren: false,
        }))}
        currentPropertyId={selectedItem?.id}
        title="Superproperties"
        selectedSuperproperties={(selectedItem as AnnotationProperty & { superProperties?: string[] })?.superProperties}
      />

      <DataPropertyRangeDialog
        isOpen={isDataPropertyRangeDialogOpen}
        onClose={() => {
          setIsDataPropertyRangeDialogOpen(false);
          setSelectorTarget(null);
        }}
        onConfirm={handleDataPropertyRangeConfirm}
        datatypes={datatypes}
        title={
          selectedItem ? `'${(selectedItem as Property).label || selectedItem.id.split("#").pop()}'` : "Select Range"
        }
        selectedRanges={(selectedItem as Property)?.ranges}
      />

      {showProjectSelector && (
        <ProjectSelector
          projects={availableProjects}
          onSelectProject={handleProjectSelection}
          onClose={() => setShowProjectSelector(false)}
          importStatus={projectImportStatuses}
        />
      )}

      {showCollaborationPanel && <CollaborationPanel ref={collaborationPanelRef} projectId={projectId || undefined} />}

      {shareFileId && (
        <ShareDialog
          isOpen={isShareDialogOpen}
          onClose={() => {
            setIsShareDialogOpen(false);
            setShareFileId(null);
          }}
          projectId={shareFileId}
        />
      )}

      <MergeWizard
        isOpen={isMergeWizardOpen}
        onClose={() => setMergeWizardOpen(false)}
        projectId={projectId || ""}
        projectTitle={activeFileName || myFiles.find((f) => f.projectId === projectId)?.filename || "Unknown"}
        initialProjectId={initialProjectId || undefined}
        isViewOnly={isViewOnlyMember}
        onProAction={handleExportProAction}
        availableFiles={
          projectFiles.length > 0
            ? projectFiles.map((f: any) => ({
              id: f.id,
              filename: f.filename,
            }))
            :
            [
              {
                id: projectId || "",
                filename: activeFileName || "Current File",
              },
            ]
        }
        onMergeComplete={async (targetProjectId: string, isNewFile?: boolean) => {
          try {
            console.log("[Dashboard] 🔄 Merge complete - targetProjectId:", targetProjectId, "isNewFile:", isNewFile);

            if (isNewFile) {
              console.log("[Dashboard] ✅ New file merge — refreshing project file list only");
              if (initialProjectId) {
                await fetchProjectFiles(initialProjectId);
              }
              await fetchProjects();
              notificationService.success("Merge Complete", "Merged ontology saved as a new file in your project!");
              return;
            }

            console.log("[Dashboard] Current projectId:", projectId);
            announceMutationApplied(targetProjectId, [{ type: "ontologyMerge" }], undefined, isDraftScopeActive());

            if (targetProjectId === projectId && isDraftScopeActive()) {
              try {
                await fetchData(targetProjectId, true, undefined, true);
                await refreshClassHierarchy();
                await updateDraftCount();
                notificationService.success("Merge Complete", "The file was merged into your private draft.");
              } catch (draftRefreshError) {
                console.error("[Dashboard] Failed to refresh after a draft merge:", draftRefreshError);
                notificationService.error("Refresh Failed", "The merge was applied to your draft. Refresh to see it.");
              }
              return;
            }

            if (targetProjectId === projectId) {
              console.log("[Dashboard] ✅ Refreshing current file data after merge");

              setIsInitialLoading(true);
              notificationService.info("Processing Merge", "Waiting for merged data to finish importing…");

              setClassHierarchy([]);
              setObjectProperties([]);
              setDataProperties([]);
              setObjectPropertyHierarchy([]);
              setDataPropertyHierarchy([]);
              setAnnotationProperties([]);
              setIndividuals([]);
              setDatatypes([]);
              setMetadata(null);
              setSelectedItem(null);
              setClassInstanceCounts({});

              console.log("[Dashboard] ⏳ Waiting for merge re-import (including hierarchy rebuild) to complete...");
              const mergeWaitResult = await waitForProcessingComplete(targetProjectId);

              if (!mergeWaitResult.ready && mergeWaitResult.status === "ERROR") {
                console.error("[Dashboard] ❌ Import failed during merge re-import");
                notificationService.error("Import Failed", mergeWaitResult.error || "The merged file failed to import.");
                setIsInitialLoading(false);
                return;
              }

              if (!mergeWaitResult.ready) {
                console.warn("[Dashboard] ⚠️ Timed out waiting for import/hierarchy to complete, attempting to fetch anyway");
                notificationService.warning(
                  "Import Taking Long",
                  mergeWaitResult.error || "Import is taking longer than expected. Attempting to load current data…",
                );
              } else {
                console.log("[Dashboard] ✅ GraphDB import and hierarchy rebuild completed!");
              }

              console.log("[Dashboard] 🔄 Starting data fetch with force refresh...");

              try {
                const hierarchyReady = !!mergeWaitResult.ready;
                if (!hierarchyReady) {
                  setIsExpectingFileReady(true);
                }
                await fetchData(targetProjectId, true, undefined, hierarchyReady);
                console.log("[Dashboard] ✅ Data fetch completed successfully");
              } catch (fetchError) {
                console.error("[Dashboard] ❌ Failed to fetch data after merge:", fetchError);
                notificationService.error("Refresh Failed", "Could not load merged data. Please refresh manually.");
                setIsInitialLoading(false);
                setMergeWizardOpen(false);
                return;
              }

              console.log("[Dashboard] 📊 Data refresh complete");
              notificationService.success("Merge Complete", "Your ontology has been updated with the merged data!");

              try {
                await refreshClassHierarchy();
              } catch (_) {
              }
            } else {
              console.log("[Dashboard] ⚠️ Merge targeted a different existing file:", targetProjectId);

              const mergeWaitResult2 = await waitForProcessingComplete(targetProjectId);
              const importCompleted = mergeWaitResult2.ready;

              if (importCompleted && targetProjectId === projectId) {
                console.log("[Dashboard] ✅ Merge target is current file — refreshing loaded data");
                try {
                  setIsInitialLoading(true);
                  setClassHierarchy([]);
                  setObjectProperties([]);
                  setDataProperties([]);
                  setObjectPropertyHierarchy([]);
                  setDataPropertyHierarchy([]);
                  setAnnotationProperties([]);
                  setIndividuals([]);
                  setDatatypes([]);
                  setMetadata(null);
                  setSelectedItem(null);
                  setClassInstanceCounts({});

                  await fetchData(targetProjectId, true, undefined, true);
                  console.log("[Dashboard] ✅ Data fetch completed successfully after merge");

                  try {
                    await refreshClassHierarchy();
                  } catch (_) {
                  }

                  notificationService.success("Merge Complete", "Your ontology has been updated with the merged data!");
                } catch (fetchError) {
                  console.error("[Dashboard] ❌ Failed to fetch data after merge:", fetchError);
                  notificationService.error("Refresh Failed", "Could not load merged data. Please refresh manually.");
                  setIsInitialLoading(false);
                }
              } else {
                notificationService.success(
                  "Merge Complete",
                  importCompleted
                    ? "Ontology merged into the selected file. Open that file to view the changes."
                    : "Merge completed but import is taking longer than expected. Refresh the file list to see the changes.",
                );
              }
            }

            await fetchProjects();
          } catch (error) {
            console.warn("[Dashboard] Failed to refresh data after merge:", error);
            setIsInitialLoading(false);
            notificationService.error(
              "Refresh Failed",
              "Failed to refresh ontology data after merge. Please reload manually.",
            );
          }
        }}
      />


      <ReleaseNotesModal
        isOpen={isReleaseNotesOpen}
        onClose={() => {
          setIsReleaseNotesOpen(false);
          if (appVersion) {
            localStorage.setItem("ontocode_release_notes_seen", appVersion);
          }
        }}
      />

      {isCloudDeployment && <UserGuideModal isOpen={isUserGuideOpen} onClose={() => setIsUserGuideOpen(false)} />}

      <OpenSourceLicensesModal isOpen={isLicensesOpen} onClose={() => setIsLicensesOpen(false)} />

      <DraftCopyModal
        phase={draftCopyPhase}
        tripleCount={draftCopyTripleCount}
        failureReason={draftCopyFailureReason}
        onCancel={() => {
          if (draftCopyPollRef.current) clearInterval(draftCopyPollRef.current);
          setDraftCopyPhase('idle');
          if (draftCopyPhase === 'failed' || draftCopyPhase === 'import-blocked') {
            setSyncMode('public');
            ontologyMutationService.setRealTimeSync(true);
            if (projectId) {
              localStorage.setItem(userScopedKey(`ontocode_sync_mode_${projectId}`), 'public');
              userPreferencesService.saveSyncMode(projectId, 'public');
            }
            if (requireDraftForMembers && !isProjectOwner) {
              ontologyMutationService.setDraftRequired(true, () => setShowProPromptType('draftRequired'));
            }
          }
        }}
      />

      {projectId && reapplyPr && (
        <RevertPrDialog
          mode="reapply"
          projectId={projectId}
          prId={reapplyPr.prId}
          title={reapplyPr.title}
          onClose={() => setReapplyPr(null)}
          onDone={() => { setReapplyPr(null); void loadDeprecatedIds(); }}
        />
      )}

      {projectId && revertPr && (
        <RevertPrDialog
          projectId={projectId}
          prId={revertPr.prId}
          title={revertPr.title}
          onClose={() => setRevertPr(null)}
          onDone={() => { setRevertPr(null); void loadDeprecatedIds(); }}
        />
      )}

      {projectId && (
        <DraftPRPanel
          isOpen={showDraftPRPanel}
          onClose={() => setShowDraftPRPanel(false)}
          projectId={projectId}
          userId={resolveMutationActor(user?.userId, user?.username).userId}
          username={user?.username || user?.email || ""}
          canReview={canReviewPR}
          canRaisePR={canRaisePR}
          draftCount={draftCount}
          onPRApproved={() => {
            refreshOpenPRCount();
            void updateDraftCount();
            if (projectId) fetchData(projectId, false, undefined, true);
            window.dispatchEvent(new CustomEvent("ontologyChangesSaved", { detail: { projectId } }));
            notificationService.success("PR Approved", "The draft changes have been merged into the public ontology.");
          }}
        />
      )}

      {projectId && (
        <PullPreviewDialog
          isOpen={showPullPreview}
          onClose={() => setShowPullPreview(false)}
          onConfirm={handlePullComplete}
          projectId={projectId}
          userId={resolveMutationActor(user?.userId, user?.username).userId}
        />
      )}

      {!isScopedDemo() && <PluginMarketplace
        isOpen={showPluginMarketplace}
        onClose={() => setShowPluginMarketplace(false)}
        onInstall={handleInstallPlugin}
        onUninstall={handleUninstallPlugin}
        installedPlugins={installedPlugins}
      />}

      <QueueStatusIndicator
        projectId={projectId || pendingImportProjectId || ""}
        visible={(showQueueStatus || isExpectingFileReady) && !!(projectId || pendingImportProjectId)}
      />

      <GlobalQueueStats visible={true} />

      <ThemeSettings isOpen={showThemeSettings} onClose={() => setShowThemeSettings(false)} />

      {projectId && (
        <PRsModal
          projectId={projectId}
          currentUserId={user?.userId || ""}
          currentUsername={user?.username || ""}
          isOwner={isProjectOwner}
          isOpen={showPRsModal}
          onClose={() => setShowPRsModal(false)}
          onCountChange={setPendingPRCount}
        />
      )}

      {projectId && (
        <HistoryPanel projectId={projectId} isOpen={isHistoryPanelOpen} onClose={() => setIsHistoryPanelOpen(false)} />
      )}

      {isPrefixDialogOpen && (
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center">
          <div
            className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4"
            style={{ backgroundColor: "var(--surface-1)", border: "1px solid var(--border)" }}
          >
            <div
              className="px-5 py-3 border-b flex items-center justify-between"
              style={{ borderColor: "var(--border)" }}
            >
              <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                {prefixDialogData.isEdit ? "Edit Prefix" : "Add Prefix"}
              </h3>
              <button
                onClick={() => setIsPrefixDialogOpen(false)}
                className="text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--text-primary)" }}>
                  Prefix
                </label>
                <input
                  type="text"
                  value={prefixDialogData.prefix}
                  onChange={(e) => setPrefixDialogData({ ...prefixDialogData, prefix: e.target.value })}
                  placeholder="owl"
                  className="w-full px-3 py-2 text-sm border rounded"
                  style={{ backgroundColor: "var(--bg)", color: "var(--text-primary)", borderColor: "var(--border)" }}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--text-primary)" }}>
                  Namespace IRI
                </label>
                <input
                  type="text"
                  value={prefixDialogData.namespace}
                  onChange={(e) => setPrefixDialogData({ ...prefixDialogData, namespace: e.target.value })}
                  placeholder="http://www.w3.org/2002/07/owl#"
                  className="w-full px-3 py-2 text-sm border rounded"
                  style={{ backgroundColor: "var(--bg)", color: "var(--text-primary)", borderColor: "var(--border)" }}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setIsPrefixDialogOpen(false)}
                  className="px-3 py-1.5 text-xs rounded"
                  style={{ backgroundColor: "var(--surface-3)", color: "var(--text-primary)" }}
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (!prefixDialogData.prefix || !prefixDialogData.namespace) {
                      notificationService.error("Validation Error", "Both prefix and namespace are required.");
                      return;
                    }
                    handleSavePrefix(
                      prefixDialogData.prefix,
                      prefixDialogData.namespace,
                      prefixDialogData.isEdit,
                      prefixDialogData.originalPrefix,
                    );
                  }}
                  className="px-3 py-1.5 text-xs rounded"
                  style={{ backgroundColor: "var(--accent)", color: "var(--on-accent)" }}
                >
                  {prefixDialogData.isEdit ? "Update Prefix" : "Add Prefix"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isImportDialogOpen && (
        <ImportIriDialog
          data={importDialogData}
          onChange={(iri) => setImportDialogData((prev) => ({ ...prev, iri }))}
          onClose={() => setIsImportDialogOpen(false)}
          onSave={handleSaveImport}
          isSaving={isSavingImport}
          projectId={projectId}
          existingImports={ontologyImports}
        />
      )}

      <CollaborativeCursors cursors={collaboratorCursors} />

      <CitationPickerDialog
        isOpen={showCitationPicker}
        onClose={() => setShowCitationPicker(false)}
        onSelectCitation={handleCitationSelection}
        format={codeViewFormat === "turtle" ? "turtle" : codeViewFormat === "jsonld" ? "jsonld" : "rdfxml"}
      />

      <ManualCitationDialog
        isOpen={showManualCitationDialog}
        onClose={() => {
          setShowManualCitationDialog(false);
          setPendingCitation(null);
        }}
        onSubmit={handleManualCitationSubmit}
      />

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={confirmDialog.onConfirm}
        onClose={() => {
          confirmDialog.onCancel?.();
          setConfirmDialog({ ...confirmDialog, isOpen: false });
        }}
      />

      {activeExportPill && (
        <div className="fixed bottom-4 right-4 z-[9999] flex items-center gap-3 px-4 py-2 rounded-xl bg-slate-800 border border-white/10 shadow-lg text-sm text-slate-200">
          <Loader2 size={14} className="animate-spin text-purple-400 flex-shrink-0" />
          <span>Exporting {activeExportPill.filename}…</span>
          <button
            onClick={() => cancelOntologyExport(activeExportPill.projectId)}
            className="px-2 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium"
          >
            Cancel
          </button>
        </div>
      )}
    </>
  );
};

export default Dashboard;
