/**
 * Three columns, and the canvas is always the middle one.
 *
 * Both side panels collapse, because a node editor wants horizontal room, and
 * there is **no properties panel** — values, units and ranges are edited on the
 * node, or the canvas would show a diagram while the real work happened beside
 * it.
 *
 * This component owns the two pieces of state everything else reads: the
 * document, and the catalogues loaded against it. The kernel is re-run on every
 * change, which is affordable because a graph is tens of nodes and because it is
 * the only way connect time and evaluation time cannot drift apart.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { ReactFlowProvider, useReactFlow } from '@xyflow/react';

import {
  catalogueFormatFromFileName,
  emptyDocument,
  catalogueTables,
  loadCatalogue,
  localize,
  loadDocument,
  saveCatalogue,
  saveDocument,
  type Catalogue,
  type GraphDocument,
} from '@joveworks/schema';

import { Canvas } from './canvas/Canvas';
import { ContextMenu, type MenuItem } from './canvas/ContextMenu';
import { ConfirmDialog } from './ConfirmDialog';
import { analytics } from './analytics/analytics';
import { documentEvents } from './analytics/documentEvents';
import { exampleIdFromUrl, isBuiltInExample, urlForExample, type ExampleId } from './exampleUrl';
import { availableDomainSamples, domainSample, domainSamples, sampleMenuLabel } from './model/domainSamples';
import { DOCS_HOME_URL } from './help-links';
import { GraphContext } from './graph-context';
import { notebookDisplayOf } from './model/notebook';
import { DisplayProvider, type NotebookDisplay } from './present/display';
import { SettingsContext } from './settings-context';
import {
  claimAutosaveSnapshot,
  clearAutosaveSnapshot,
  clearSetAsideSnapshot,
  loadAutosaveSnapshot,
  loadSetAsideSnapshot,
  saveAutosaveSnapshot,
  setAsideAutosaveSnapshot,
} from './io/autosave';
import { cacheCatalogue, cachedCatalogueTexts } from './io/catalogueCache';
import { documentFileName, jupyterFileName, openTextFile, pythonFileName, saveTextFile, userEquationsFileName } from './io/files';
import {
  loadRecentDocuments,
  RECENT_DOCUMENTS_KEY,
  recordRecentDocument,
  type RecentDocument,
} from './io/recentDocuments';
import { analyse } from './model/analysis';
import { compileJupyter, jupyterText, pythonText, type JupyterExport } from './model/jupyter';
import { baseCatalogue, builtInCatalogues, withCatalogue } from './model/catalogues';
import { groupIntoGroup, groupIntoSection } from './model/document';
import { edgeTouchesHiddenNode, hiddenByCollapsedGroups } from './model/collapsedGroups';
import { autoArrange } from './model/layout';
import type { NodeSizes } from './model/node-sizes';
import {
  loadAdvancedNodes,
  loadCanvasControlsVisible,
  loadContourPalette,
  loadAppLocale,
  loadMinimapVisible,
  loadNotebookWidth,
  loadPaletteAtBottom,
  loadPaletteHeight,
  loadPaletteWidth,
  loadSnapToGrid,
  loadTitleMathRendering,
  loadThemePreference,
  saveAdvancedNodes,
  saveCanvasControlsVisible,
  saveContourPalette,
  saveAppLocale,
  saveMinimapVisible,
  saveNotebookWidth,
  savePaletteAtBottom,
  savePaletteHeight,
  savePaletteWidth,
  saveSnapToGrid,
  saveTitleMathRendering,
  saveThemePreference,
  type ContourPalette,
  type AppLocale,
  type ThemePreference,
} from './model/editorSettings';
import {
  commitPending,
  initHistory,
  pushEdit,
  pushLiveEdit,
  redoHistory,
  replacePresent,
  undoHistory,
  type History,
} from './model/history';
import { axisNaturesOf, settlePlots } from './model/plot';
import {
  loadNumberFormatSettings,
  saveNumberFormatSettings,
  type NumberFormatSettings,
} from './model/numberFormat';
import { messageOf } from './model/quantity';
import {
  equationId,
  loadStoredUserEquations,
  parseUserEquations,
  saveUserEquations,
  storeUserEquations,
  type UserEquation,
} from './model/userEquations';
import {
  BELT_LAB_FORMULAS,
  PRESSFIT_LAB_FORMULAS,
  CANTILEVER_FORMULAS,
  MILLING_STUDY_FORMULAS,
  DEPTH_OF_FIELD_FORMULAS,
  APERTURE_DECISION_FORMULAS,
  beltLab,
  pressfitLab,
  cantileverHollowSections,
  millingPowerEnvelope,
  depthOfField,
  zoomDepthOfField,
  apertureDecision,
  wildlifeCameraComparison,
  monteCarloClearance,
  reliabilityLoadStrength,
  padPressure,
  platformFootprint,
  provides,
} from './model/samples';
import { useMonteCarloPlayback } from './model/monteCarloPlayback';
import { Notebook } from './notebook/Notebook';
import { Palette } from './palette/Palette';
import { SettingsDialog } from './settings/SettingsDialog';
import { Tutorial } from './tutorial/Tutorial';
import { exampleTutorialSteps, TUTORIAL_STEPS } from './tutorial/steps';
import { loadTutorialSeen } from './tutorial/tutorialSettings';
import { useResizableWidth } from './useResizableWidth';
import { phrase, ui } from './i18n';
import { hubOrigin, parseRoute } from './router';
import { CloudMaterialViewer } from './viewer/CloudMaterialViewer';
import { ConnectCloudDialog } from './cloud/ConnectCloudDialog';
import { CLOUD_ENABLED } from './cloud/enabled';
import { WorkspaceDialog } from './hub/WorkspaceDialog';
import { WorkspaceLibraryDialog } from './hub/WorkspaceLibraryDialog';
import {
  connectCloud,
  discoverClouds,
  createWorkspace,
  deleteWorkspace,
  loadPublication as loadHubPublication,
  loadSharedWorkspace,
  loadWorkspace,
  resolveCloudCatalogues,
  saveWorkspace,
  type HubCatalogueRef,
  type HubCloud,
  type HubWorkspace,
} from './model/hub';
import { loadCloudSources, saveCloudSources, withCloudSource } from './model/cloudSources';
import { compileNotebook, compiledNotebookBytes } from './model/compiledNotebook';
import { loadHubUrl, saveHubUrl } from './model/editorSettings';
import {
  loadWorkspaceAccesses,
  loadWorkspaceEditToken,
  removeWorkspaceEditToken,
  saveWorkspaceEditToken,
} from './model/workspaceAccess';

/**
 * The base catalogue, the array-node catalogue, the bundled public
 * catalogues, and whatever was cached from a previous session. All of these
 * ship `restricted: false` — none of them needs a student to import it by
 * hand the way an R&M catalogue does, so all are always present.
 */
function initialCatalogues(): readonly Catalogue[] {
  let catalogues: readonly Catalogue[] = builtInCatalogues();
  for (const text of cachedCatalogueTexts()) {
    try {
      catalogues = withCatalogue(catalogues, loadCatalogue(text));
    } catch {
      // A corrupted or stale cache entry is skipped rather than blocking
      // startup — caching is a convenience, and the student can always
      // reload the catalogue file if it is actually missing.
    }
  }
  return catalogues;
}

/** Frequent enough that an accidental close loses little, infrequent enough
 * to stay off the profiler for graphs of the size this app targets. */
const AUTOSAVE_INTERVAL_MS = 30_000;

/** Every example the app can open by id. A `Record` over `ExampleId`, so
 * adding an id without its builder is a type error, not a silent fallback to
 * some other example. */
const EXAMPLE_BUILDERS: Readonly<Record<
  ExampleId,
  (catalogues: readonly Catalogue[], locale: AppLocale) => GraphDocument | undefined
>> = {
  'platform-footprint': platformFootprint,
  'pad-pressure': padPressure,
  'monte-carlo-clearance': monteCarloClearance,
  'reliability-load-strength': reliabilityLoadStrength,
  'belt-lab': beltLab,
  'pressfit-lab': pressfitLab,
  'cantilever-hollow-sections': cantileverHollowSections,
  'milling-power-envelope': millingPowerEnvelope,
  'depth-of-field': depthOfField,
  'zoom-depth-of-field': zoomDepthOfField,
  'aperture-decision': apertureDecision,
  'wildlife-camera-comparison': wildlifeCameraComparison,
};

/** A built-in example, built against the loaded catalogues, or a domain's sample (`model/domainSamples.ts`) while they provide its formulas. */
function exampleDocument(
  id: string,
  catalogues: readonly Catalogue[],
  locale: AppLocale,
): GraphDocument | undefined {
  if (isBuiltInExample(id)) return EXAMPLE_BUILDERS[id](catalogues, locale);
  const sample = domainSample(id);
  return sample !== undefined && provides(catalogues, sample.formulas) ? sample.document(locale) : undefined;
}

/** A linked example takes priority because opening that URL is an explicit
 * request. Otherwise, an autosave snapshot left over from a session that never
 * hit Save takes priority over the usual startup document — recovery from an
 * accidental close should not require a prompt to get back to work.
 *
 * A snapshot that will not open is set aside rather than dropped, and the
 * reason is returned so the student is told: falling back to the default
 * silently let the next autosave overwrite their work. A set-aside snapshot is
 * tried again on every later start that has no newer autosave, so the build
 * that can read it brings it back. */
function startupDocument(
  catalogues: readonly Catalogue[],
  locale: AppLocale,
): {
  readonly document: GraphDocument;
  readonly restored: boolean;
  readonly example?: string;
  /** Why the autosave could not be opened, when it was just set aside. */
  readonly unreadable?: string;
} {
  const linkedExample = exampleIdFromUrl(new URL(window.location.href), domainSamples().map((sample) => sample.id));
  if (linkedExample !== undefined) {
    const linkedDocument = exampleDocument(linkedExample, catalogues, locale);
    if (linkedDocument !== undefined) return { document: linkedDocument, restored: false, example: linkedExample };
  }

  const fallback = padPressure([baseCatalogue()], locale) ?? emptyDocument('untitled', 'Untitled');
  const snapshot = loadAutosaveSnapshot();
  if (snapshot !== undefined) {
    try {
      const document = loadDocument(snapshot.text);
      claimAutosaveSnapshot(snapshot);
      return { document, restored: true };
    } catch (error) {
      setAsideAutosaveSnapshot(snapshot);
      return { document: fallback, restored: false, unreadable: error instanceof Error ? error.message : String(error) };
    }
  }
  const setAside = loadSetAsideSnapshot();
  if (setAside !== undefined) {
    try {
      const document = loadDocument(setAside.text);
      clearSetAsideSnapshot();
      return { document, restored: true };
    } catch {
      // Still unreadable; it stays set aside, and the student was told once.
    }
  }
  return { document: fallback, restored: false };
}

function publicationLinkFromUrl(): { readonly hubUrl: string; readonly publicationId: string } | undefined {
  const url = new URL(window.location.href);
  const route = parseRoute(url);
  if (route.kind === 'publication' && route.edit) return { hubUrl: hubOrigin(url), publicationId: route.id };
  const hubUrl = url.searchParams.get('hub');
  const publicationId = url.searchParams.get('publication');
  return hubUrl === null || publicationId === null || publicationId.trim() === ''
    ? undefined
    : { hubUrl, publicationId };
}
function studentShareLinkFromUrl(): { readonly hubUrl: string; readonly shareId: string } | undefined {
  const url = new URL(window.location.href);
  const route = parseRoute(url);
  if (route.kind === 'share' && route.edit) return { hubUrl: hubOrigin(url), shareId: route.id };
  const hubUrl = url.searchParams.get('hub');
  const shareId = url.searchParams.get('share');
  return hubUrl === null || shareId === null || shareId.trim() === '' ? undefined : { hubUrl, shareId };
}

function measuredNodeSizes(flow: ReturnType<typeof useReactFlow>): NodeSizes {
  return new Map(
    flow
      .getNodes()
      .flatMap((node) => {
        const width = node.measured?.width ?? node.width;
        const height = node.measured?.height ?? node.height;
        return width === undefined || height === undefined ? [] : [[node.id, { width, height }] as const];
      }),
  );
}

/**
 * `AppShell` needs `useReactFlow()` (an open-canvas location for a section
 * spawned with nothing selected), which only works inside a
 * `<ReactFlowProvider>` — so this wrapper exists purely to be the parent that
 * renders one around it.
 */
export function App(): ReactElement {
  if (CLOUD_ENABLED && new URL(window.location.href).searchParams.get('view') === 'cloud') {
    return <CloudMaterialViewer />;
  }

  return (
    <>
      <MobileLanding />
      <div className="desktop-editor">
        <ReactFlowProvider>
          <AppShell />
        </ReactFlowProvider>
      </div>
    </>
  );
}

function MobileLanding(): ReactElement {
  const tracked = useRef(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 899px)');
    const trackIfNarrow = (): void => {
      if (!tracked.current && media.matches) {
        tracked.current = true;
        analytics.track({ name: 'mobile_landing_viewed' });
      }
    };
    trackIfNarrow();
    media.addEventListener('change', trackIfNarrow);
    return () => media.removeEventListener('change', trackIfNarrow);
  }, []);

  return (
    /* The editor needs enough horizontal room for direct node editing and
        wiring. On a narrow viewport, make the useful mobile destination
        explicit instead of presenting a canvas that cannot be operated. */
    <section className="mobile-landing" aria-labelledby="mobile-landing-title">
      <div className="mobile-landing-content">
        <span className="mobile-landing-product">JoveWorks</span>
        <h1 id="mobile-landing-title">A desktop workspace for engineering calculations.</h1>
        <p>
          Build and export NodeBooks on a computer. The guide is designed to be useful from any
          screen.
        </p>
        <a className="mobile-landing-docs" href={DOCS_HOME_URL}>
          Read the documentation
        </a>
        {CLOUD_ENABLED ? (
          <a className="mobile-landing-cloud" href="?view=cloud">
            Browse cloud material
          </a>
        ) : null}
        <p className="mobile-landing-note">Open JoveWorks on a larger screen to edit a graph.</p>
      </div>
    </section>
  );
}

function AppShell(): ReactElement {
  const flow = useReactFlow();
  const [catalogues, setCatalogues] = useState<readonly Catalogue[]>(initialCatalogues);
  const [cloudSources, setCloudSourcesState] = useState<readonly HubCloud[]>(loadCloudSources);
  const [rememberedHubUrl, setRememberedHubUrl] = useState<string | undefined>(loadHubUrl);
  const [cloudWorkspaceBinding, setCloudWorkspaceBinding] = useState<{
    readonly source: HubCloud;
    readonly catalogues: readonly HubCatalogueRef[];
  } | undefined>();
  /** Cloud secrets never persist. A reload can still open public material and
   * reuses cached catalogues, but asks the student to reconnect before fetching
   * restricted material again. */
  const cloudTokens = useRef(new Map<string, string>());
  const setCloudSources = (update: (current: readonly HubCloud[]) => readonly HubCloud[]): void =>
    setCloudSourcesState((current) => {
      const next = update(current);
      saveCloudSources(next);
      return next;
    });
  const rememberHubUrl = (url: string): void => {
    saveHubUrl(url);
    setRememberedHubUrl(url);
  };
  const [userEquations, setUserEquationsState] = useState<readonly UserEquation[]>(loadStoredUserEquations);
  const setUserEquations = (update: (current: readonly UserEquation[]) => readonly UserEquation[]): void =>
    setUserEquationsState((current) => {
      const next = update(current);
      storeUserEquations(next);
      return next;
    });
  const [{ document: initialDocument, restored: restoredAutosave, example: linkedExample, unreadable: unreadableAutosave }] = useState(() =>
    startupDocument(catalogues, loadAppLocale()),
  );
  const [history, setHistory] = useState<History<GraphDocument>>(() => initHistory(initialDocument));
  const document = history.present;
  // Resetting a document opens existing content; it must not look like the
  // user hand-added every node in it. This ref makes the post-render edit
  // classifier compare only actual editor transactions.
  const lastInstrumentedDocument = useRef(document);
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const edit = (change: (current: GraphDocument) => GraphDocument): void =>
    setHistory((current) => pushEdit(current, change));
  const editLive = (change: (current: GraphDocument) => GraphDocument): void =>
    setHistory((current) => pushLiveEdit(current, change));
  const commitEdit = (): void => setHistory((current) => commitPending(current));
  // What each plot measure was wired to at the last settle (`settlePlots`).
  // Undefined means "just opened": the next settle records the wiring and
  // redraws nothing. An undone or redone state counts as just opened too —
  // otherwise undoing a wire onto an old plot would leave `seen` holding the
  // rewired signature, and the restored plot would be re-inferred.
  const plotsSeen = useRef<Map<string, string> | undefined>(undefined);
  const undo = (): void => {
    plotsSeen.current = undefined;
    setHistory(undoHistory);
  };
  const redo = (): void => {
    plotsSeen.current = undefined;
    setHistory(redoHistory);
  };
  // The serialized text of the document the last time it was known to be
  // safe to walk away from — right after an explicit Save, or right after
  // loading something new (whatever just loaded is by definition not
  // unsaved yet). `undefined` while a restored autosave hasn't been saved
  // to a file at all, so it reads as dirty from the very first render
  // rather than only once it's edited again.
  const [savedSnapshot, setSavedSnapshot] = useState<string | undefined>(() =>
    restoredAutosave ? undefined : saveDocument(initialDocument),
  );
  // Serializing the whole document is not free, and this sat on every render
  // — a pan or a hover included. The document is immutable state, so its
  // identity changes exactly when its text can.
  // Bumped whenever the Recent list in localStorage changes, so the File menu
  // reads it only then (see `recentDocuments`).
  const [recentsVersion, setRecentsVersion] = useState(0);
  const rememberRecent = (recent: GraphDocument): void => {
    recordRecentDocument(recent);
    setRecentsVersion((version) => version + 1);
  };
  useEffect(() => {
    const changed = (event: StorageEvent): void => {
      if (event.key === null || event.key === RECENT_DOCUMENTS_KEY) setRecentsVersion((version) => version + 1);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  const isDirty = useMemo(
    () => savedSnapshot === undefined || saveDocument(document) !== savedSnapshot,
    [document, savedSnapshot],
  );
  // Loading a different document (open file, a sample) starts a fresh undo
  // history — there is nothing to gain from undoing back into a document
  // that is no longer open, same as most editors treat "open a file". It
  // also resets the dirty baseline (what just loaded is the new "saved"
  // state until it's edited again) and asks the canvas to re-fit: the
  // `fitView` prop on `<ReactFlow>` (`Canvas.tsx`) only ever fires once, on
  // mount, so swapping in a different document leaves whatever pan/zoom was
  // already on screen — opening a sample (or the tutorial) into a distant or
  // zoomed-in viewport can land on an empty patch of canvas with nothing
  // visible.
  const resetDocument = (next: GraphDocument): void => {
    lastInstrumentedDocument.current = next;
    plotsSeen.current = undefined;
    setHistory(initHistory(next));
    setSavedSnapshot(saveDocument(next));
    setCollapsedGroups(new Set());
    setCloudWorkspaceBinding(undefined);
  };
  const openExample = (id: string): void => {
    const sample = exampleDocument(id, catalogues, locale);
    if (sample === undefined) return;
    resetDocument(sample);
    analytics.track({ name: 'example_opened' });
    // This describes the document currently open; replacing avoids creating
    // browser-history entries whose URL changes on Back while the canvas does
    // not (the editor deliberately has no general-purpose router yet).
    window.history.replaceState({}, '', urlForExample(new URL(window.location.href), id));
  };
  useEffect(() => {
    const previous = lastInstrumentedDocument.current;
    lastInstrumentedDocument.current = document;
    for (const event of documentEvents(previous, document)) analytics.track(event);
  }, [document]);
  // Guards anything that calls `resetDocument` behind a confirmation once
  // there's something to lose — New, Open, a recent document, a sample, the
  // tutorial. Runs the action immediately when the graph is already clean.
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | undefined>(undefined);
  const guardDiscard = (action: () => void): void => {
    if (isDirty) setPendingDiscard(() => action);
    else action();
  };
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [hovered, setHovered] = useState<ReadonlySet<string>>(new Set());
  const [marqueeActive, setMarqueeActive] = useState(false);
  // Panel visibility is session-only: both panels start open on every load,
  // while their close buttons and the View menu make hiding them deliberate.
  const [showPalette, setShowPalette] = useState(true);
  const [showNotebook, setShowNotebook] = useState(true);
  const [showCanvasControls, setShowCanvasControlsState] = useState(loadCanvasControlsVisible);
  const [numberFormat, setNumberFormatState] = useState<NumberFormatSettings>(loadNumberFormatSettings);
  const [locale, setLocaleState] = useState<AppLocale>(loadAppLocale);
  const copy = ui(locale);
  const t = (english: string): string => phrase(locale, english);
  const [minimapVisible, setMinimapVisibleState] = useState<boolean>(loadMinimapVisible);
  const [snapToGrid, setSnapToGridState] = useState<boolean>(loadSnapToGrid);
  const [paletteAtBottom, setPaletteAtBottomState] = useState<boolean>(loadPaletteAtBottom);
  const [titleMathRendering, setTitleMathRenderingState] = useState<boolean>(loadTitleMathRendering);
  const [themePreference, setThemePreferenceState] =
    useState<ThemePreference>(loadThemePreference);
  const [contourPalette, setContourPaletteState] = useState<ContourPalette>(loadContourPalette);
  const [advancedNodesEnabled, setAdvancedNodesEnabledState] = useState<boolean>(loadAdvancedNodes);
  const [showSettings, setShowSettings] = useState(false);
  const [showConnectCloud, setShowConnectCloud] = useState(false);
  const [workspaceDialog, setWorkspaceDialog] = useState<'save' | 'open' | undefined>();
  // Parsed only when there is a Hub to resolve them against. Without this a
  // course link pasted into a cloud-free build would open, fail to fetch, and
  // report a network error rather than simply being inert.
  const [linkedPublication] = useState(() => (CLOUD_ENABLED ? publicationLinkFromUrl() : undefined));
  const [linkedStudentShare] = useState(() => (CLOUD_ENABLED ? studentShareLinkFromUrl() : undefined));
  const [showWorkspaceLibrary, setShowWorkspaceLibrary] = useState(false);
  const [hubWorkspace, setHubWorkspace] = useState<HubWorkspace | undefined>();
  const initialHubUrl = hubWorkspace?.hubUrl ?? rememberedHubUrl ?? cloudSources[0]?.hubUrl ?? '';
  const [workspaceAccessRevision, setWorkspaceAccessRevision] = useState(0);
  const workspaceAccesses = useMemo(loadWorkspaceAccesses, [workspaceAccessRevision]);

  useEffect(() => {
    window.document.title = `JoveWorks | ${document.title}`;
  }, [document.title]);
  // Only offers itself unprompted on the document it was actually written
  // for: a restored autosave is somebody's own graph, not the pad-pressure
  // sample the script's steps assume. Launching it from the Help menu still
  // works on any document — it loads the sample first (see `helpMenuItems`).
  //
  // Never auto-starts on a mobile-width viewport: `.desktop-editor` (and the
  // tour overlay inside it) is CSS-hidden there in favour of `MobileLanding`,
  // so a spotlighted target never actually lays out — its caption keeps
  // measuring a permanently zero-sized box and nudging itself against a
  // corner it can never reach. That's pure wasted work at best (a 100ms
  // polling interval — Tutorial.tsx's `frame` — running behind a page nobody
  // sees) and, before the correction loop's cap landed, was the concrete
  // cause of opening an example link on mobile going blank: an unbounded
  // `setState` loop with no error boundary to catch it took the whole React
  // root down, `MobileLanding` included.
  const isMobileViewport = window.matchMedia('(max-width: 899px)').matches;
  const [tutorial, setTutorial] = useState<{ readonly kind: 'introduction' } | { readonly kind: 'example'; readonly id: string } | undefined>(() =>
    isMobileViewport
      ? undefined
      : linkedExample === undefined
      ? (!restoredAutosave && !loadTutorialSeen() ? { kind: 'introduction' } : undefined)
      : { kind: 'example', id: linkedExample },
  );
  const [openMenu, setOpenMenu] = useState<
    | { readonly menu: 'file' | 'cloud' | 'edit' | 'view' | 'help'; readonly x: number; readonly y: number }
    | undefined
  >(undefined);
  // The cursor crossing the gap between a ribbon button and its dropdown
  // leaves both for a moment; closing on that instant (rather than on a
  // short delay) is the "I hate this in other GUIs" behaviour ROADMAP.md
  // flagged, so a pending close can be cancelled if the cursor lands back on
  // the button row or the dropdown before the delay elapses.
  const closeMenuTimeout = useRef<number | undefined>(undefined);
  const cancelMenuClose = (): void => {
    if (closeMenuTimeout.current !== undefined) {
      window.clearTimeout(closeMenuTimeout.current);
      closeMenuTimeout.current = undefined;
    }
  };
  const scheduleMenuClose = (): void => {
    cancelMenuClose();
    closeMenuTimeout.current = window.setTimeout(() => setOpenMenu(undefined), 300);
  };
  useEffect(() => cancelMenuClose, []);
  const [paletteWidth, resizePalette] = useResizableWidth(loadPaletteWidth(), 200, 480, 1, savePaletteWidth);
  const [paletteHeight, resizePaletteHeight] = useResizableWidth(
    loadPaletteHeight(),
    120,
    600,
    -1,
    savePaletteHeight,
    'y',
  );
  const [notebookWidth, resizeNotebook] = useResizableWidth(loadNotebookWidth(), 240, 800, -1, saveNotebookWidth);
  const [restoredAutosaveNoticeId] = useState(() =>
    restoredAutosave ? crypto.randomUUID() : undefined,
  );
  // Seeded like the restore notice, and for the same StrictMode reason; it is
  // not dismissed on a timer, since it reports work the student has to act on.
  const [notices, setNotices] = useState<readonly { readonly id: string; readonly message: string }[]>(() => [
    ...(restoredAutosaveNoticeId === undefined ? [] : [{ id: restoredAutosaveNoticeId, message: copy.restoredAutosave }]),
    ...(unreadableAutosave === undefined
      ? []
      : [{ id: crypto.randomUUID(), message: `${copy.unreadableAutosave} (${unreadableAutosave})` }]),
  ]);
  const dismissNotice = (id: string): void =>
    setNotices((current) => current.filter((notice) => notice.id !== id));

  /** A notice joins the stack rather than replacing it, and clears itself. */
  const pushNotice = (message: string): void => {
    const id = crypto.randomUUID();
    setNotices((current) => [...current, { id, message }]);
    window.setTimeout(() => dismissNotice(id), 6000);
  };

  const cloudKey = (source: HubCloud): string => `${source.hubUrl}\n${source.slug}`;
  const connectToCloud = async (hubAddress: string, slug: string, token: string): Promise<void> => {
    const source = await connectCloud(hubAddress, slug, token);
    rememberHubUrl(source.hubUrl);
    if (token.length > 0) cloudTokens.current.set(cloudKey(source), token);
    setCloudSources((current) => withCloudSource(current, source));
    pushNotice(`Connected to ${source.title}.`);
  };
  const refreshCloud = async (source: HubCloud): Promise<void> => {
    try {
      const refreshed = await connectCloud(source.hubUrl, source.slug, cloudTokens.current.get(cloudKey(source)));
      setCloudSources((current) => withCloudSource(current, refreshed));
      pushNotice(`Refreshed ${refreshed.title}.`);
    } catch (error) {
      pushNotice(`Could not refresh ${source.title}: ${messageOf(error)}`);
    }
  };
  const loadCloudCatalogues = async (source: HubCloud): Promise<void> => {
    try {
      const token = cloudTokens.current.get(cloudKey(source));
      const resolved = await resolveCloudCatalogues(source, source.catalogues ?? [], token);
      const loadedCatalogues = resolved.map((content) => loadCatalogue(JSON.stringify(content)));
      setCatalogues((current) => loadedCatalogues.reduce(withCatalogue, current));
      for (const catalogue of loadedCatalogues) cacheCatalogue(catalogue.id, saveCatalogue(catalogue));
      pushNotice(`Loaded ${loadedCatalogues.length} catalogue${loadedCatalogues.length === 1 ? '' : 's'} from ${source.title}.`);
    } catch (error) {
      pushNotice(`Could not load cloud catalogues: ${messageOf(error)}`);
    }
  };
  const openCloudPublication = async (source: HubCloud, publicationId: string, bindCloud = true): Promise<void> => {
    try {
      const token = cloudTokens.current.get(cloudKey(source));
      const publication = await loadHubPublication(source, publicationId, token);
      const resolved = await resolveCloudCatalogues(source, publication.catalogues, token);
      const loadedCatalogues = resolved.map((content) => loadCatalogue(JSON.stringify(content)));
      const loadedDocument = loadDocument(JSON.stringify(publication.document));
      rememberHubUrl(source.hubUrl);
      setCatalogues((current) => loadedCatalogues.reduce(withCatalogue, current));
      for (const catalogue of loadedCatalogues) cacheCatalogue(catalogue.id, saveCatalogue(catalogue));
      resetDocument(loadedDocument);
      if (bindCloud) setCloudWorkspaceBinding({ source, catalogues: publication.catalogues });
      rememberRecent(loadedDocument);
      clearAutosaveSnapshot();
      pushNotice(`Opened ${publication.title} from ${source.title}.`);
    } catch (error) {
      pushNotice(`Could not open cloud material: ${messageOf(error)}`);
    }
  };

  const saveNewHubWorkspace = async (hubAddress: string): Promise<void> => {
    const compiledNotebook = compileNotebook(documentRef.current, analyse(documentRef.current, catalogues), currentDisplay());
    if (compiledNotebookBytes(compiledNotebook) > 1_048_576) throw new Error('The compiled NodeBook is larger than the 1 MiB cloud limit. Reduce report data before saving.');
    const draft = {
      title: documentRef.current.title,
      document: documentRef.current,
      compiledNotebook,
      ...(cloudWorkspaceBinding === undefined ? {} : {
        cloudSlug: cloudWorkspaceBinding.source.slug,
        catalogues: cloudWorkspaceBinding.catalogues,
      }),
    };
    const created = await createWorkspace(hubAddress, draft);
    rememberHubUrl(created.workspace.hubUrl);
    saveWorkspaceEditToken(created.workspace.hubUrl, created.workspace.id, created.editToken);
    setWorkspaceAccessRevision((current) => current + 1);
    setHubWorkspace(created.workspace);
    const text = saveDocument(documentRef.current);
    rememberRecent(documentRef.current);
    clearAutosaveSnapshot();
    setSavedSnapshot(text);
    pushNotice(`Saved to cloud workspace ${created.workspace.id}. Share: ${new URL(`/w/${created.workspace.id}`, `${created.workspace.hubUrl}/`)}`);
  };

  const saveToHub = async (): Promise<void> => {
    if (hubWorkspace === undefined) throw new Error('Open or create a cloud workspace before saving.');
    const compiledNotebook = compileNotebook(documentRef.current, analyse(documentRef.current, catalogues), currentDisplay());
    if (compiledNotebookBytes(compiledNotebook) > 1_048_576) throw new Error('The compiled NodeBook is larger than the 1 MiB cloud limit. Reduce report data before saving.');
    const draft = {
      title: documentRef.current.title,
      document: documentRef.current,
      compiledNotebook,
      ...(cloudWorkspaceBinding === undefined ? {} : {
        cloudSlug: cloudWorkspaceBinding.source.slug,
        catalogues: cloudWorkspaceBinding.catalogues,
      }),
    };
    const token = loadWorkspaceEditToken(hubWorkspace.hubUrl, hubWorkspace.id);
    if (token === undefined) {
      throw new Error('This shared workspace is read-only in this browser. Choose “Save a copy to Cloud…” to make your own.');
    }
    const saved = await saveWorkspace(hubWorkspace, draft, token);
    setHubWorkspace(saved);
    const text = saveDocument(documentRef.current);
    rememberRecent(documentRef.current);
    clearAutosaveSnapshot();
    setSavedSnapshot(text);
    pushNotice(`Saved to cloud workspace ${saved.id}.`);
  };

  const openLoadedHubWorkspace = async (workspace: HubWorkspace): Promise<void> => {
    rememberHubUrl(workspace.hubUrl);
    let binding: { readonly source: HubCloud; readonly catalogues: readonly HubCatalogueRef[] } | undefined;
    if (workspace.cloudSlug !== undefined) {
      const existing = cloudSources.find((source) => source.hubUrl === workspace.hubUrl && source.slug === workspace.cloudSlug);
      const source = existing ?? await connectCloud(workspace.hubUrl, workspace.cloudSlug);
      if (existing === undefined) setCloudSources((current) => withCloudSource(current, source));
      const token = cloudTokens.current.get(cloudKey(source));
      const resolved = await resolveCloudCatalogues(source, workspace.catalogues, token);
      const loadedCatalogues = resolved.map((content) => loadCatalogue(JSON.stringify(content)));
      setCatalogues((current) => loadedCatalogues.reduce(withCatalogue, current));
      for (const catalogue of loadedCatalogues) cacheCatalogue(catalogue.id, saveCatalogue(catalogue));
      binding = { source, catalogues: workspace.catalogues };
    }
    setHubWorkspace(workspace);
    resetDocument(workspace.document);
    setCloudWorkspaceBinding(binding);
    rememberRecent(workspace.document);
    clearAutosaveSnapshot();
    pushNotice(`Opened ${workspace.title} from cloud workspace ${workspace.id}.`);
  };

  const openHubWorkspace = async (hubAddress: string, workspaceId: string): Promise<void> => {
    const token = loadWorkspaceEditToken(hubAddress.replace(/\/$/, ''), workspaceId.trim());
    if (token === undefined) throw new Error('This private workspace is not available in this browser.');
    await openLoadedHubWorkspace(await loadWorkspace(hubAddress, workspaceId.trim(), token));
  };

  useEffect(() => {
    if (linkedPublication === undefined) return;
    const source: HubCloud = { hubUrl: linkedPublication.hubUrl, slug: 'linked-publication', title: 'Linked material', publications: [], catalogues: [] };
    void openCloudPublication(source, linkedPublication.publicationId, false)
      .then(() => {
        const url = new URL(window.location.href);
        if (url.searchParams.has('publication')) {
          url.searchParams.delete('hub');
          url.searchParams.delete('publication');
          window.history.replaceState({}, '', url);
        }
      })
      .catch((error) => pushNotice(`Could not open linked cloud material: ${messageOf(error)}`));
  // The URL is read exactly once on boot. Re-running on editor state changes
  // would repeatedly replace a document the student has started to edit.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedPublication]);
  useEffect(() => {
    if (linkedStudentShare === undefined) return;
    void loadSharedWorkspace(linkedStudentShare.hubUrl, linkedStudentShare.shareId)
      .then(openLoadedHubWorkspace)
      .catch((error) => pushNotice(`Could not open linked student workspace: ${messageOf(error)}`));
  // A share link is consumed only at startup.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedStudentShare]);

  const deleteHubWorkspace = async (workspace: HubWorkspace): Promise<void> => {
    const token = loadWorkspaceEditToken(workspace.hubUrl, workspace.id);
    if (token === undefined) throw new Error('This browser does not own that workspace.');
    await deleteWorkspace(workspace, token);
    removeWorkspaceEditToken(workspace.hubUrl, workspace.id);
    setWorkspaceAccessRevision((current) => current + 1);
    if (hubWorkspace?.hubUrl === workspace.hubUrl && hubWorkspace.id === workspace.id) setHubWorkspace(undefined);
    pushNotice(`Deleted cloud workspace ${workspace.id}.`);
  };

  // A ref rather than a `document` dependency: restarting the interval on
  // every edit would autosave far more often than the interval implies, for
  // no benefit — the ref just needs to read whatever is current when the
  // timer (or unload) fires.
  const documentRef = useRef(document);
  documentRef.current = document;
  // Read the same way, and for the same reason, as `documentRef`.
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  useEffect(() => {
    // Only work that would actually be lost gets snapshotted. Writing
    // unconditionally meant the untouched startup document was saved on the
    // way out of a first visit, so the next load "restored" a session the
    // visitor never had — complete with the restore notice, and (because a
    // restored autosave suppresses it) without the introduction tour they
    // had still never seen. It also resurrected the slot that Save had just
    // cleared, on the way out of a document safely on disk.
    const snapshot = (leaving: boolean): void => {
      if (!isDirtyRef.current) return;
      saveAutosaveSnapshot(saveDocument(documentRef.current), leaving);
    };
    const tick = (): void => snapshot(false);
    // Marked as left, so a tab opened next may take the work over.
    const leave = (): void => snapshot(true);
    const interval = window.setInterval(tick, AUTOSAVE_INTERVAL_MS);
    window.addEventListener('beforeunload', leave);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('beforeunload', leave);
    };
  }, []);

  // The restore notice is seeded into state above rather than appended here:
  // StrictMode may remount the component in development, and an append-only
  // mount effect can otherwise create the same notice twice. This effect only
  // owns its auto-dismiss timer and cleans up StrictMode's first pass.
  useEffect(() => {
    if (restoredAutosaveNoticeId === undefined) return;
    const timeout = window.setTimeout(() => dismissNotice(restoredAutosaveNoticeId), 6000);
    return () => window.clearTimeout(timeout);
  }, [restoredAutosaveNoticeId]);

  const setNumberFormat = (next: NumberFormatSettings): void => {
    setNumberFormatState(next);
    saveNumberFormatSettings(next);
  };

  const setLocale = (next: AppLocale): void => {
    setLocaleState(next);
    saveAppLocale(next);
  };

  const setMinimapVisible = (next: boolean): void => {
    setMinimapVisibleState(next);
    saveMinimapVisible(next);
  };

  const setSnapToGrid = (next: boolean): void => {
    setSnapToGridState(next);
    saveSnapToGrid(next);
  };

  const setPaletteAtBottom = (next: boolean): void => {
    setPaletteAtBottomState(next);
    savePaletteAtBottom(next);
  };

  const setTitleMathRendering = (next: boolean): void => {
    setTitleMathRenderingState(next);
    saveTitleMathRendering(next);
  };

  const setThemePreference = (next: ThemePreference): void => {
    setThemePreferenceState(next);
    saveThemePreference(next);
  };

  const setContourPalette = (next: ContourPalette): void => {
    setContourPaletteState(next);
    saveContourPalette(next);
  };

  const setAdvancedNodesEnabled = (next: boolean): void => {
    setAdvancedNodesEnabledState(next);
    saveAdvancedNodes(next);
  };

  const setShowCanvasControls = (next: boolean): void => {
    setShowCanvasControlsState(next);
    saveCanvasControlsVisible(next);
  };

  // `system` defers entirely to the OS via the CSS media query in
  // styles.css; an explicit choice is the only thing that needs a DOM hook,
  // so `data-theme` is absent rather than set to 'system'.
  useEffect(() => {
    if (themePreference === 'system') delete window.document.documentElement.dataset.theme;
    else window.document.documentElement.dataset.theme = themePreference;
  }, [themePreference]);

  const settingsContext = useMemo(
    () => ({
      locale,
      setLocale,
      numberFormat,
      setNumberFormat,
      minimapVisible,
      setMinimapVisible,
      snapToGrid,
      setSnapToGrid,
      titleMathRendering,
      setTitleMathRendering,
      themePreference,
      setThemePreference,
      contourPalette,
      setContourPalette,
      advancedNodesEnabled,
      setAdvancedNodesEnabled,
    }),
    [locale, numberFormat, minimapVisible, snapToGrid, titleMathRendering, themePreference, contourPalette, advancedNodesEnabled],
  );

  const analysis = useMemo(() => analyse(document, catalogues), [document, catalogues]);

  // Plot inference needs evaluated values, so it runs after evaluation rather
  // than inside the connect reducer, and its result replaces the present
  // state instead of adding an undo step: it belongs to the edit that changed
  // the wiring. No `evaluation.document === document` guard — `analyse`
  // evaluates a fresh subgraph object, so that would never hold, and
  // `analysis` is a synchronous memo of `document` anyway. A second run sees
  // its own signatures and returns the same document, so this cannot loop.
  useEffect(() => {
    const evaluation = analysis.evaluation;
    if (evaluation === undefined) return;
    const settled = settlePlots(document, evaluation.outputs, axisNaturesOf(document), plotsSeen.current);
    plotsSeen.current = settled.seen;
    // Only onto the state that was settled: an edit queued meanwhile wins, and
    // is settled in turn once it has evaluated.
    if (settled.document !== document) {
      setHistory((current) => (current.present === document ? replacePresent(current, settled.document) : current));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `analysis` is derived from `document`
  }, [analysis]);

  // Resolved once for the whole app: the canvas typesets titles by the same
  // rule the NodeBook does, and every figure below `present/` reads its
  // drawing facts from here rather than from the document (ROADMAP item 38).
  const display = useMemo(
    () => notebookDisplayOf(document, { numberFormat, contourPalette, titleMathRendering, locale }),
    [document, numberFormat, contourPalette, titleMathRendering, locale],
  );
  // Saving reads `documentRef`, which can be a keystroke ahead of the
  // rendered `document`, so a publish resolves its own display rather than
  // shipping the one the last render happened to use.
  const currentDisplay = (): NotebookDisplay =>
    notebookDisplayOf(documentRef.current, { numberFormat, contourPalette, titleMathRendering, locale });

  const saveToFile = (): void => {
    const text = saveDocument(documentRef.current);
    saveTextFile(documentFileName(documentRef.current.title), text);
    rememberRecent(documentRef.current);
    clearAutosaveSnapshot();
    setSavedSnapshot(text);
    analytics.track({ name: 'document_saved' });
  };

  // The first global keyboard shortcut in the app — Backspace/Delete is
  // React Flow's own `deleteKeyCode`, kept out of text fields by
  // `fields.tsx`'s `stopPropagation`. The notebook's two textareas and this
  // title input don't do that, so the guard against firing mid-typing has to
  // check the event target itself rather than lean on that pattern.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      const isUndo = key === 'z' && !event.shiftKey;
      const isRedo = (key === 'z' && event.shiftKey) || key === 'y';
      const isSave = key === 's';
      if (!isUndo && !isRedo && !isSave) return;
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      if (isUndo) undo();
      else if (isRedo) redo();
      else saveToFile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, saveToFile]);

  const { playback: monteCarloPlayback, togglePlayback, stepPlayback, resetPlayback } =
    useMonteCarloPlayback(document);

  const toggleGroupCollapsed = useCallback((id: string): void => {
    const next = new Set(collapsedGroups);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsedGroups(next);
    const hidden = hiddenByCollapsedGroups(document, next);
    setSelected((current) =>
      new Set(
        [...current].filter((selectedId) => {
          if (hidden.has(selectedId)) return false;
          const edge = document.edges.find((candidate) => candidate.id === selectedId);
          return edge === undefined || !edgeTouchesHiddenNode(edge, hidden);
        }),
      ),
    );
  }, [collapsedGroups, document]);

  const context = useMemo(
    () => ({
      document,
      catalogues,
      userEquations,
      saveUserEquation: (label: string, expression: string) =>
        setUserEquations((current) => {
          const existing = current.find((equation) => equation.label === label);
          const saved = { id: existing?.id ?? equationId(label, current), label, expression };
          return existing === undefined
            ? [...current, saved]
            : current.map((equation) => (equation.id === existing.id ? saved : equation));
        }),
      removeUserEquation: (id: string) =>
        setUserEquations((current) => current.filter((equation) => equation.id !== id)),
      analysis,
      edit,
      editLive,
      commitEdit,
      expanded,
      toggleExpanded: (id: string) =>
        setExpanded((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
      }),
      collapsedGroups,
      toggleGroupCollapsed,
      selected,
      setSelected,
      hovered,
      setHovered,
      marqueeActive,
      setMarqueeActive,
      monteCarloPlayback,
      toggleMonteCarloPlayback: togglePlayback,
      stepMonteCarloPlayback: stepPlayback,
      resetMonteCarloPlayback: resetPlayback,
    }),
    [
      analysis,
      catalogues,
      document,
      userEquations,
      expanded,
      collapsedGroups,
      toggleGroupCollapsed,
      selected,
      hovered,
      marqueeActive,
      monteCarloPlayback,
      togglePlayback,
      stepPlayback,
      resetPlayback,
    ],
  );

  const beltAvailable = provides(catalogues, BELT_LAB_FORMULAS);
  const pressfitAvailable = provides(catalogues, PRESSFIT_LAB_FORMULAS);
  const cantileverAvailable = provides(catalogues, CANTILEVER_FORMULAS);
  const millingAvailable = provides(catalogues, MILLING_STUDY_FORMULAS);
  const depthOfFieldAvailable = provides(catalogues, DEPTH_OF_FIELD_FORMULAS);
  const apertureDecisionAvailable = provides(catalogues, APERTURE_DECISION_FORMULAS);

  const loadCatalogueFile = async (): Promise<void> => {
    const file = await openTextFile('application/json,.json,application/yaml,text/yaml,.yaml,.yml');
    if (file === undefined) return;
    try {
      const loaded = loadCatalogue(file.text, catalogueFormatFromFileName(file.name));
      setCatalogues((current) => withCatalogue(current, loaded));
      // Browser storage is an internal cache, not the author's source file.
      // Canonical JSON means startup never needs to remember its input syntax.
      cacheCatalogue(loaded.id, saveCatalogue(loaded));
      analytics.track({ name: 'catalogue_loaded' });
      pushNotice(
        `Loaded ${localize(loaded.name, locale)} — ${loaded.formulas.length} formulas` +
          (catalogueTables(loaded).length === 0 ? '.' : `, ${catalogueTables(loaded).length} tables.`),
      );
    } catch (error) {
      analytics.track({ name: 'catalogue_load_failed', props: { reason: 'invalid_file' } });
      pushNotice(`That file is not a catalogue: ${messageOf(error)}`);
    }
  };

  const importUserEquationFile = async (): Promise<void> => {
    const file = await openTextFile();
    if (file === undefined) return;
    try {
      const loaded = parseUserEquations(file.text);
      setUserEquations((current) => {
        const incoming = new Map(loaded.map((equation) => [equation.id, equation]));
        return [...current.filter((equation) => !incoming.has(equation.id)), ...loaded];
      });
      pushNotice(`Imported ${loaded.length} saved equation${loaded.length === 1 ? '' : 's'}.`);
    } catch (error) {
      pushNotice(`That file is not a user-equation library: ${messageOf(error)}`);
    }
  };

  const openDocumentFile = async (): Promise<void> => {
    const file = await openTextFile();
    if (file === undefined) return;
    try {
      const loaded = loadDocument(file.text);
      resetDocument(loaded);
      rememberRecent(loaded);
      clearAutosaveSnapshot();
    } catch (error) {
      analytics.track({ name: 'document_load_failed', props: { reason: 'invalid_file' } });
      pushNotice(`That file is not a graph: ${messageOf(error)}`);
    }
  };

  const newDocument = (): void => {
    resetDocument(emptyDocument('untitled', 'Untitled'));
    clearAutosaveSnapshot();
    analytics.track({ name: 'graph_created' });
  };

  const openRecentDocument = (recent: RecentDocument): void => {
    try {
      const loaded = loadDocument(recent.text);
      resetDocument(loaded);
      rememberRecent(loaded);
    } catch (error) {
      analytics.track({ name: 'document_load_failed', props: { reason: 'invalid_file' } });
      pushNotice(`Could not reopen "${recent.title}": ${messageOf(error)}`);
    }
  };

  // The notebook a student keeps working in (`model/jupyter.ts`). It reads the
  // rendered `document` rather than `documentRef`, because the analysis beside
  // it — the carried-over values — was computed from exactly that one.
  // One compilation, two files: a notebook, or the same cells as a plain script.
  type PythonFormat = 'jupyter' | 'python';
  const [pendingJupyter, setPendingJupyter] = useState<
    { readonly result: JupyterExport; readonly format: PythonFormat } | undefined
  >(undefined);
  const saveJupyter = (result: JupyterExport, format: PythonFormat): void => {
    if (format === 'jupyter') {
      saveTextFile(jupyterFileName(document.title), jupyterText(result.notebook), 'application/x-ipynb+json');
    } else {
      saveTextFile(pythonFileName(document.title), pythonText(result.notebook), 'text/x-python');
    }
    analytics.track({ name: format === 'jupyter' ? 'jupyter_exported' : 'python_exported' });
  };
  const exportJupyter = (format: PythonFormat): void => {
    const result = compileJupyter(document, analysis, { locale, generatedOn: new Date().toISOString().slice(0, 10) });
    // A PDF carries citations and numbers; this file carries the expressions
    // themselves, so a restricted catalogue is named before anything is written.
    if (result.restricted.length > 0) setPendingJupyter({ result, format });
    else saveJupyter(result, format);
  };

  const addSection = (): void => {
    const at = flow.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    edit((current) => groupIntoSection(current, selected, at));
  };

  const addGroup = (): void => {
    const at = flow.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    edit((current) => groupIntoGroup(current, selected, at));
  };

  const arrangeGraph = (): void => {
    edit((current) => autoArrange(current, measuredNodeSizes(flow)));
  };

  // Open/save belong in a conventional File/Edit/View/Help ribbon, top-left
  // — not wherever the individual actions used to live.
  // Recent holds up to eight whole documents, so it is read again only when
  // it can have changed: when this tab records one, or another tab does.
  const recentDocuments = useMemo(() => loadRecentDocuments(), [recentsVersion]);
  const fileMenuItems: readonly MenuItem[] = [
    { label: t('New'), onClick: () => guardDiscard(newDocument) },
    { label: t('Open…'), onClick: () => guardDiscard(() => void openDocumentFile()) },
    { label: t('Save'), onClick: saveToFile },
    {
      label: t('Export Jupyter notebook…'),
      disabled: analysis.resolution === undefined,
      onClick: () => exportJupyter('jupyter'),
    },
    {
      label: t('Export Python script…'),
      disabled: analysis.resolution === undefined,
      onClick: () => exportJupyter('python'),
    },
    { heading: t('Recent') },
    ...(recentDocuments.length === 0
      ? [{ label: t('No recent documents'), disabled: true, onClick: () => undefined }]
      : recentDocuments.map((recent) => ({
          label: recent.title,
          onClick: () => guardDiscard(() => openRecentDocument(recent)),
        }))),
    { heading: t('Catalogues') },
    { label: t('Load catalogue…'), onClick: () => void loadCatalogueFile() },
    { heading: t('User equations') },
    { label: t('Import equations…'), onClick: () => void importUserEquationFile() },
    {
      label: t('Export equations'),
      disabled: userEquations.length === 0,
      onClick: () => saveTextFile(userEquationsFileName, saveUserEquations(userEquations)),
    },
    { heading: t('Application') },
    { label: `${copy.settings}…`, onClick: () => setShowSettings(true) },
  ];

  const editMenuItems: readonly MenuItem[] = [
    { label: t('Group into new section'), onClick: addSection },
    { label: t('Group into new group'), onClick: addGroup },
    { label: t('Auto-arrange'), onClick: arrangeGraph },
    { label: t('Undo'), disabled: !canUndo, onClick: undo },
    { label: t('Redo'), disabled: !canRedo, onClick: redo },
  ];

  const cloudMenuItems: readonly MenuItem[] = [
    { label: t('Connect cloud…'), onClick: () => setShowConnectCloud(true) },
    { heading: t('Your cloud work') },
    { label: hubWorkspace === undefined ? t('Save to Cloud…') : t('Save to Cloud'), onClick: () => hubWorkspace === undefined ? setWorkspaceDialog('save') : void saveToHub().catch((error) => pushNotice(messageOf(error))) },
    { label: t('Save a copy to Cloud…'), onClick: () => setWorkspaceDialog('save') },
    { label: t('Open cloud workspace…'), onClick: () => guardDiscard(() => setWorkspaceDialog('open')) },
    { label: t('Manage cloud workspaces…'), onClick: () => setShowWorkspaceLibrary(true) },
    ...(cloudSources.length === 0
      ? [{ heading: t('No cloud connected') }]
      : cloudSources.flatMap((source) => [
          { heading: source.title },
          { label: t('Refresh cloud material'), onClick: () => void refreshCloud(source) },
          {
            label: t('Load cloud catalogues'),
            disabled: (source.catalogues?.length ?? 0) === 0,
            onClick: () => void loadCloudCatalogues(source),
          },
          { heading: t('Published material') },
          ...(source.publications.length === 0
            ? [{ label: t('No published material'), disabled: true, onClick: () => undefined }]
            : source.publications.map((publication) => ({
                label: publication.title,
                onClick: () => guardDiscard(() => void openCloudPublication(source, publication.id)),
              }))),
        ])),
  ];

  const viewMenuItems: readonly MenuItem[] = [
    { label: showPalette ? 'Hide palette' : 'Show palette', onClick: () => setShowPalette(!showPalette) },
    {
      label: t('Pin palette to bottom'),
      checked: paletteAtBottom,
      onClick: () => setPaletteAtBottom(!paletteAtBottom),
    },
    { label: showNotebook ? 'Hide notebook' : 'Show notebook', onClick: () => setShowNotebook(!showNotebook) },
    {
      label: t('Snap nodes to grid'),
      checked: snapToGrid,
      onClick: () => setSnapToGrid(!snapToGrid),
    },
    { heading: t('Theme') },
    {
      label: t('Light'),
      checked: themePreference === 'light',
      onClick: () => setThemePreference('light'),
    },
    {
      label: t('Dark'),
      checked: themePreference === 'dark',
      onClick: () => setThemePreference('dark'),
    },
    {
      label: t('System'),
      checked: themePreference === 'system',
      onClick: () => setThemePreference('system'),
    },
  ];

  // Every sample graph lives here rather than scattered under File — one
  // place a student (or a colleague seeing a demo) looks for "show me
  // something that already works".
  // An example whose catalogue is not loaded is left out of the menu rather
  // than greyed out: there is nothing a student could do from here to enable it.
  const exampleItem = (id: string, label: string, available = true): readonly MenuItem[] =>
    available
      ? [
          {
            label: t(label),
            onClick: () =>
              guardDiscard(() => {
                openExample(id);
                setShowNotebook(true);
                setTutorial({ kind: 'example', id });
              }),
          },
        ]
      : [];
  const photographyExamples = [
    ...exampleItem('depth-of-field', 'Depth of field — aperture and focal length', depthOfFieldAvailable),
    ...exampleItem('zoom-depth-of-field', 'Depth of field — a zoom lens wide open', depthOfFieldAvailable),
    ...exampleItem('aperture-decision', 'Choose an aperture — depth versus diffraction', apertureDecisionAvailable),
  ];

  const helpMenuItems: readonly MenuItem[] = [
    {
      label: t('Documentation'),
      onClick: () => {
        window.open(DOCS_HOME_URL, '_blank', 'noopener');
      },
    },
    {
      label: t('Take the tour'),
      onClick: () =>
        guardDiscard(() => {
          // The script's steps are written against the pad-pressure sample
          // specifically, so launching it loads that sample first — same as
          // any other item under Examples below, and just as destructive to
          // whatever is currently on the canvas. Its notebook step has
          // nothing to point at if the panel was hidden going in.
          openExample('pad-pressure');
          setShowNotebook(true);
          setTutorial({ kind: 'introduction' });
        }),
    },
    {
      label: t(showCanvasControls ? 'Hide canvas controls' : 'Show canvas controls'),
      onClick: () => setShowCanvasControls(!showCanvasControls),
    },
    { heading: t('Examples') },
    ...exampleItem('platform-footprint', 'Choose a safe platform size'),
    ...exampleItem('pad-pressure', 'Pad pressure sweep'),
    ...exampleItem('monte-carlo-clearance', 'Clearance-fit stack-up'),
    ...exampleItem('reliability-load-strength', 'Load against strength'),
    ...exampleItem('belt-lab', 'Belt lab', beltAvailable),
    ...exampleItem('pressfit-lab', 'Cylindrical press-fit lab', pressfitAvailable),
    ...exampleItem('cantilever-hollow-sections', 'Cantilever — hollow sections', cantileverAvailable),
    ...exampleItem('milling-power-envelope', 'Pocket milling — power envelope', millingAvailable),
    // Every domain's samples whose formulas are loaded, under their own names —
    // among the general examples, before the Photography section's heading,
    // which would otherwise claim them.
    ...availableDomainSamples(catalogues).flatMap((sample) => exampleItem(sample.id, sampleMenuLabel(sample, locale))),
    ...(photographyExamples.length === 0 ? [] : [{ heading: t('Photography') }, ...photographyExamples]),
  ];

  const menuItemsFor = (menu: 'file' | 'cloud' | 'edit' | 'view' | 'help'): readonly MenuItem[] =>
    menu === 'file'
      ? fileMenuItems
      : menu === 'cloud'
        ? cloudMenuItems
        : menu === 'edit'
          ? editMenuItems
          : menu === 'view'
            ? viewMenuItems
            : helpMenuItems;

  const menuButton = (menu: 'file' | 'cloud' | 'edit' | 'view' | 'help', label: string): ReactElement => (
    <button
      type="button"
      className={`menu-button${openMenu?.menu === menu ? ' open' : ''}`}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        setOpenMenu((current) =>
          current?.menu === menu ? undefined : { menu, x: rect.left, y: rect.bottom },
        );
      }}
      onMouseEnter={(event) => {
        cancelMenuClose();
        // Once one ribbon menu is open, hovering another button switches
        // straight to it — the conventional ribbon behaviour — without
        // waiting for a click.
        if (openMenu !== undefined && openMenu.menu !== menu) {
          const rect = event.currentTarget.getBoundingClientRect();
          setOpenMenu({ menu, x: rect.left, y: rect.bottom });
        }
      }}
    >
      {label}
    </button>
  );

  const localVersionSuffix = window.location.hostname === 'localhost' ? ' (local)' : '';

  return (
    <SettingsContext.Provider value={settingsContext}>
      <DisplayProvider value={display}>
      <GraphContext.Provider value={context}>
        {/* Right-click opens an app menu wherever one is wired up (Canvas,
            Notebook); everywhere else it should do nothing rather than fall
            through to the browser's own menu, which offers nothing useful over
            a canvas. */}
        <div className="app" onContextMenu={(event) => event.preventDefault()}>
          <header className="menubar" onMouseEnter={cancelMenuClose} onMouseLeave={scheduleMenuClose}>
            {menuButton('file', 'File')}
            {CLOUD_ENABLED ? menuButton('cloud', 'Cloud') : null}
            {menuButton('edit', 'Edit')}
            {menuButton('view', 'View')}
            {menuButton('help', 'Help')}

            <div className="menubar-meta">
              <span className="menubar-product">JoveWorks</span>

              {/* v0.x is unstable by semver convention — the badge names that
                  explicitly rather than relying on a reader knowing the
                  convention, and drops away on its own once a 1.0 ships.
                  The channel word is here too: nightly and stable are built
                  from the same version number but live on different origins
                  (separate localStorage, separate bugs), so a report of just
                  "v0.21.0" is ambiguous and "nightly v0.21.0" is not. */}
              <a
                className={`menubar-version${__APP_VERSION__.startsWith('0.') ? ' prerelease' : ''}`}
                href={`https://github.com/JoveWorks/joveworks/releases/tag/v${__APP_VERSION__}`}
                target="_blank"
                rel="noopener"
                title={`View the JoveWorks v${__APP_VERSION__} release on GitHub${localVersionSuffix}`}
              >
                {__APP_VERSION__.startsWith('0.') ? 'beta · ' : ''}{t(__APP_CHANNEL__)} v{__APP_VERSION__}
                {localVersionSuffix}
              </a>

              {/* Students are the target audience and mostly don't know what a
                  GitHub issue is, so the guidance spells out email as the first
                  option rather than assuming familiarity with issue trackers. */}
              <span className="menubar-feedback">
                Feedback:{' '}
                <a href="mailto:thomas.van.riel@gmail.com?subject=JoveWorks%20feedback">
                  email
                </a>{' '}
                or{' '}
                <a
                  href="https://github.com/JoveWorks/joveworks/issues/new"
                  target="_blank"
                  rel="noopener"
                >
                  open an issue
                </a>
              </span>

              <a
                className="menubar-github"
                href="https://github.com/JoveWorks/joveworks"
                target="_blank"
                rel="noopener"
                aria-label="JoveWorks repository on GitHub"
                title="View the JoveWorks repository on GitHub"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M12 .7a11.5 11.5 0 0 0-3.64 22.41c.58.11.79-.25.79-.56v-2.24c-3.22.7-3.9-1.37-3.9-1.37-.52-1.34-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.57-.29-5.27-1.28-5.27-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.47.11-3.05 0 0 .97-.31 3.16 1.18A10.98 10.98 0 0 1 12 6.17c.98 0 1.95.13 2.87.39 2.19-1.49 3.15-1.18 3.15-1.18.63 1.58.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.71 5.38-5.29 5.67.42.36.79 1.07.79 2.16v3.2c0 .31.21.68.8.56A11.5 11.5 0 0 0 12 .7Z"
                  />
                </svg>
              </a>
            </div>
          </header>
          {openMenu === undefined ? null : (
            <ContextMenu
              x={openMenu.x}
              y={openMenu.y}
              items={menuItemsFor(openMenu.menu)}
              onClose={() => setOpenMenu(undefined)}
              onMouseEnter={cancelMenuClose}
              onMouseLeave={scheduleMenuClose}
            />
          )}
          {/* Unreachable without the Cloud menu, but gated explicitly so a
              future entry point can't quietly reintroduce a Hub dialog into a
              build that has no Hub. */}
          {!CLOUD_ENABLED ? null : (
          <>
          {showConnectCloud ? <ConnectCloudDialog initialHubUrl={initialHubUrl} onConnect={connectToCloud} onDiscover={discoverClouds} onClose={() => setShowConnectCloud(false)} /> : null}
          {workspaceDialog === 'save' ? (
            <WorkspaceDialog
              kind="save"
              initialHubUrl={initialHubUrl}
              onSubmit={saveNewHubWorkspace}
              onClose={() => setWorkspaceDialog(undefined)}
            />
          ) : null}
          {workspaceDialog === 'open' ? (
            <WorkspaceDialog
              kind="open"
              initialHubUrl={initialHubUrl}
              onSubmit={openHubWorkspace}
              onClose={() => setWorkspaceDialog(undefined)}
            />
          ) : null}
          {showWorkspaceLibrary ? (
            <WorkspaceLibraryDialog
              accesses={workspaceAccesses}
              onOpen={(workspace) => {
                setShowWorkspaceLibrary(false);
                guardDiscard(() => void openLoadedHubWorkspace(workspace).catch((error) => pushNotice(`Could not open cloud workspace: ${messageOf(error)}`)));
              }}
              onDelete={deleteHubWorkspace}
              onClose={() => setShowWorkspaceLibrary(false)}
            />
          ) : null}
          </>
          )}

          <main className={paletteAtBottom ? 'palette-bottom' : undefined}>
            {/* Overlays the workspace instead of sitting in normal flow, so
                showing or dismissing one does not shift the canvas. Stacks rather
                than replacing, and each clears itself after a delay. */}
            {notices.length === 0 ? null : (
              <div className="notices">
                {notices.map((notice) => (
                  <div key={notice.id} className="notice" role="status">
                    {notice.message}
                    <button type="button" onClick={() => dismissNotice(notice.id)}>
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            {!paletteAtBottom && showPalette ? (
              <>
                <aside className="left" style={{ width: paletteWidth, flexBasis: paletteWidth }}>
                  <Palette onClose={() => setShowPalette(false)} />
                </aside>
                <div className="resize-handle" onMouseDown={resizePalette} />
              </>
            ) : null}

            <div className="canvas-row">
              <Canvas controlsVisible={showCanvasControls} tutorialActive={tutorial !== undefined} />

              {showNotebook ? (
                <>
                  <div className="resize-handle" onMouseDown={resizeNotebook} />
                  <aside
                    className="right"
                    data-tour="notebook"
                    style={{ width: notebookWidth, flexBasis: notebookWidth }}
                  >
                    <Notebook onClose={() => setShowNotebook(false)} />
                  </aside>
                </>
              ) : null}
            </div>

            {paletteAtBottom && showPalette ? (
              <>
                <div className="resize-handle resize-handle-y" onMouseDown={resizePaletteHeight} />
                <aside className="bottom" style={{ height: paletteHeight, flexBasis: paletteHeight }}>
                  <Palette onClose={() => setShowPalette(false)} />
                </aside>
              </>
            ) : null}
          </main>

          {showSettings ? (
            <SettingsDialog
              locale={locale}
              onLocaleChange={setLocale}
              settings={numberFormat}
              onChange={setNumberFormat}
              minimapVisible={minimapVisible}
              onMinimapVisibleChange={setMinimapVisible}
              titleMathRendering={titleMathRendering}
              onTitleMathRenderingChange={setTitleMathRendering}
              contourPalette={contourPalette}
              onContourPaletteChange={setContourPalette}
              advancedNodesEnabled={advancedNodesEnabled}
              onAdvancedNodesEnabledChange={setAdvancedNodesEnabled}
              onClose={() => setShowSettings(false)}
            />
          ) : null}

          <Tutorial
            active={tutorial !== undefined}
            steps={tutorial?.kind === 'example' ? exampleTutorialSteps(tutorial.id, domainSample(tutorial.id)?.tour) : TUTORIAL_STEPS}
            closeLabel={tutorial?.kind === 'example' ? 'Close tutorial' : 'Skip'}
            rememberSeen={tutorial?.kind === 'introduction'}
            onClose={() => setTutorial(undefined)}
            expanded={expanded}
            setExpanded={setExpanded}
          />

          {pendingDiscard === undefined ? null : (
            <ConfirmDialog
              message="Discard the current graph? Unsaved changes will be lost."
              onConfirm={() => {
                const action = pendingDiscard;
                setPendingDiscard(undefined);
                action();
              }}
              onCancel={() => setPendingDiscard(undefined)}
            />
          )}
          {pendingJupyter === undefined ? null : (
            <ConfirmDialog
              message={`${t('This file will contain formula expressions from a restricted catalogue:')} ${pendingJupyter.result.restricted.join(', ')}. ${t('It is for your own study only and may never be distributed or shared. Hand in the NodeBook PDF, not this file.')}`}
              confirmLabel={t('Export')}
              onConfirm={() => {
                const { result, format } = pendingJupyter;
                setPendingJupyter(undefined);
                saveJupyter(result, format);
              }}
              onCancel={() => setPendingJupyter(undefined)}
            />
          )}
        </div>
      </GraphContext.Provider>
      </DisplayProvider>
    </SettingsContext.Provider>
  );
}
