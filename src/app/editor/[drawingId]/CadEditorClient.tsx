"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  BookOpen,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Frame,
  History,
  ImagePlus,
  Lock,
  Maximize,
  Maximize2,
  MessageSquare,
  Minimize,
  MoreHorizontal,
  PanelRightClose,
  PanelRightOpen,
  Printer,
  QrCode,
  Settings,
  Share2,
  Unlock,
  Users,
  X,
} from "lucide-react";
import {
  useAppPreferences,
  type UserDeviceSettingsMatrix,
} from "@/components/AppPreferencesProvider";
import { EditorWideSideAdColumn } from "@/components/AdSlot";
import { CadCategoryToolbar } from "@/components/CadCategoryToolbar";
import { CadRadialMenuOverlay } from "@/components/CadRadialMenuOverlay";
import { CursorDynamicInputOverlay } from "@/components/CursorDynamicInputOverlay";
import {
  FloatingTextEditorOverlay,
  type InlineTextEditSession,
} from "@/components/FloatingTextEditorOverlay";
import { DrawingRevisionsModal } from "@/components/DrawingRevisionsModal";
import { computeClampedCursorOverlayPosition } from "@/lib/cad/cursor-overlay";
import {
  CommentsListDrawer,
  EditorJwwExportDialog,
  InEditorDrawingSwitcher,
  NewPinCommentDialog,
  UnsavedSwitchConfirmDialog,
  type DrawingCommentItem,
  type DrawingCommentStatus,
  type SwitcherDataPayload,
} from "@/components/EditorCommentsAndModals";
import { analyzePaperAndScale } from "@/lib/cad/paper-scale-calc";
import {
  CAD_TOOL_DEFINITIONS,
  resolveCommandAlias,
  resolveToolStatusGuide,
  type CadTool,
} from "@/lib/cad/tools-catalog";
import {
  applyDynamicFrameMetadata,
  formatCadDateYmd,
  getPaperSheetMm,
  resolveEffectiveDrawingTitle,
  type CadDocument,
  type CadEntity,
  type CadLayer,
  type LineEntity,
  type LineStyle,
  type PaperOrientation,
  type PaperSize,
  type Point2D,
  type PolygonRadiusMode,
  type PrintColorMode,
  type PrintConfig,
  type QrEmbedPlacement,
  type TextAlignH,
  type TextAlignV,
  type TextEntity,
  type TextFontFamily,
} from "@/lib/cad/types";
import {
  RADIAL_MENU_CANCEL_RADIUS_PX,
  RADIAL_MENU_TRIGGER_PX,
  RIGHT_DRAG_COOLDOWN_MS,
  beginRightDragSession,
  createIdleRightDragSession,
  finishRightDragSession,
  isRightDragBlocked,
  isRightDragSessionActive,
  updateRightDragSession,
  type RadialMenuActionId,
  type RightDragMenuSession,
} from "@/lib/cad/radial-menu";
import { PRINT_COLOR_MODE_OPTIONS } from "@/lib/cad/print-color";
import {
  drawPrintSheetBottomRightQr,
  exportCadDocumentToPdf,
  openBrowserPrintDialog,
} from "@/lib/cad/pdf-print";
import {
  applyOrthoLock,
  computePolarDeg,
  detectLayerInterferences,
  dist2D,
  findBestSnapPoint,
  findEndpointOrIntersectionSnap,
  getEntityBoundingBox,
  pickEntityFromIndex,
  pointFromPolarDeg,
  rotateEntity,
  scaleEntityAround,
  selectEntitiesByMarquee,
  translateEntity,
  type SnapCandidate,
} from "@/lib/cad/geometry";
import { CadSpatialIndex } from "@/lib/cad/spatial-index";
import {
  alignEntities,
  applyChamferBetweenLines,
  applyFilletBetweenLines,
  applyWallEnvelopeClean,
  computeArcStartCenterEnd,
  computeArcStartEndRadius,
  computeArcThreePoints,
  computeCircleTangentTangentRadius,
  computeCircleThreePoints,
  computeCircleThreeTangents,
  computeCircleTwoPoints,
  computeRotatedRectPoints,
  createOffsetEntity,
  createPolarArray,
  createRectangularArray,
  explodeEntities,
  extendLineEntityAtClick,
  joinEntitiesToPolylines,
  mirrorEntityAcrossAxis,
  trimLineEntityAtClick,
  type ArcSubMode,
  type ArraySubMode,
  type CircleSubMode,
  type RectSubMode,
} from "@/lib/cad/operations";
import {
  computeDrawingContentBounds,
  computeDynamicZoomLimits,
  computeFitViewport,
  getTitleFrameWorldRect,
  hitTestMeasurePinScreen,
  hitTestTeardropPinScreen,
  renderCadBaseScene,
  renderCadOverlayScene,
  renderCadScene,
  screenToWorld,
  worldToScreen,
  type CommentDisplayMode,
  type OverlayCommentItem,
  type ViewportTransform,
} from "@/lib/cad/renderer";

const EDITOR_CARRYOVER_STORAGE_KEY = "fitcad_editor_carryover_v1";

export function CadEditorClient({
  drawingId,
  tenantPlanType = "PERSONAL_FREE",
  imageInsertAllowed = false,
  showsAds = true,
  currentProject = {
    id: "work",
    name: "作業用",
    isDefaultWork: true,
    isExternallyManaged: false,
  },
  ownershipKind = "OWNER",
  initialFocusCommentId,
  canEditCad = true,
  canComment = true,
  initialIsProtected = false,
  initialDeviceSettings,
  currentUserId = "",
  userOutputDefaults = { paperSize: "A3", scale: "1:100" },
  initialTitle,
  initialDrawingTitle = "",
  initialDrawingNumber,
  initialDocument,
  initialComments = [],
  switcherData = { projects: [], folders: [], drawings: [] },
  liveDynamicMeta,
}: {
  drawingId: string;
  tenantPlanType?: string;
  imageInsertAllowed?: boolean;
  showsAds?: boolean;
  currentProject?: {
    id: string;
    name: string;
    isDefaultWork: boolean;
    isExternallyManaged: boolean;
  };
  ownershipKind?: "OWNER" | "REFERENCE" | "SYNCED" | "DUPLICATED";
  initialFocusCommentId?: string;
  canEditCad?: boolean;
  canComment?: boolean;
  initialIsProtected?: boolean;
  canToggleProtect?: boolean;
  initialDeviceSettings?: UserDeviceSettingsMatrix;
  currentUserId?: string;
  initialShowGrid?: boolean;
  userOutputDefaults?: {
    paperSize: PaperSize;
    scale: string;
  };
  initialTitle: string;
  initialDrawingTitle?: string;
  initialDrawingNumber: string;
  initialRevisionNo?: number;
  initialDocument: CadDocument;
  initialComments?: DrawingCommentItem[];
  switcherData?: SwitcherDataPayload;
  liveDynamicMeta: {
    companyName: string;
    authorName: string;
    projectName: string;
    updatedDate: string;
  };
}) {
  const {
    t,
    resolvedDark,
    inputMode,
    showGrid,
    shortcutsEnabled,
    showUndoRedoButtons,
    lineWidthMode,
    editorLayout,
    setEditorLayout,
    operationMode,
    setOperationMode,
    setDeviceSettings,
  } = useAppPreferences();
  const isJwwStyle = operationMode === "jww_style";
  const [showLayoutSettingsPopover, setShowLayoutSettingsPopover] = useState(false);
  const [jwwScaleFactor, setJwwScaleFactor] = useState("1");
  const [jwwAngleDeg, setJwwAngleDeg] = useState("0");

  useEffect(() => {
    if (initialDeviceSettings) {
      setDeviceSettings(initialDeviceSettings);
    }
  }, [initialDeviceSettings, setDeviceSettings]);

  const router = useRouter();

  const editorRootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeContainerRef = useRef<HTMLDivElement | null>(null);
  const coordDisplayRef = useRef<HTMLSpanElement | null>(null);
  const dynHudRef = useRef<HTMLDivElement | null>(null);
  const initialFitDoneRef = useRef(false);
  const canvasPixelSizeRef = useRef<{ w: number; h: number; dpr: number }>({
    w: 0,
    h: 0,
    dpr: 0,
  });
  const baseRenderRafRef = useRef<number | null>(null);
  const overlayRafRef = useRef<number | null>(null);
  const resizeRafRef = useRef<number | null>(null);
  const baseRenderCountRef = useRef(0);
  const overlayRenderCountRef = useRef(0);
  const reactRenderCountRef = useRef(0);
  const lastTouchTimestampRef = useRef(0);
  const [resizeTick, setResizeTick] = useState(0);
  const [canvasCssSize, setCanvasCssSize] = useState<{ w: number; h: number }>({
    w: 960,
    h: 640,
  });

  // Track committed React render count for diagnostics without mutating refs during render
  useEffect(() => {
    reactRenderCountRef.current += 1;
    if (editorRootRef.current) {
      editorRootRef.current.dataset.reactRenders = String(
        reactRenderCountRef.current
      );
    }
  });

  // Document & Undo/Redo History
  const [doc, setDoc] = useState<CadDocument>(initialDocument);
  const [undoStack, setUndoStack] = useState<CadDocument[]>([]);
  const [redoStack, setRedoStack] = useState<CadDocument[]>([]);
  const [title] = useState(initialTitle);
  const [drawingTitle, setDrawingTitle] = useState(initialDrawingTitle);
  const [drawingNumber] = useState(initialDrawingNumber);
  const [savedDrawingTitle, setSavedDrawingTitle] =
    useState(initialDrawingTitle);
  const isProtected = initialIsProtected;
  const canEditDrawing = canEditCad && !isProtected;
  const [currentUpdatedDate, setCurrentUpdatedDate] = useState(
    liveDynamicMeta.updatedDate
  );

  // Edit / View Mode (PC default: "edit", Tablet/Smartphone default: "view"; locked to "view" if !canEditDrawing)
  const [editorMode, setEditorMode] = useState<"edit" | "view">(
    canEditDrawing ? "edit" : "view"
  );
  const isViewMode = editorMode === "view" || !canEditDrawing;

  // Pinned Comments & List Drawer state (separated from CAD entities, JWW/DXF, and default Print/PDF)
  const [comments, setComments] =
    useState<DrawingCommentItem[]>(initialComments);
  const [commentsPanelOpen, setCommentsPanelOpen] = useState(
    Boolean(initialFocusCommentId)
  );
  const [commentFilterMode, setCommentFilterMode] = useState<
    "all" | DrawingCommentStatus
  >("all");
  const [activeCommentId, setActiveCommentId] = useState<string | null>(
    initialFocusCommentId || null
  );
  const [commentDisplayMode, setCommentDisplayMode] =
    useState<CommentDisplayMode>(initialFocusCommentId ? "balloons" : "pins");
  const hoveredCommentIdRef = useRef<string | null>(null);
  const draggingPinRef = useRef<{
    id: string;
    pinNo: number;
    startClientX: number;
    startClientY: number;
    origWorldX: number;
    origWorldY: number;
    worldX: number;
    worldY: number;
    moved: boolean;
  } | null>(null);
  const focusCommentAppliedRef = useRef(false);
  const [pinAddMode, setPinAddMode] = useState(false);
  const [pendingPinPoint, setPendingPinPoint] = useState<Point2D | null>(null);
  const [pinCreateBusy, setPinCreateBusy] = useState(false);

  // In-Editor Drawing Switcher & Unsaved Changes 3-Way Confirmation Dialog
  const [pendingSwitchDrawingId, setPendingSwitchDrawingId] = useState<
    string | null
  >(null);
  const [showJwwExportModal, setShowJwwExportModal] = useState(false);

  const openCommentsCount = useMemo(
    () => comments.filter((c) => c.status !== "RESOLVED").length,
    [comments]
  );

  const overlayComments = useMemo<OverlayCommentItem[]>(() => {
    const filtered =
      commentFilterMode === "all"
        ? comments
        : comments.filter((c) => c.status === commentFilterMode);
    return filtered.map((c) => ({
      id: c.id,
      pinNo: c.pinNo,
      worldX: c.worldX,
      worldY: c.worldY,
      body: c.body,
      status: c.status,
      authorName: c.authorName,
      replyCount: c.replies.length,
    }));
  }, [comments, commentFilterMode]);

  const isDirty = useMemo(
    () =>
      canEditDrawing &&
      (undoStack.length > 0 ||
        drawingTitle.trim() !== savedDrawingTitle.trim()),
    [canEditDrawing, undoStack.length, drawingTitle, savedDrawingTitle]
  );

  // Right Panel is COLLAPSED by default to maximize drawing area; opens on demand as slide-in drawer
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // PC / Tablet Mode Separation (Configured in /settings Personal Profile; auto-detect only treats true touch-primary coarse+no-hover devices as tablet)
  const [detectedTouch, setDetectedTouch] = useState(false);
  const effectiveMode: "pc" | "tablet" =
    inputMode === "auto"
      ? detectedTouch
        ? "tablet"
        : "pc"
      : inputMode;

  // Shortcut master toggle lives in /settings (per-device localStorage); auto-suspends when input focused
  const [isInputFocused, setIsInputFocused] = useState(false);

  // Viewport & Active Tool
  const [vp, setVp] = useState<ViewportTransform>({
    panX: 280,
    panY: 540,
    zoom: 0.065,
  });
  const [tool, setTool] = useState<CadTool>("select");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [orthoToggle, setOrthoToggle] = useState(false);

  // Interactive drafting state (high-frequency pointer/snap data stored in refs to avoid React re-renders on pointermove)
  const [draftPoints, setDraftPoints] = useState<Point2D[]>([]);
  const cursorWorldRef = useRef<Point2D>({ x: 0, y: 0 });
  const rawCursorWorldRef = useRef<Point2D>({ x: 0, y: 0 });
  const cursorScreenRef = useRef<Point2D>({ x: 0, y: 0 });
  const activeSnapRef = useRef<SnapCandidate | null>(null);
  const lastMoveMsRef = useRef(0);
  const [filletFirstLineId, setFilletFirstLineId] = useState<string | null>(
    null
  );
  const [filletFirstPickPt, setFilletFirstPickPt] = useState<Point2D | null>(
    null
  );
  const [chamferFirstPick, setChamferFirstPick] = useState<{
    id: string;
    pt: Point2D;
  } | null>(null);
  const [tangentPicks, setTangentPicks] = useState<
    Array<{ id: string; pt: Point2D }>
  >([]);
  const [offsetSourceId, setOffsetSourceId] = useState<string | null>(null);
  const [measurePts, setMeasurePts] = useState<Point2D[]>([]);
  const measurePtsRef = useRef<Point2D[]>([]);
  const draggingMeasureIdxRef = useRef<0 | 1 | null>(null);
  const rightDragMenuRef = useRef<RightDragMenuSession>(
    createIdleRightDragSession()
  );
  const lastRadialCloseTsRef = useRef<number>(0);
  const lastRadialActionCloseTsRef = useRef<number>(0);
  const [radialMenuState, setRadialMenuState] = useState<{
    origin: Point2D;
    cursor: Point2D;
  } | null>(null);
  const bothBtnDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    startZoom: number;
    startWorldX: number;
    startWorldY: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    startZoom: 1,
    startWorldX: 0,
    startWorldY: 0,
    moved: false,
  });
  useEffect(() => {
    measurePtsRef.current = measurePts;
  }, [measurePts]);

  // Dynamic Input (Real-time Distance mm & Angle deg near rubber-band + Tab switching/locking)
  const [dynActiveField, setDynActiveField] = useState<"distance" | "angle">(
    "distance"
  );
  const [dynDistText, setDynDistText] = useState("");
  const [dynDistLocked, setDynDistLocked] = useState(false);
  const [dynAngleText, setDynAngleText] = useState("");
  const [dynAngleLocked, setDynAngleLocked] = useState(false);
  const dynDistInputRef = useRef<HTMLInputElement | null>(null);
  const dynAngleInputRef = useRef<HTMLInputElement | null>(null);

  // Command Alias Bar & Last Executed Tool State (Auto-returns to Select after each completed operation; Enter/Space repeats lastTool)
  const [commandInput, setCommandInput] = useState("");
  const commandInputRef = useRef<HTMLInputElement | null>(null);
  const [lastTool, setLastTool] = useState<
    Exclude<CadTool, "select" | "pasteBase"> | null
  >(null);

  // Window Selection (Left->Right, Blue Solid) & Crossing Selection (Right->Left, Green Dashed) — pure ref, zero React re-renders during drag
  const marqueeRef = useRef<{
    active: boolean;
    startScreen: Point2D;
    currentScreen: Point2D;
    shiftKey: boolean;
  }>({
    active: false,
    startScreen: { x: 0, y: 0 },
    currentScreen: { x: 0, y: 0 },
    shiftKey: false,
  });

  // Tool parameters & sub-modes
  const [numericBuffer, setNumericBuffer] = useState("");
  const [offsetDistMm, setOffsetDistMm] = useState(150);
  const [offsetDistText, setOffsetDistText] = useState("150");
  const offsetHudRef = useRef<HTMLDivElement | null>(null);
  const offsetInputRef = useRef<HTMLInputElement | null>(null);
  const [filletRadiusMm, setFilletRadiusMm] = useState(200);
  const [chamferDistAMm, setChamferDistAMm] = useState(100);
  const [chamferDistBMm, setChamferDistBMm] = useState(100);
  const [circleMode, setCircleMode] = useState<CircleSubMode>("center_radius");
  const [ttrRadiusMm, setTtrRadiusMm] = useState(300);
  const [arcMode, setArcMode] = useState<ArcSubMode>("three_point");
  const [arcRadiusMm, setArcRadiusMm] = useState(600);
  const [rectMode, setRectMode] = useState<RectSubMode>("two_point");
  const [polygonSides, setPolygonSides] = useState(6);
  const [polygonMode, setPolygonMode] =
    useState<PolygonRadiusMode>("circumscribed");
  const [mirrorKeepSource, setMirrorKeepSource] = useState(true);
  const [arrayMode, setArrayMode] = useState<ArraySubMode>("rectangular");
  const [arrayRows, setArrayRows] = useState(2);
  const [arrayCols, setArrayCols] = useState(3);
  const [arrayRowSpacingMm, setArrayRowSpacingMm] = useState(1000);
  const [arrayColSpacingMm, setArrayColSpacingMm] = useState(1000);
  const [arrayPolarCount, setArrayPolarCount] = useState(6);
  const [arrayPolarAngleDeg, setArrayPolarAngleDeg] = useState(360);
  const [arrayPolarRotate, setArrayPolarRotate] = useState(true);
  const [axisLabelInput, setAxisLabelInput] = useState("X3");
  const [dimMode, setDimMode] = useState<"aligned" | "horizontal" | "vertical">(
    "horizontal"
  );
  const [textContentInput, setTextContentInput] = useState("施工注記");
  const [textSizeInput, setTextSizeInput] = useState(160);
  const [inlineTextSession, setInlineTextSession] =
    useState<InlineTextEditSession | null>(null);
  const inlineTextSessionRef = useRef<InlineTextEditSession | null>(null);
  useEffect(() => {
    inlineTextSessionRef.current = inlineTextSession;
  }, [inlineTextSession]);
  const textFormatDefaultsRef = useRef<{
    fontSize: number;
    fontFamily: TextFontFamily;
    color: string;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strikethrough: boolean;
    alignH: TextAlignH;
    alignV: TextAlignV;
    rotation: number;
  }>({
    fontSize: 160,
    fontFamily: "sans",
    color: "BYLAYER",
    bold: false,
    italic: false,
    underline: false,
    strikethrough: false,
    alignH: "left",
    alignV: "bottom",
    rotation: 0,
  });
  const [hatchPattern, setHatchPattern] = useState<
    "diagonal" | "cross" | "concrete"
  >("diagonal");

  // Selection Copy / Base-point Paste Clipboard
  const [clipboard, setClipboard] = useState<{
    basePoint: Point2D;
    entities: CadEntity[];
  } | null>(null);
  const [awaitingCopyBasePoint, setAwaitingCopyBasePoint] = useState(false);

  // Numeric Move / Rotate / Benchmark Coordinate Placement
  const [moveDx, setMoveDx] = useState("100");
  const [moveDy, setMoveDy] = useState("0");
  const [rotateDeg, setRotateDeg] = useState("90");
  const [benchmarkX, setBenchmarkX] = useState("0");
  const [benchmarkY, setBenchmarkY] = useState("0");
  const [copyTargetLayerId, setCopyTargetLayerId] = useState<string>(
    initialDocument.activeLayerId
  );

  // Right Inspector Tab & Layer Compact Edit Menu
  const [rightTab, setRightTab] = useState<
    "layers" | "transform" | "titleBlock" | "interference"
  >("layers");
  const [expandedLayerMenuId, setExpandedLayerMenuId] = useState<string | null>(
    null
  );

  // Independent Print / PDF Export Modal & Live QR Image for Frame Embedding
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const printPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [printCfg, setPrintCfg] = useState<PrintConfig>(() => ({
    paperSize:
      initialDocument.printConfig?.paperSize ||
      userOutputDefaults.paperSize ||
      initialDocument.titleBlock?.paperSize ||
      "A3",
    orientation: "landscape",
    scaleMode: "fit",
    scale:
      initialDocument.printConfig?.scale ||
      userOutputDefaults.scale ||
      initialDocument.titleBlock?.scale ||
      "1:100",
    includeTitleFrame:
      initialDocument.printConfig?.includeTitleFrame ??
      Boolean(initialDocument.titleBlock?.enabled),
    includeQrCode: initialDocument.printConfig?.includeQrCode ?? true,
    colorMode: initialDocument.printConfig?.colorMode || "color_adjusted",
  }));

  const [shareLinks, setShareLinks] = useState<
    Array<{
      id: string;
      token: string;
      label: string;
      url: string;
      qrDataUrl?: string;
      pinnedRevisionNo: number | null;
      isActive: boolean;
      allowComments?: boolean;
      disableDownload?: boolean;
      disableCopy?: boolean;
      disableReshare?: boolean;
      expiresAt?: string | null;
      guestExpiresAt?: string | null;
      reissueRequestedAt?: string | null;
      reissueRequestCount?: number;
    }>
  >([]);
  const [sharePolicyAllowed, setSharePolicyAllowed] = useState(false);
  const [sharePolicy, setSharePolicy] = useState<{
    disableDownload: { value: boolean; locked: boolean };
    disableCopy: { value: boolean; locked: boolean };
    disableReshare: { value: boolean; locked: boolean };
    maxExpiresDays: { defaultDays: number; maxDays: number; locked: boolean };
  } | null>(null);
  const [shareExpiryDaysInput, setShareExpiryDaysInput] = useState("7");
  const [shareControlBusy, setShareControlBusy] = useState(false);
  const [showShareQrModal, setShowShareQrModal] = useState(false);
  const [showRevisionsModal, setShowRevisionsModal] = useState(false);
  const [shareQrBusy, setShareQrBusy] = useState(false);
  const [shareQrDataUrl, setShareQrDataUrl] = useState<string>("");
  const [shareQrCopied, setShareQrCopied] = useState(false);
  const [shareCollabEmail, setShareCollabEmail] = useState("");
  const [shareCollabBusy, setShareCollabBusy] = useState(false);
  const [shareCollabMsg, setShareCollabMsg] = useState<string | null>(null);
  const [printPreviewQrImg, setPrintPreviewQrImg] =
    useState<HTMLImageElement | null>(null);
  const [qrCanvasImg, setQrCanvasImg] = useState<HTMLImageElement | null>(null);
  const [placingCustomQrPos, setPlacingCustomQrPos] = useState(false);

  // Tablet Touch Loupe & On-Screen Numpad
  const [loupeActive, setLoupeActive] = useState(false);
  const [showTabletNumpad, setShowTabletNumpad] = useState(false);

  // Save Status
  const [saving, setSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Panning / Middle-button double-click Zoom-Fit / Multi-touch refs
  const spacePressedRef = useRef(false);
  const spaceUsedForPanRef = useRef(false);
  const lastMiddleClickRef = useRef<{ time: number; x: number; y: number }>({
    time: 0,
    x: 0,
    y: 0,
  });
  const panDragRef = useRef<{
    active: boolean;
    lastX: number;
    lastY: number;
  }>({ active: false, lastX: 0, lastY: 0 });
  const touchStateRef = useRef<{
    activeCount: number;
    startTime: number;
    moved: boolean;
    startSx?: number;
    startSy?: number;
    lastSx?: number;
    lastSy?: number;
    pinchDist?: number;
    midSx?: number;
    midSy?: number;
    liftPoint?: Point2D;
  }>({ activeCount: 0, startTime: 0, moved: false });
  const viewMouseDragRef = useRef<{
    down: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
  }>({ down: false, moved: false, startX: 0, startY: 0, lastX: 0, lastY: 0 });

  // Detect primary coarse touch device AND determine initial Edit vs View mode (or restore carryover from in-editor drawing switch, StrictMode-safe)
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse) and (hover: none)");
    const isNarrowMobileOrTablet = mq.matches || window.innerWidth < 1024;

    let restoredFromSwitch = false;
    let cleanupCarryTimer: ReturnType<typeof setTimeout> | null = null;
    try {
      const rawCarry = window.sessionStorage.getItem(
        EDITOR_CARRYOVER_STORAGE_KEY
      );
      if (rawCarry) {
        const parsed = JSON.parse(rawCarry) as {
          targetDrawingId?: string;
          editorMode?: "edit" | "view";
          commentsPanelOpen?: boolean;
          ts?: number;
        };
        const isFresh =
          (!parsed.targetDrawingId || parsed.targetDrawingId === drawingId) &&
          (!parsed.ts || Date.now() - parsed.ts < 30000);
        if (isFresh) {
          restoredFromSwitch = true;
          queueMicrotask(() => {
            setDetectedTouch(mq.matches);
            setEditorMode(
              !canEditCad
                ? "view"
                : parsed.editorMode === "view"
                  ? "view"
                  : "edit"
            );
            if (typeof parsed.commentsPanelOpen === "boolean") {
              setCommentsPanelOpen(parsed.commentsPanelOpen);
            }
          });
          // Delay removal so React StrictMode double-mount reads the exact same carryover payload
          cleanupCarryTimer = setTimeout(() => {
            try {
              window.sessionStorage.removeItem(EDITOR_CARRYOVER_STORAGE_KEY);
            } catch {
              // Ignore
            }
          }, 1200);
        } else {
          window.sessionStorage.removeItem(EDITOR_CARRYOVER_STORAGE_KEY);
        }
      }
    } catch {
      // Ignore storage read failure
    }

    if (!restoredFromSwitch) {
      queueMicrotask(() => {
        setDetectedTouch(mq.matches);
        setEditorMode(
          !canEditCad || isNarrowMobileOrTablet ? "view" : "edit"
        );
      });
    }

    const handler = (e: MediaQueryListEvent) => setDetectedTouch(e.matches);
    mq.addEventListener("change", handler);
    return () => {
      mq.removeEventListener("change", handler);
      if (cleanupCarryTimer) clearTimeout(cleanupCarryTimer);
    };
  }, [canEditCad, drawingId]);

  // Load drawing share links for QR frame embedding & PDF export
  const refreshShareLinks = useCallback(async () => {
    const res = await fetch(`/api/drawings/${drawingId}/share`);
    if (!res.ok) return;
    const json = (await res.json()) as {
      sharePolicyAllowed?: boolean;
      sharePolicy?: {
        disableDownload: { value: boolean; locked: boolean };
        disableCopy: { value: boolean; locked: boolean };
        disableReshare: { value: boolean; locked: boolean };
        maxExpiresDays: { defaultDays: number; maxDays: number; locked: boolean };
      };
      links: typeof shareLinks;
    };
    const activeLinks = (json.links || []).filter((l) => l.isActive);
    setShareLinks(activeLinks);
    if (typeof json.sharePolicyAllowed === "boolean") {
      setSharePolicyAllowed(json.sharePolicyAllowed);
    }
    if (json.sharePolicy) {
      setSharePolicy(json.sharePolicy);
      setShareExpiryDaysInput(String(json.sharePolicy.maxExpiresDays.defaultDays));
    }
  }, [drawingId]);

  useEffect(() => {
    let mounted = true;
    void fetch(`/api/drawings/${drawingId}/share`).then(async (res) => {
      if (!mounted || !res.ok) return;
      const json = (await res.json()) as {
        links: Array<{
          id: string;
          token: string;
          label: string;
          url: string;
          pinnedRevisionNo: number | null;
          isActive: boolean;
        }>;
      };
      setShareLinks(json.links.filter((l) => l.isActive));
    });
    return () => {
      mounted = false;
    };
  }, [drawingId]);

  // Generate live HTMLImageElement whenever embedded QR token changes
  const activeQrShareUrl = useMemo(() => {
    const token = doc.titleBlock?.qrEmbed?.shareToken;
    if (token && typeof window !== "undefined") {
      return `${window.location.origin}/v/${token}`;
    }
    if (shareLinks.length > 0) {
      return shareLinks[0].url;
    }
    return "";
  }, [doc.titleBlock?.qrEmbed?.shareToken, shareLinks]);

  useEffect(() => {
    let cancelled = false;
    if (!doc.titleBlock?.qrEmbed?.enabled || !activeQrShareUrl) {
      queueMicrotask(() => {
        if (!cancelled) setQrCanvasImg(null);
      });
      return () => {
        cancelled = true;
      };
    }
    void QRCode.toDataURL(activeQrShareUrl, {
      margin: 1,
      width: 240,
      errorCorrectionLevel: "M",
    }).then((dataUrl) => {
      if (cancelled) return;
      const img = new Image();
      img.onload = () => {
        if (!cancelled) setQrCanvasImg(img);
      };
      img.src = dataUrl;
    });
    return () => {
      cancelled = true;
    };
  }, [doc.titleBlock?.qrEmbed?.enabled, activeQrShareUrl]);

  // Track input focus globally so keyboard shortcuts auto-suspend while typing in normal form fields
  useEffect(() => {
    const checkFocus = () => {
      const el = document.activeElement;
      if (
        el instanceof HTMLElement &&
        el.dataset.cadControlInput === "true"
      ) {
        setIsInputFocused(false);
        return;
      }
      const isField =
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement ||
        (el instanceof HTMLElement && el.isContentEditable);
      setIsInputFocused(Boolean(isField));
    };
    window.addEventListener("focusin", checkFocus);
    window.addEventListener("focusout", checkFocus);
    return () => {
      window.removeEventListener("focusin", checkFocus);
      window.removeEventListener("focusout", checkFocus);
    };
  }, []);

  const docRef = useRef<CadDocument>(doc);
  const undoStackRef = useRef<CadDocument[]>(undoStack);
  const redoStackRef = useRef<CadDocument[]>(redoStack);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  useEffect(() => {
    undoStackRef.current = undoStack;
  }, [undoStack]);
  useEffect(() => {
    redoStackRef.current = redoStack;
  }, [redoStack]);

  const commitDocUpdate = useCallback(
    (updater: (prev: CadDocument) => CadDocument) => {
      const prev = docRef.current;
      const next = updater(prev);
      const nextUndo = [...undoStackRef.current.slice(-39), prev];
      docRef.current = next;
      undoStackRef.current = nextUndo;
      redoStackRef.current = [];
      setDoc(next);
      setUndoStack(nextUndo);
      setRedoStack([]);
    },
    []
  );

  const handleUndo = useCallback(() => {
    const curUndo = undoStackRef.current;
    if (curUndo.length === 0) return;
    const last = curUndo[curUndo.length - 1];
    const curDoc = docRef.current;
    const nextUndo = curUndo.slice(0, -1);
    const nextRedo = [...redoStackRef.current, curDoc];
    docRef.current = last;
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setDoc(last);
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
  }, []);

  const handleRedo = useCallback(() => {
    const curRedo = redoStackRef.current;
    if (curRedo.length === 0) return;
    const next = curRedo[curRedo.length - 1];
    const curDoc = docRef.current;
    const nextRedo = curRedo.slice(0, -1);
    const nextUndo = [...undoStackRef.current, curDoc];
    docRef.current = next;
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setDoc(next);
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
  }, []);

  // Dynamically resolve live Tenant/User/Project/Drawing metadata into TitleBlockFrame (never baked into entities)
  const resolvedProjectName = currentProject?.name || liveDynamicMeta.projectName;
  const editingInlineTextEntityId =
    inlineTextSession?.mode === "edit" ? inlineTextSession.entityId : undefined;
  const effectiveDoc = useMemo(() => {
    const withMeta = applyDynamicFrameMetadata(doc, {
      fileName: title,
      drawingTitle,
      drawingNumber,
      companyName: liveDynamicMeta.companyName,
      projectName: resolvedProjectName,
      authorName: liveDynamicMeta.authorName,
      updatedAt: currentUpdatedDate,
    });
    if (!editingInlineTextEntityId) return withMeta;
    return {
      ...withMeta,
      entities: withMeta.entities.filter(
        (e) => e.id !== editingInlineTextEntityId
      ),
    };
  }, [
    doc,
    title,
    drawingTitle,
    drawingNumber,
    liveDynamicMeta.companyName,
    resolvedProjectName,
    liveDynamicMeta.authorName,
    currentUpdatedDate,
    editingInlineTextEntityId,
  ]);

  // One-click Zoom-Fit (全体表示): Fits outer frame or all visible entities neatly in canvas
  const handleZoomFit = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.parentElement) return;
    const { clientWidth, clientHeight } = canvas.parentElement;
    if (clientWidth > 20 && clientHeight > 20) {
      setVp(computeFitViewport(effectiveDoc, clientWidth, clientHeight));
    }
  }, [effectiveDoc]);

  // Auto-fit synchronously BEFORE first paint so canvas never flickers at a dummy initial viewport
  useLayoutEffect(() => {
    if (initialFitDoneRef.current) return;
    const canvas = canvasRef.current;
    if (canvas?.parentElement) {
      const { clientWidth, clientHeight } = canvas.parentElement;
      if (clientWidth > 20 && clientHeight > 20) {
        const fitted = computeFitViewport(effectiveDoc, clientWidth, clientHeight);
        if (initialFocusCommentId && !focusCommentAppliedRef.current) {
          const target = comments.find((c) => c.id === initialFocusCommentId);
          if (target) {
            focusCommentAppliedRef.current = true;
            const focusZoom = Math.max(fitted.zoom * 1.4, fitted.zoom);
            setVp({
              zoom: focusZoom,
              panX: clientWidth / 2 - target.worldX * focusZoom,
              panY: clientHeight / 2 + target.worldY * focusZoom,
            });
            initialFitDoneRef.current = true;
            return;
          }
        }
        setVp(fitted);
        initialFitDoneRef.current = true;
      }
    }
  }, [effectiveDoc, initialFocusCommentId, comments]);

  // Fullscreen API Toggle & State Sync
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      if (resizeRafRef.current !== null) cancelAnimationFrame(resizeRafRef.current);
      resizeRafRef.current = requestAnimationFrame(() => {
        resizeRafRef.current = null;
        const container = canvasRef.current?.parentElement;
        if (container) {
          setCanvasCssSize({
            w: container.clientWidth || 960,
            h: container.clientHeight || 640,
          });
        }
        setResizeTick((t) => t + 1);
      });
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Coalesced ResizeObserver on canvas container (skips no-op size notifications to prevent flicker spikes)
  useEffect(() => {
    const parent = canvasRef.current?.parentElement;
    if (!parent) return;
    queueMicrotask(() => {
      setCanvasCssSize({
        w: parent.clientWidth || 960,
        h: parent.clientHeight || 640,
      });
    });
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const nw = parent.clientWidth;
      const nh = parent.clientHeight;
      if (
        nw === canvasPixelSizeRef.current.w &&
        nh === canvasPixelSizeRef.current.h
      ) {
        return;
      }
      if (resizeRafRef.current !== null) cancelAnimationFrame(resizeRafRef.current);
      resizeRafRef.current = requestAnimationFrame(() => {
        resizeRafRef.current = null;
        setCanvasCssSize({
          w: parent.clientWidth || 960,
          h: parent.clientHeight || 640,
        });
        setResizeTick((t) => t + 1);
      });
    });
    ro.observe(parent);
    return () => {
      ro.disconnect();
      if (resizeRafRef.current !== null) {
        cancelAnimationFrame(resizeRafRef.current);
        resizeRafRef.current = null;
      }
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await (editorRootRef.current ?? document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setStatusNotice("この環境では全画面表示を利用できません。");
    }
  }, []);

  // Block Browser Page-Wide Pinch Zoom everywhere (Toolbar/Panels always stay 100% 1x fixed)
  useEffect(() => {
    const preventGesture = (ev: Event) => {
      if (ev.cancelable) ev.preventDefault();
    };
    const preventPageMultiTouch = (ev: TouchEvent) => {
      if (ev.touches.length >= 2 && ev.cancelable) {
        ev.preventDefault();
      }
    };
    const preventPageCtrlWheel = (ev: WheelEvent) => {
      if (ev.ctrlKey && ev.cancelable) {
        ev.preventDefault();
      }
    };

    document.addEventListener("gesturestart", preventGesture, { passive: false });
    document.addEventListener("gesturechange", preventGesture, { passive: false });
    document.addEventListener("gestureend", preventGesture, { passive: false });
    document.addEventListener("touchmove", preventPageMultiTouch, { passive: false });
    document.addEventListener("wheel", preventPageCtrlWheel, { passive: false });

    return () => {
      document.removeEventListener("gesturestart", preventGesture);
      document.removeEventListener("gesturechange", preventGesture);
      document.removeEventListener("gestureend", preventGesture);
      document.removeEventListener("touchmove", preventPageMultiTouch);
      document.removeEventListener("wheel", preventPageCtrlWheel);
    };
  }, []);

  const activeLayer = useMemo(
    () =>
      doc.layers.find((l) => l.id === doc.activeLayerId) || doc.layers[0],
    [doc.layers, doc.activeLayerId]
  );

  const clashesCount = useMemo(
    () => detectLayerInterferences(doc).length,
    [doc]
  );

  const resetDynamicInput = useCallback(() => {
    setDynActiveField("distance");
    setDynDistText("");
    setDynDistLocked(false);
    setDynAngleText("");
    setDynAngleLocked(false);
  }, []);

  // Anchor point for Dynamic Input (active only after a start/base point is set)
  const dynamicAnchorPt: Point2D | null = useMemo(() => {
    if (inlineTextSession) return null;
    if (tool === "pasteBase" && clipboard) {
      return clipboard.basePoint;
    }
    if (tool === "measure" && measurePts.length === 1) {
      return measurePts[0];
    }
    if (
      tool === "circle" &&
      (circleMode === "ttr" || circleMode === "ttt")
    ) {
      return null;
    }
    if (
      draftPoints.length >= 1 &&
      tool !== "select" &&
      !(tool === "dimension" && draftPoints.length >= 2)
    ) {
      if (tool === "arc" && arcMode === "start_center_end") {
        return draftPoints.length >= 2 ? draftPoints[1] : draftPoints[0];
      }
      return draftPoints[draftPoints.length - 1];
    }
    return null;
  }, [
    inlineTextSession,
    tool,
    clipboard,
    measurePts,
    circleMode,
    draftPoints,
    arcMode,
  ]);

  // Spatial hash index rebuilt ONLY when entities or layer visibility changes (zero rebuild on pointermove/pan/zoom)
  const spatialIndex = useMemo(() => {
    const visibleLayerIds = new Set(
      effectiveDoc.layers.filter((l) => l.visible).map((l) => l.id)
    );
    return new CadSpatialIndex(effectiveDoc.entities, visibleLayerIds);
  }, [effectiveDoc.entities, effectiveDoc.layers]);

  // Helper to read live dynamic polar state & constrained world point directly from refs (no React re-render on pointermove)
  const computeLiveDynamicState = useCallback(() => {
    const cursorW = cursorWorldRef.current;
    const rawW = rawCursorWorldRef.current;
    if (!dynamicAnchorPt) {
      return {
        liveDistance: 0,
        liveAngleDeg: 0,
        effectiveTarget: cursorW,
        hasLockedDist: false,
        hasLockedAngle: false,
      };
    }

    const livePolar = computePolarDeg(dynamicAnchorPt, cursorW);
    const rawDist = Math.round(dist2D(dynamicAnchorPt, rawW) * 10) / 10;

    const parsedDist = Number(dynDistText);
    const hasLockedDist =
      dynDistLocked &&
      dynDistText.trim() !== "" &&
      Number.isFinite(parsedDist) &&
      parsedDist >= 0;

    const parsedAngle = Number(dynAngleText);
    const hasLockedAngle =
      dynAngleLocked &&
      dynAngleText.trim() !== "" &&
      Number.isFinite(parsedAngle);

    const effectiveDist = hasLockedDist
      ? parsedDist
      : hasLockedAngle
        ? rawDist
        : livePolar.distance;
    const effectiveAngle = hasLockedAngle ? parsedAngle : livePolar.angleDeg;

    const effectiveTarget =
      hasLockedDist || hasLockedAngle
        ? pointFromPolarDeg(dynamicAnchorPt, effectiveDist, effectiveAngle)
        : cursorW;

    return {
      liveDistance: effectiveDist,
      liveAngleDeg: effectiveAngle,
      effectiveTarget,
      hasLockedDist,
      hasLockedAngle,
    };
  }, [dynamicAnchorPt, dynDistText, dynDistLocked, dynAngleText, dynAngleLocked]);

  // Build live preview entity on demand from current target ref (called inside rAF overlay renderer)
  const buildPreviewEntity = useCallback(
    (targetWorld: Point2D): CadEntity | null => {
      if (tool === "offset" && offsetSourceId) {
        const src = doc.entities.find((e) => e.id === offsetSourceId);
        if (!src) return null;
        const ghost = createOffsetEntity(
          src,
          offsetDistMm,
          targetWorld,
          "__offset_preview",
          doc.activeLayerId
        );
        if (!ghost) return null;
        return {
          ...ghost,
          color: "#38bdf8",
          lineStyle: "dashed",
          lineWidth: Math.max(1.5, ghost.lineWidth || 1.5),
        };
      }
      if (draftPoints.length === 0) return null;
      const p1 = draftPoints[0];
      const p2 = targetWorld;
      const layerId = activeLayer?.id || doc.layers[0]?.id || "layer-0";

      if (tool === "line") {
        return {
          id: "__preview",
          type: "line",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          p1,
          p2,
        };
      }
      if (tool === "gridAxis") {
        return {
          id: "__preview",
          type: "gridAxis",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          p1,
          p2,
          label: axisLabelInput || "X1",
        };
      }
      if (tool === "rect") {
        if (rectMode === "rotated") {
          if (draftPoints.length === 1) {
            return {
              id: "__preview",
              type: "line",
              layerId,
              color: "#38bdf8",
              lineStyle: "dashed",
              lineWidth: 1.5,
              p1,
              p2,
            };
          }
          const rotPts = computeRotatedRectPoints(
            draftPoints[0],
            draftPoints[1],
            p2
          );
          if (!rotPts) return null;
          return {
            id: "__preview",
            type: "polyline",
            layerId,
            color: "BYLAYER",
            lineStyle: "BYLAYER",
            lineWidth: 0,
            points: rotPts,
            closed: true,
          };
        }
        return {
          id: "__preview",
          type: "rect",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          x: Math.min(p1.x, p2.x),
          y: Math.min(p1.y, p2.y),
          width: Math.abs(p2.x - p1.x),
          height: Math.abs(p2.y - p1.y),
        };
      }
      if (tool === "cloud") {
        return {
          id: "__preview",
          type: "cloud",
          layerId,
          color: "#ea580c",
          lineStyle: "solid",
          lineWidth: 1.5,
          x: Math.min(p1.x, p2.x),
          y: Math.min(p1.y, p2.y),
          width: Math.abs(p2.x - p1.x),
          height: Math.abs(p2.y - p1.y),
          note: "確認",
        };
      }
      if (tool === "hatch") {
        return {
          id: "__preview",
          type: "hatch",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          x: Math.min(p1.x, p2.x),
          y: Math.min(p1.y, p2.y),
          width: Math.abs(p2.x - p1.x),
          height: Math.abs(p2.y - p1.y),
          pattern: hatchPattern,
          pitch: 200,
        };
      }
      if (tool === "circle") {
        if (circleMode === "center_diameter") {
          return {
            id: "__preview",
            type: "circle",
            layerId,
            color: "BYLAYER",
            lineStyle: "BYLAYER",
            lineWidth: 0,
            center: p1,
            radius: Math.max(2.5, dist2D(p1, p2) / 2),
          };
        }
        if (circleMode === "two_point") {
          const c2 = computeCircleTwoPoints(p1, p2);
          if (!c2) return null;
          return {
            id: "__preview",
            type: "circle",
            layerId,
            color: "BYLAYER",
            lineStyle: "BYLAYER",
            lineWidth: 0,
            center: c2.center,
            radius: Math.max(2.5, c2.radius),
          };
        }
        if (circleMode === "three_point") {
          if (draftPoints.length === 1) {
            return {
              id: "__preview",
              type: "line",
              layerId,
              color: "#38bdf8",
              lineStyle: "dashed",
              lineWidth: 1.5,
              p1,
              p2,
            };
          }
          const c3 = computeCircleThreePoints(
            draftPoints[0],
            draftPoints[1],
            p2
          );
          if (!c3) return null;
          return {
            id: "__preview",
            type: "circle",
            layerId,
            color: "BYLAYER",
            lineStyle: "BYLAYER",
            lineWidth: 0,
            center: c3.center,
            radius: c3.radius,
          };
        }
        return {
          id: "__preview",
          type: "circle",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          center: p1,
          radius: Math.max(5, dist2D(p1, p2)),
        };
      }
      if (tool === "arc") {
        if (draftPoints.length === 1) {
          return {
            id: "__preview",
            type: "line",
            layerId,
            color: "#38bdf8",
            lineStyle: "dashed",
            lineWidth: 1.5,
            p1,
            p2,
          };
        }
        const computed =
          arcMode === "three_point"
            ? computeArcThreePoints(draftPoints[0], draftPoints[1], p2)
            : arcMode === "start_center_end"
              ? computeArcStartCenterEnd(draftPoints[0], draftPoints[1], p2)
              : computeArcStartEndRadius(
                  draftPoints[0],
                  draftPoints[1],
                  arcRadiusMm,
                  p2
                );
        if (!computed) return null;
        return {
          id: "__preview",
          type: "arc",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          center: computed.center,
          radius: computed.radius,
          startAngle: computed.startAngle,
          endAngle: computed.endAngle,
        };
      }
      if (tool === "polygon") {
        return {
          id: "__preview",
          type: "polygon",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          center: p1,
          radius: Math.max(10, dist2D(p1, p2)),
          sides: Math.max(3, polygonSides),
          polygonMode,
        };
      }
      if (tool === "polyline") {
        return {
          id: "__preview",
          type: "polyline",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          points: [...draftPoints, p2],
        };
      }
      if (tool === "dimension" && draftPoints.length >= 1) {
        return {
          id: "__preview",
          type: "dimension",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          dimMode,
          p1: draftPoints[0],
          p2: draftPoints.length >= 2 ? draftPoints[1] : p2,
          offset: draftPoints.length >= 2 ? p2.y - draftPoints[0].y : -400,
        };
      }
      if (tool === "leader") {
        const elbow = draftPoints.length >= 2 ? draftPoints[1] : p2;
        const landing =
          draftPoints.length >= 2 ? p2 : { x: p2.x + 800, y: p2.y };
        return {
          id: "__preview",
          type: "leader",
          layerId,
          color: "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          arrowTip: draftPoints[0],
          elbow,
          landing,
          text: textContentInput,
        };
      }
      return null;
    },
    [
      draftPoints,
      tool,
      offsetSourceId,
      offsetDistMm,
      doc.entities,
      doc.activeLayerId,
      activeLayer,
      doc.layers,
      axisLabelInput,
      hatchPattern,
      polygonSides,
      polygonMode,
      rectMode,
      circleMode,
      arcMode,
      arcRadiusMm,
      dimMode,
      textContentInput,
    ]
  );

  // Multi-entity preview for interactive Move (M), Copy (CO), Mirror (MI), & Polar Array (AR)
  const buildPreviewEntities = useCallback(
    (targetWorld: Point2D): CadEntity[] => {
      if (
        (tool === "move" || tool === "copy") &&
        draftPoints.length >= 1 &&
        selectedIds.size > 0
      ) {
        const base = draftPoints[0];
        const dx = targetWorld.x - base.x;
        const dy = targetWorld.y - base.y;
        const out: CadEntity[] = [];
        let idx = 0;
        selectedIds.forEach((id) => {
          const e = spatialIndex.findEntityById(id);
          if (!e) return;
          out.push({
            ...translateEntity(e, dx, dy),
            id: `__mvcp_preview_${idx++}`,
          });
        });
        return out;
      }
      if (
        tool === "mirror" &&
        draftPoints.length === 1 &&
        selectedIds.size > 0 &&
        dist2D(draftPoints[0], targetWorld) > 1
      ) {
        const axisA = draftPoints[0];
        const out: CadEntity[] = [
          {
            id: "__mirror_axis_preview",
            type: "line",
            layerId: doc.activeLayerId,
            color: "#38bdf8",
            lineStyle: "center",
            lineWidth: 1.5,
            p1: axisA,
            p2: targetWorld,
          },
        ];
        let idx = 0;
        selectedIds.forEach((id) => {
          const e = spatialIndex.findEntityById(id);
          if (!e) return;
          out.push(
            mirrorEntityAcrossAxis(
              e,
              axisA,
              targetWorld,
              `__mirror_preview_${idx++}`
            )
          );
        });
        return out;
      }
      if (
        tool === "array" &&
        arrayMode === "polar" &&
        selectedIds.size > 0
      ) {
        const sources: CadEntity[] = [];
        selectedIds.forEach((id) => {
          const e = spatialIndex.findEntityById(id);
          if (e) sources.push(e);
        });
        if (sources.length === 0) return [];
        return createPolarArray(
          sources,
          {
            center: targetWorld,
            count: arrayPolarCount,
            totalAngleDeg: arrayPolarAngleDeg,
            rotateItems: arrayPolarRotate,
          },
          "__polar_preview"
        );
      }
      return [];
    },
    [
      tool,
      draftPoints,
      selectedIds,
      spatialIndex,
      doc.activeLayerId,
      arrayMode,
      arrayPolarCount,
      arrayPolarAngleDeg,
      arrayPolarRotate,
    ]
  );

  // Resolve world coordinate with spatial-indexed Snap + Shift/F8 Ortho Lock (updates refs only — zero React re-render)
  const computeSnappedWorldPoint = useCallback(
    (screenX: number, screenY: number, shiftOrtho: boolean): Point2D => {
      const rawWorld = screenToWorld({ x: screenX, y: screenY }, vp);
      if (
        isRightDragBlocked(
          rightDragMenuRef.current,
          lastRadialActionCloseTsRef.current
        )
      ) {
        activeSnapRef.current = null;
        return {
          x: Math.round(rawWorld.x * 10) / 10,
          y: Math.round(rawWorld.y * 10) / 10,
        };
      }
      const refPt =
        tool === "pasteBase" && clipboard
          ? clipboard.basePoint
          : tool === "measure" && measurePts.length === 1
            ? measurePts[0]
            : draftPoints.length > 0
              ? tool === "arc" && arcMode === "start_center_end"
                ? draftPoints.length >= 2
                  ? draftPoints[1]
                  : draftPoints[0]
                : draftPoints[draftPoints.length - 1]
              : null;

      const snap = findBestSnapPoint(
        effectiveDoc,
        rawWorld,
        16 / vp.zoom,
        refPt,
        snapEnabled,
        spatialIndex
      );
      activeSnapRef.current = snap;

      const unOrthoPt = snap ? snap.point : rawWorld;
      rawCursorWorldRef.current = {
        x: Math.round(unOrthoPt.x * 10) / 10,
        y: Math.round(unOrthoPt.y * 10) / 10,
      };

      let worldPt = unOrthoPt;
      if (!snap && (shiftOrtho || orthoToggle) && refPt) {
        worldPt = applyOrthoLock(refPt, worldPt);
      }

      return {
        x: Math.round(worldPt.x * 10) / 10,
        y: Math.round(worldPt.y * 10) / 10,
      };
    },
    [
      vp,
      tool,
      arcMode,
      clipboard,
      measurePts,
      draftPoints,
      effectiveDoc,
      spatialIndex,
      snapEnabled,
      orthoToggle,
    ]
  );

  const completeOperationAndReturnToSelect = useCallback(
    (completedTool?: Exclude<CadTool, "select" | "pasteBase">) => {
      if (completedTool) {
        setLastTool(completedTool);
      }
      setDraftPoints([]);
      resetDynamicInput();
      setOffsetSourceId(null);
      setFilletFirstLineId(null);
      setFilletFirstPickPt(null);
      setChamferFirstPick(null);
      setTangentPicks([]);
      setAwaitingCopyBasePoint(false);
      setPlacingCustomQrPos(false);
      setTool("select");
    },
    [resetDynamicInput]
  );

  const openInlineTextForEntity = useCallback((ent: TextEntity) => {
    setInlineTextSession({
      mode: "edit",
      entityId: ent.id,
      position: ent.position,
      text: ent.text,
      fontSize: ent.fontSize,
      fontFamily: ent.fontFamily || "sans",
      color: ent.color || "BYLAYER",
      bold: Boolean(ent.bold),
      italic: Boolean(ent.italic),
      underline: Boolean(ent.underline),
      strikethrough: Boolean(ent.strikethrough),
      alignH: ent.alignH || "left",
      alignV: ent.alignV || "bottom",
      rotation: ent.rotation || 0,
    });
  }, []);

  const openInlineTextCreateAt = useCallback(
    (pt: Point2D) => {
      const d = textFormatDefaultsRef.current;
      setInlineTextSession({
        mode: "create",
        position: pt,
        text: "",
        fontSize: Math.max(10, textSizeInput || d.fontSize),
        fontFamily: d.fontFamily,
        color: d.color,
        bold: d.bold,
        italic: d.italic,
        underline: d.underline,
        strikethrough: d.strikethrough,
        alignH: d.alignH,
        alignV: d.alignV,
        rotation: d.rotation,
      });
    },
    [textSizeInput]
  );

  const cancelInlineTextSession = useCallback(() => {
    setInlineTextSession(null);
  }, []);

  const commitInlineTextSession = useCallback(() => {
    const s = inlineTextSessionRef.current;
    if (!s) return;
    textFormatDefaultsRef.current = {
      fontSize: s.fontSize,
      fontFamily: s.fontFamily,
      color: s.color,
      bold: s.bold,
      italic: s.italic,
      underline: s.underline,
      strikethrough: s.strikethrough,
      alignH: s.alignH,
      alignV: s.alignV,
      rotation: s.rotation,
    };
    setTextSizeInput(s.fontSize);

    const normalizedText = s.text.replace(/\r\n/g, "\n");
    if (normalizedText.trim() === "") {
      setInlineTextSession(null);
      if (s.mode === "create") {
        completeOperationAndReturnToSelect("text");
      } else {
        setStatusNotice("空文字のため変更をキャンセルしました。");
      }
      return;
    }

    if (s.mode === "edit" && s.entityId) {
      const targetId = s.entityId;
      commitDocUpdate((prev) => ({
        ...prev,
        entities: prev.entities.map((ent) =>
          ent.id === targetId && ent.type === "text"
            ? {
                ...ent,
                text: normalizedText,
                fontSize: Math.max(10, s.fontSize),
                fontFamily: s.fontFamily,
                color: s.color || "BYLAYER",
                bold: s.bold,
                italic: s.italic,
                underline: s.underline,
                strikethrough: s.strikethrough,
                alignH: s.alignH,
                alignV: s.alignV,
                rotation: s.rotation,
              }
            : ent
        ),
      }));
      setInlineTextSession(null);
      setStatusNotice("文字を更新しました。");
      return;
    }

    const layerId =
      activeLayer?.id || docRef.current.layers[0]?.id || "layer-0";
    const newId = `txt-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    commitDocUpdate((prev) => ({
      ...prev,
      entities: [
        ...prev.entities,
        {
          id: newId,
          type: "text",
          layerId,
          color: s.color || "BYLAYER",
          lineStyle: "BYLAYER",
          lineWidth: 0,
          position: s.position,
          text: normalizedText,
          fontSize: Math.max(10, s.fontSize),
          fontFamily: s.fontFamily,
          bold: s.bold,
          italic: s.italic,
          underline: s.underline,
          strikethrough: s.strikethrough,
          alignH: s.alignH,
          alignV: s.alignV,
          rotation: s.rotation,
        },
      ],
    }));
    setInlineTextSession(null);
    setSelectedIds(new Set([newId]));
    completeOperationAndReturnToSelect("text");
    setStatusNotice("文字を配置しました。");
  }, [activeLayer?.id, commitDocUpdate, completeOperationAndReturnToSelect]);

  const executeExplodeForIds = useCallback(
    (targetIds: Set<string>): boolean => {
      const targets = docRef.current.entities.filter(
        (e) =>
          targetIds.has(e.id) &&
          (e.type === "rect" || e.type === "polyline" || e.type === "polygon")
      );
      if (targets.length === 0) return false;
      const targetIdSet = new Set(targets.map((t) => t.id));
      const { result: explodedLines, explodedCount, generatedCount } =
        explodeEntities(targets, `exp-${Date.now()}`);
      if (explodedCount === 0) return false;
      commitDocUpdate((prev) => ({
        ...prev,
        entities: [
          ...prev.entities.filter((e) => !targetIdSet.has(e.id)),
          ...explodedLines,
        ],
      }));
      setSelectedIds(new Set(explodedLines.map((e) => e.id)));
      completeOperationAndReturnToSelect("explode");
      setStatusNotice(
        `${explodedCount}件の図形を${generatedCount}本の線分に分解しました。`
      );
      return true;
    },
    [commitDocUpdate, completeOperationAndReturnToSelect]
  );

  const executeJoinForIds = useCallback(
    (targetIds: Set<string>): boolean => {
      const candidates = docRef.current.entities.filter((e) =>
        targetIds.has(e.id)
      );
      const { polylines, consumedIds } = joinEntitiesToPolylines(
        candidates,
        `join-${Date.now()}`
      );
      if (polylines.length === 0 || consumedIds.size < 2) return false;
      commitDocUpdate((prev) => ({
        ...prev,
        entities: [
          ...prev.entities.filter((e) => !consumedIds.has(e.id)),
          ...polylines,
        ],
      }));
      setSelectedIds(new Set(polylines.map((p) => p.id)));
      completeOperationAndReturnToSelect("join");
      setStatusNotice(
        `${consumedIds.size}本の線を${polylines.length}件のポリラインに結合しました。`
      );
      return true;
    },
    [commitDocUpdate, completeOperationAndReturnToSelect]
  );

  const executeRectangularArraySelected = useCallback((): boolean => {
    const sources = docRef.current.entities.filter((e) =>
      selectedIds.has(e.id)
    );
    if (sources.length === 0) {
      setStatusNotice("配列複写する図形を先に選択してください。");
      return false;
    }
    const copies = createRectangularArray(
      sources,
      {
        rows: arrayRows,
        cols: arrayCols,
        rowSpacingMm: arrayRowSpacingMm,
        colSpacingMm: arrayColSpacingMm,
      },
      `arr-${Date.now()}`
    );
    if (copies.length === 0) {
      setStatusNotice("行数または列数に2以上を指定してください。");
      return false;
    }
    commitDocUpdate((prev) => ({
      ...prev,
      entities: [...prev.entities, ...copies],
    }));
    completeOperationAndReturnToSelect("array");
    setStatusNotice(
      `矩形配列（${arrayRows}行 × ${arrayCols}列）で${copies.length}件複写しました。`
    );
    return true;
  }, [
    selectedIds,
    arrayRows,
    arrayCols,
    arrayRowSpacingMm,
    arrayColSpacingMm,
    commitDocUpdate,
    completeOperationAndReturnToSelect,
  ]);

  // Execute point commit (called on click in PC mode or Lift-to-Commit in Tablet mode)
  const commitCanvasPoint = useCallback(
    (pt: Point2D, additiveSelect = false) => {
      if (placingCustomQrPos) {
        setPlacingCustomQrPos(false);
        commitDocUpdate((prev) => ({
          ...prev,
          titleBlock: {
            ...prev.titleBlock,
            qrEmbed: {
              enabled: true,
              shareToken: prev.titleBlock.qrEmbed?.shareToken || "",
              mode: prev.titleBlock.qrEmbed?.mode || "latest",
              pinnedRevisionNo: prev.titleBlock.qrEmbed?.pinnedRevisionNo ?? null,
              placement: "custom",
              customPosMm: pt,
              sizeMm: prev.titleBlock.qrEmbed?.sizeMm || 22,
            },
          },
        }));
        setTool("select");
        setStatusNotice(
          `QRコード埋め込み位置を (${pt.x}, ${pt.y}) に指定しました。`
        );
        return;
      }

      if (activeLayer?.locked && tool !== "select" && tool !== "measure") {
        setStatusNotice(
          `アクティブレイヤー「${activeLayer.name}」がロックされています。`
        );
        return;
      }

      // Base-point Copy capture
      if (awaitingCopyBasePoint) {
        const chosen = doc.entities.filter((e) => selectedIds.has(e.id));
        if (chosen.length > 0) {
          setClipboard({ basePoint: pt, entities: chosen });
          setAwaitingCopyBasePoint(false);
          setTool("pasteBase");
          setStatusNotice(
            `${chosen.length}要素を基準点 (${pt.x}, ${pt.y}) でコピーしました。貼り付け先をクリックしてください。`
          );
        }
        return;
      }

      // Base-point Paste placement -> auto-return to Select after placement
      if (tool === "pasteBase" && clipboard) {
        const dx = pt.x - clipboard.basePoint.x;
        const dy = pt.y - clipboard.basePoint.y;
        const pasted = clipboard.entities.map((ent, idx) => ({
          ...translateEntity(ent, dx, dy),
          id: `pst-${Date.now()}-${idx}`,
          layerId: doc.activeLayerId,
        }));
        commitDocUpdate((prev) => ({
          ...prev,
          entities: [...prev.entities, ...pasted],
        }));
        completeOperationAndReturnToSelect();
        setStatusNotice(`${pasted.length}要素を基準点指定貼り付けしました。`);
        return;
      }

      if (tool === "measure") {
        if (measurePts.length !== 1) {
          setMeasurePts([pt]);
        } else {
          setMeasurePts([measurePts[0], pt]);
          completeOperationAndReturnToSelect("measure");
        }
        return;
      }

      const layerMap = new Map(doc.layers.map((l) => [l.id, l]));
      const pickEntity = (): CadEntity | undefined =>
        pickEntityFromIndex(spatialIndex, pt, 14 / vp.zoom);

      if (tool === "select") {
        const hit = pickEntity();
        if (!hit) {
          if (!additiveSelect) setSelectedIds(new Set());
          return;
        }
        setSelectedIds((prev) => {
          const next = new Set(additiveSelect ? prev : []);
          if (next.has(hit.id)) next.delete(hit.id);
          else next.add(hit.id);
          return next;
        });
        return;
      }

      if (tool === "move" || tool === "copy") {
        if (selectedIds.size === 0) {
          const hit = pickEntity();
          if (hit) {
            setSelectedIds((prev) => {
              const next = new Set(prev);
              if (additiveSelect && next.has(hit.id)) next.delete(hit.id);
              else next.add(hit.id);
              return next;
            });
          }
          return;
        }
        if (draftPoints.length === 0) {
          setDraftPoints([pt]);
          resetDynamicInput();
          return;
        }
        const basePt = draftPoints[0];
        const dx = Math.round((pt.x - basePt.x) * 10) / 10;
        const dy = Math.round((pt.y - basePt.y) * 10) / 10;
        const scaleFactor = isJwwStyle ? Number(jwwScaleFactor) || 1 : 1;
        const angleDeg = isJwwStyle ? Number(jwwAngleDeg) || 0 : 0;
        const transformEnt = (ent: CadEntity): CadEntity => {
          let next = ent;
          if (Math.abs(scaleFactor - 1) > 1e-6 && scaleFactor > 0) {
            next = scaleEntityAround(next, basePt, scaleFactor);
          }
          if (Math.abs(angleDeg) > 1e-6) {
            next = rotateEntity(next, basePt, angleDeg);
          }
          return translateEntity(next, dx, dy);
        };
        resetDynamicInput();
        if (tool === "move") {
          commitDocUpdate((prev) => ({
            ...prev,
            entities: prev.entities.map((ent) =>
              selectedIds.has(ent.id) ? transformEnt(ent) : ent
            ),
          }));
          completeOperationAndReturnToSelect("move");
          setStatusNotice(`${selectedIds.size}件の図形を移動しました。`);
        } else {
          const copies = doc.entities
            .filter((ent) => selectedIds.has(ent.id))
            .map((ent, idx) => ({
              ...transformEnt(ent),
              id: `cp-${Date.now()}-${idx}`,
            }));
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [...prev.entities, ...copies],
          }));
          completeOperationAndReturnToSelect("copy");
          setStatusNotice(`${copies.length}件の図形を複写しました。`);
        }
        return;
      }

      if (tool === "trim") {
        const hit = pickEntity();
        if (!hit || hit.type !== "line") {
          setStatusNotice("トリム対象の線分をクリックしてください。");
          return;
        }
        const layer = layerMap.get(hit.layerId);
        if (layer?.locked) return;
        const boundaries =
          selectedIds.size > 0
            ? doc.entities.filter((e) => selectedIds.has(e.id))
            : doc.entities;
        const pieces = trimLineEntityAtClick(hit, pt, boundaries);
        commitDocUpdate((prev) => ({
          ...prev,
          entities: [
            ...prev.entities.filter((e) => e.id !== hit.id),
            ...pieces,
          ],
        }));
        completeOperationAndReturnToSelect("trim");
        return;
      }

      if (tool === "extend") {
        const hit = pickEntity();
        if (!hit || hit.type !== "line") {
          setStatusNotice("延長したい線分の端点近くをクリックしてください。");
          return;
        }
        const layer = layerMap.get(hit.layerId);
        if (layer?.locked) return;
        const boundaries =
          selectedIds.size > 0
            ? doc.entities.filter((e) => selectedIds.has(e.id))
            : doc.entities;
        const extended = extendLineEntityAtClick(hit, pt, boundaries);
        if (!extended) {
          setStatusNotice("延長方向に交差する境界図形が見つかりません。");
          return;
        }
        commitDocUpdate((prev) => ({
          ...prev,
          entities: prev.entities.map((e) => (e.id === hit.id ? extended : e)),
        }));
        completeOperationAndReturnToSelect("extend");
        setStatusNotice("線分を境界図形まで延長しました。");
        return;
      }

      if (tool === "offset") {
        if (!offsetSourceId) {
          const hit = pickEntity();
          if (!hit) {
            setStatusNotice(
              "オフセット元の図形（線分 / ポリライン / 矩形 / 円 / 円弧）を選択してください。"
            );
            return;
          }
          setOffsetSourceId(hit.id);
          setStatusNotice(
            "配置する側へカーソルを動かし、距離を入力してEnterまたはクリックで確定してください。"
          );
          requestAnimationFrame(() => {
            offsetInputRef.current?.focus();
            offsetInputRef.current?.select();
          });
          return;
        }
        const src = doc.entities.find((e) => e.id === offsetSourceId);
        setOffsetSourceId(null);
        if (!src) return;
        const created = createOffsetEntity(
          src,
          offsetDistMm,
          pt,
          `ofs-${Date.now()}`,
          doc.activeLayerId
        );
        if (created) {
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [...prev.entities, created],
          }));
        }
        completeOperationAndReturnToSelect("offset");
        return;
      }

      if (tool === "fillet") {
        const hit = pickEntity();
        if (!hit || hit.type !== "line") {
          setStatusNotice("フィレットする2本の線分を順にクリックしてください。");
          return;
        }
        if (!filletFirstLineId) {
          setFilletFirstLineId(hit.id);
          setFilletFirstPickPt(pt);
          setStatusNotice("2本目の線分をクリックしてください。");
          return;
        }
        const first = doc.entities.find(
          (e) => e.id === filletFirstLineId && e.type === "line"
        ) as LineEntity | undefined;
        const firstHint = filletFirstPickPt || undefined;
        setFilletFirstLineId(null);
        setFilletFirstPickPt(null);
        if (!first || first.id === hit.id) return;
        const res = applyFilletBetweenLines(
          first,
          hit,
          filletRadiusMm,
          `flt-${Date.now()}`,
          firstHint,
          pt
        );
        if (!res) {
          setStatusNotice("平行またはフィレット半径が大きすぎます。");
          return;
        }
        commitDocUpdate((prev) => ({
          ...prev,
          entities: [
            ...prev.entities.map((e) =>
              e.id === first.id
                ? res.updatedA
                : e.id === hit.id
                  ? res.updatedB
                  : e
            ),
            ...(res.filletArc ? [res.filletArc] : []),
          ],
        }));
        completeOperationAndReturnToSelect("fillet");
        return;
      }

      if (tool === "chamfer") {
        const hit = pickEntity();
        if (!hit || hit.type !== "line") {
          setStatusNotice("面取りする2本の線分を順にクリックしてください。");
          return;
        }
        if (!chamferFirstPick) {
          setChamferFirstPick({ id: hit.id, pt });
          setStatusNotice("接続する2本目の線分をクリックしてください。");
          return;
        }
        const first = doc.entities.find(
          (e) => e.id === chamferFirstPick.id && e.type === "line"
        ) as LineEntity | undefined;
        const firstHint = chamferFirstPick.pt;
        setChamferFirstPick(null);
        if (!first || first.id === hit.id) return;
        const res = applyChamferBetweenLines(
          first,
          hit,
          chamferDistAMm,
          chamferDistBMm,
          `cha-${Date.now()}`,
          firstHint,
          pt
        );
        if (!res) {
          setStatusNotice("平行または面取り距離が線分長を超えています。");
          return;
        }
        commitDocUpdate((prev) => ({
          ...prev,
          entities: [
            ...prev.entities.map((e) =>
              e.id === first.id
                ? res.updatedA
                : e.id === hit.id
                  ? res.updatedB
                  : e
            ),
            ...(res.chamferLine ? [res.chamferLine] : []),
          ],
        }));
        completeOperationAndReturnToSelect("chamfer");
        setStatusNotice("面取りを適用しました。");
        return;
      }

      if (tool === "mirror") {
        if (selectedIds.size === 0) {
          const hit = pickEntity();
          if (hit) {
            setSelectedIds((prev) => {
              const next = new Set(prev);
              if (additiveSelect && next.has(hit.id)) next.delete(hit.id);
              else next.add(hit.id);
              return next;
            });
          }
          return;
        }
        if (draftPoints.length === 0) {
          setDraftPoints([pt]);
          resetDynamicInput();
          return;
        }
        const axisA = draftPoints[0];
        if (dist2D(axisA, pt) < 1) return;
        const sources = doc.entities.filter((e) => selectedIds.has(e.id));
        const mirrored = sources.map((ent, idx) =>
          mirrorEntityAcrossAxis(ent, axisA, pt, `mir-${Date.now()}-${idx}`)
        );
        commitDocUpdate((prev) => ({
          ...prev,
          entities: mirrorKeepSource
            ? [...prev.entities, ...mirrored]
            : [
                ...prev.entities.filter((e) => !selectedIds.has(e.id)),
                ...mirrored,
              ],
        }));
        setSelectedIds(new Set(mirrored.map((m) => m.id)));
        completeOperationAndReturnToSelect("mirror");
        setStatusNotice(
          `${mirrored.length}件の図形を鏡像${mirrorKeepSource ? "複写" : "反転"}しました。`
        );
        return;
      }

      if (tool === "array") {
        if (selectedIds.size === 0) {
          const hit = pickEntity();
          if (hit) {
            setSelectedIds((prev) => {
              const next = new Set(prev);
              if (additiveSelect && next.has(hit.id)) next.delete(hit.id);
              else next.add(hit.id);
              return next;
            });
          }
          return;
        }
        if (arrayMode === "rectangular") {
          executeRectangularArraySelected();
          return;
        }
        const sources = doc.entities.filter((e) => selectedIds.has(e.id));
        const copies = createPolarArray(
          sources,
          {
            center: pt,
            count: arrayPolarCount,
            totalAngleDeg: arrayPolarAngleDeg,
            rotateItems: arrayPolarRotate,
          },
          `parr-${Date.now()}`
        );
        if (copies.length === 0) {
          setStatusNotice("円形配列の個数には2以上を指定してください。");
          return;
        }
        commitDocUpdate((prev) => ({
          ...prev,
          entities: [...prev.entities, ...copies],
        }));
        completeOperationAndReturnToSelect("array");
        setStatusNotice(
          `円形配列（${arrayPolarCount}個）で${copies.length}件複写しました。`
        );
        return;
      }

      if (tool === "explode") {
        if (selectedIds.size > 0 && executeExplodeForIds(selectedIds)) {
          return;
        }
        const hit = pickEntity();
        if (
          hit &&
          (hit.type === "rect" ||
            hit.type === "polyline" ||
            hit.type === "polygon")
        ) {
          executeExplodeForIds(new Set([hit.id]));
        } else {
          setStatusNotice(
            "分解対象の矩形 / ポリライン / 正多角形をクリックしてください。"
          );
        }
        return;
      }

      if (tool === "join") {
        const hit = pickEntity();
        if (
          hit &&
          (hit.type === "line" || (hit.type === "polyline" && !hit.closed))
        ) {
          const next = new Set(selectedIds);
          if (next.has(hit.id)) next.delete(hit.id);
          else next.add(hit.id);
          setSelectedIds(next);
          if (next.size >= 2) {
            setStatusNotice(
              `${next.size}本選択中: 下部バーの「結合実行」でポリライン化できます。`
            );
          }
        } else {
          setStatusNotice("結合する線分を順にクリックして選択してください。");
        }
        return;
      }

      if (tool === "envelope") {
        // Envelope acts on currently selected wall lines
        const chosenLines = doc.entities.filter(
          (e): e is LineEntity => selectedIds.has(e.id) && e.type === "line"
        );
        if (chosenLines.length < 4) {
          setStatusNotice(
            "包絡処理は選択ツールで交差する平行壁線（4本以上）を選択してから実行してください。"
          );
          return;
        }
        const cleaned = applyWallEnvelopeClean(chosenLines);
        const chosenIds = new Set(chosenLines.map((l) => l.id));
        commitDocUpdate((prev) => ({
          ...prev,
          entities: [
            ...prev.entities.filter((e) => !chosenIds.has(e.id)),
            ...cleaned,
          ],
        }));
        completeOperationAndReturnToSelect("envelope");
        setStatusNotice("交差壁の包絡中抜き処理を適用しました。");
        return;
      }

      const newId = `ent-${Date.now()}-${Math.floor(Math.random() * 999)}`;
      const layerId = activeLayer?.id || doc.layers[0]?.id || "layer-0";

      if (tool === "text") {
        const hit = pickEntity();
        if (hit && hit.type === "text") {
          const hitLayer = layerMap.get(hit.layerId);
          if (hitLayer?.locked) {
            setStatusNotice(`レイヤー「${hitLayer.name}」がロックされています。`);
            return;
          }
          setSelectedIds(new Set([hit.id]));
          openInlineTextForEntity(hit);
          return;
        }
        openInlineTextCreateAt(pt);
        return;
      }

      resetDynamicInput();

      if (tool === "line" || tool === "gridAxis") {
        if (draftPoints.length === 0) {
          setDraftPoints([pt]);
        } else {
          const p1 = draftPoints[0];
          setDraftPoints([]);
          if (dist2D(p1, pt) < 1) return;
          const finishedTool = tool;
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [
              ...prev.entities,
              finishedTool === "line"
                ? {
                    id: newId,
                    type: "line",
                    layerId,
                    color: "BYLAYER",
                    lineStyle: "BYLAYER",
                    lineWidth: 0,
                    p1,
                    p2: pt,
                  }
                : {
                    id: newId,
                    type: "gridAxis",
                    layerId,
                    color: "BYLAYER",
                    lineStyle: "BYLAYER",
                    lineWidth: 0,
                    p1,
                    p2: pt,
                    label: axisLabelInput || "X1",
                  },
            ],
          }));
          completeOperationAndReturnToSelect(finishedTool);
        }
        return;
      }

      if (tool === "rect" && rectMode === "rotated") {
        if (draftPoints.length < 2) {
          if (draftPoints.length === 1 && dist2D(draftPoints[0], pt) < 2) {
            return;
          }
          setDraftPoints((prev) => [...prev, pt]);
        } else {
          const rotPts = computeRotatedRectPoints(
            draftPoints[0],
            draftPoints[1],
            pt
          );
          if (!rotPts) return;
          setDraftPoints([]);
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [
              ...prev.entities,
              {
                id: newId,
                type: "polyline",
                layerId,
                color: "BYLAYER",
                lineStyle: "BYLAYER",
                lineWidth: 0,
                points: rotPts,
                closed: true,
              },
            ],
          }));
          completeOperationAndReturnToSelect("rect");
        }
        return;
      }

      if (tool === "rect" || tool === "cloud" || tool === "hatch") {
        if (draftPoints.length === 0) {
          setDraftPoints([pt]);
        } else {
          const p1 = draftPoints[0];
          setDraftPoints([]);
          const x = Math.min(p1.x, pt.x);
          const y = Math.min(p1.y, pt.y);
          const width = Math.abs(pt.x - p1.x);
          const height = Math.abs(pt.y - p1.y);
          if (width < 2 || height < 2) return;
          const finishedTool = tool;
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [
              ...prev.entities,
              finishedTool === "rect"
                ? {
                    id: newId,
                    type: "rect",
                    layerId,
                    color: "BYLAYER",
                    lineStyle: "BYLAYER",
                    lineWidth: 0,
                    x,
                    y,
                    width,
                    height,
                  }
                : finishedTool === "cloud"
                  ? {
                      id: newId,
                      type: "cloud",
                      layerId,
                      color: "#ea580c",
                      lineStyle: "solid",
                      lineWidth: 1.5,
                      x,
                      y,
                      width,
                      height,
                      note: "変更確認",
                    }
                  : {
                      id: newId,
                      type: "hatch",
                      layerId,
                      color: "BYLAYER",
                      lineStyle: "BYLAYER",
                      lineWidth: 0,
                      x,
                      y,
                      width,
                      height,
                      pattern: hatchPattern,
                      pitch: 200,
                    },
            ],
          }));
          completeOperationAndReturnToSelect(finishedTool);
        }
        return;
      }

      if (tool === "circle") {
        if (circleMode === "ttr" || circleMode === "ttt") {
          const hit = pickEntity();
          if (!hit || (hit.type !== "line" && hit.type !== "gridAxis")) {
            setStatusNotice("接線として使用する線分をクリックしてください。");
            return;
          }
          if (tangentPicks.some((p) => p.id === hit.id)) {
            setStatusNotice("異なる線分をクリックしてください。");
            return;
          }
          const nextPicks = [...tangentPicks, { id: hit.id, pt }];
          if (circleMode === "ttr") {
            if (nextPicks.length < 2) {
              setTangentPicks(nextPicks);
              return;
            }
            const lA = doc.entities.find((e) => e.id === nextPicks[0].id);
            const lB = hit;
            setTangentPicks([]);
            if (
              !lA ||
              (lA.type !== "line" && lA.type !== "gridAxis")
            ) {
              return;
            }
            const solved = computeCircleTangentTangentRadius(
              lA,
              lB,
              ttrRadiusMm,
              nextPicks[0].pt,
              nextPicks[1].pt
            );
            if (!solved) {
              setStatusNotice("指定半径で2線分に接する円を作成できません。");
              return;
            }
            commitDocUpdate((prev) => ({
              ...prev,
              entities: [
                ...prev.entities,
                {
                  id: newId,
                  type: "circle",
                  layerId,
                  color: "BYLAYER",
                  lineStyle: "BYLAYER",
                  lineWidth: 0,
                  center: solved.center,
                  radius: solved.radius,
                },
              ],
            }));
            completeOperationAndReturnToSelect("circle");
            setStatusNotice(`2接線円（R=${solved.radius}mm）を作図しました。`);
            return;
          }

          // TTT (3 tangents)
          if (nextPicks.length < 3) {
            setTangentPicks(nextPicks);
            return;
          }
          const lA = doc.entities.find((e) => e.id === nextPicks[0].id);
          const lB = doc.entities.find((e) => e.id === nextPicks[1].id);
          const lC = hit;
          setTangentPicks([]);
          if (
            !lA ||
            !lB ||
            (lA.type !== "line" && lA.type !== "gridAxis") ||
            (lB.type !== "line" && lB.type !== "gridAxis")
          ) {
            return;
          }
          const solved = computeCircleThreeTangents(
            lA,
            lB,
            lC,
            nextPicks[0].pt,
            nextPicks[1].pt,
            nextPicks[2].pt
          );
          if (!solved) {
            setStatusNotice("選択した3線分に接する円を計算できません。");
            return;
          }
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [
              ...prev.entities,
              {
                id: newId,
                type: "circle",
                layerId,
                color: "BYLAYER",
                lineStyle: "BYLAYER",
                lineWidth: 0,
                center: solved.center,
                radius: solved.radius,
              },
            ],
          }));
          completeOperationAndReturnToSelect("circle");
          setStatusNotice(`3接線円（R=${solved.radius}mm）を作図しました。`);
          return;
        }

        if (circleMode === "three_point") {
          if (draftPoints.length < 2) {
            setDraftPoints((prev) => [...prev, pt]);
            return;
          }
          const solved = computeCircleThreePoints(
            draftPoints[0],
            draftPoints[1],
            pt
          );
          if (!solved) {
            setStatusNotice("同一直線上の3点からは円を作成できません。");
            return;
          }
          setDraftPoints([]);
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [
              ...prev.entities,
              {
                id: newId,
                type: "circle",
                layerId,
                color: "BYLAYER",
                lineStyle: "BYLAYER",
                lineWidth: 0,
                center: solved.center,
                radius: solved.radius,
              },
            ],
          }));
          completeOperationAndReturnToSelect("circle");
          return;
        }

        if (draftPoints.length === 0) {
          setDraftPoints([pt]);
          return;
        }
        const p1 = draftPoints[0];
        setDraftPoints([]);
        const solved =
          circleMode === "two_point"
            ? computeCircleTwoPoints(p1, pt)
            : circleMode === "center_diameter"
              ? {
                  center: p1,
                  radius: Math.round((dist2D(p1, pt) / 2) * 10) / 10,
                }
              : {
                  center: p1,
                  radius: Math.round(dist2D(p1, pt) * 10) / 10,
                };
        if (!solved || solved.radius < 2) return;
        commitDocUpdate((prev) => ({
          ...prev,
          entities: [
            ...prev.entities,
            {
              id: newId,
              type: "circle",
              layerId,
              color: "BYLAYER",
              lineStyle: "BYLAYER",
              lineWidth: 0,
              center: solved.center,
              radius: solved.radius,
            },
          ],
        }));
        completeOperationAndReturnToSelect("circle");
        return;
      }

      if (tool === "polygon") {
        if (draftPoints.length === 0) {
          setDraftPoints([pt]);
        } else {
          const center = draftPoints[0];
          setDraftPoints([]);
          const radius = Math.round(dist2D(center, pt) * 10) / 10;
          if (radius < 2) return;
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [
              ...prev.entities,
              {
                id: newId,
                type: "polygon",
                layerId,
                color: "BYLAYER",
                lineStyle: "BYLAYER",
                lineWidth: 0,
                center,
                radius,
                sides: Math.max(3, polygonSides),
                polygonMode,
              },
            ],
          }));
          completeOperationAndReturnToSelect("polygon");
        }
        return;
      }

      if (tool === "arc") {
        if (draftPoints.length < 2) {
          setDraftPoints((prev) => [...prev, pt]);
        } else {
          const computed =
            arcMode === "three_point"
              ? computeArcThreePoints(draftPoints[0], draftPoints[1], pt)
              : arcMode === "start_center_end"
                ? computeArcStartCenterEnd(draftPoints[0], draftPoints[1], pt)
                : computeArcStartEndRadius(
                    draftPoints[0],
                    draftPoints[1],
                    arcRadiusMm,
                    pt
                  );
          if (!computed) {
            setStatusNotice(
              arcMode === "start_end_radius"
                ? "指定した半径が始点と終点の距離の半分より小さいため作図できません。"
                : "指定した3点から円弧を計算できません。"
            );
            return;
          }
          setDraftPoints([]);
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [
              ...prev.entities,
              {
                id: newId,
                type: "arc",
                layerId,
                color: "BYLAYER",
                lineStyle: "BYLAYER",
                lineWidth: 0,
                center: computed.center,
                radius: computed.radius,
                startAngle: computed.startAngle,
                endAngle: computed.endAngle,
              },
            ],
          }));
          completeOperationAndReturnToSelect("arc");
        }
        return;
      }

      if (tool === "polyline") {
        setDraftPoints((prev) => [...prev, pt]);
        return;
      }

      if (tool === "dimension") {
        if (draftPoints.length < 2) {
          setDraftPoints((prev) => [...prev, pt]);
        } else {
          const [p1, p2] = draftPoints;
          setDraftPoints([]);
          const offset =
            dimMode === "vertical" ? pt.x - p1.x : pt.y - p1.y;
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [
              ...prev.entities,
              {
                id: newId,
                type: "dimension",
                layerId,
                color: "BYLAYER",
                lineStyle: "BYLAYER",
                lineWidth: 0,
                dimMode,
                p1,
                p2,
                offset: offset || -450,
              },
            ],
          }));
          completeOperationAndReturnToSelect("dimension");
        }
        return;
      }

      if (tool === "leader") {
        if (draftPoints.length < 2) {
          setDraftPoints((prev) => [...prev, pt]);
        } else {
          const [arrowTip, elbow] = draftPoints;
          setDraftPoints([]);
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [
              ...prev.entities,
              {
                id: newId,
                type: "leader",
                layerId,
                color: "BYLAYER",
                lineStyle: "BYLAYER",
                lineWidth: 0,
                arrowTip,
                elbow,
                landing: pt,
                text: textContentInput || "施工注記",
              },
            ],
          }));
          completeOperationAndReturnToSelect("leader");
        }
      }
    },
    [
      activeLayer,
      placingCustomQrPos,
      tool,
      awaitingCopyBasePoint,
      doc,
      spatialIndex,
      selectedIds,
      clipboard,
      commitDocUpdate,
      completeOperationAndReturnToSelect,
      measurePts,
      vp.zoom,
      offsetSourceId,
      offsetDistMm,
      isJwwStyle,
      jwwScaleFactor,
      jwwAngleDeg,
      filletFirstLineId,
      filletFirstPickPt,
      filletRadiusMm,
      chamferFirstPick,
      chamferDistAMm,
      chamferDistBMm,
      mirrorKeepSource,
      arrayMode,
      arrayPolarCount,
      arrayPolarAngleDeg,
      arrayPolarRotate,
      executeRectangularArraySelected,
      executeExplodeForIds,
      openInlineTextForEntity,
      openInlineTextCreateAt,
      rectMode,
      circleMode,
      tangentPicks,
      ttrRadiusMm,
      arcMode,
      arcRadiusMm,
      textContentInput,
      draftPoints,
      axisLabelInput,
      hatchPattern,
      polygonSides,
      polygonMode,
      dimMode,
      resetDynamicInput,
    ]
  );

  // Direct Numeric Input commit (e.g. length "3600", relative "@1200,800", or absolute "0,4800")
  const executeNumericInput = useCallback(
    (rawInput: string) => {
      const val = rawInput.trim();
      if (!val) return;

      if (val.startsWith("@") && val.includes(",") && draftPoints.length > 0) {
        const [dxStr, dyStr] = val.slice(1).split(",");
        const base = draftPoints[draftPoints.length - 1];
        const target = {
          x: base.x + (Number(dxStr) || 0),
          y: base.y + (Number(dyStr) || 0),
        };
        commitCanvasPoint(target);
        setNumericBuffer("");
        return;
      }

      if (val.includes(",")) {
        const [xStr, yStr] = val.split(",");
        const target = {
          x: Number(xStr) || 0,
          y: Number(yStr) || 0,
        };
        commitCanvasPoint(target);
        setNumericBuffer("");
        return;
      }

      // Single distance value along current cursor vector from last draft point
      const dist = Number(val);
      if (!Number.isNaN(dist) && dist > 0 && draftPoints.length > 0) {
        const base = draftPoints[draftPoints.length - 1];
        const cw = cursorWorldRef.current;
        const dx = cw.x - base.x;
        const dy = cw.y - base.y;
        const len = Math.hypot(dx, dy);
        const ux = len > 1e-4 ? dx / len : 1;
        const uy = len > 1e-4 ? dy / len : 0;
        commitCanvasPoint({
          x: Math.round((base.x + ux * dist) * 10) / 10,
          y: Math.round((base.y + uy * dist) * 10) / 10,
        });
        setNumericBuffer("");
      }
    },
    [draftPoints, commitCanvasPoint]
  );

  const activateToolOrCommand = useCallback(
    (
      target: Exclude<CadTool, "pasteBase"> | "ZOOM_FIT",
      viaRepeat = false
    ) => {
      if (inlineTextSessionRef.current) {
        commitInlineTextSession();
      }
      setCommandInput("");
      setDraftPoints([]);
      resetDynamicInput();
      setOffsetSourceId(null);
      setFilletFirstLineId(null);
      setFilletFirstPickPt(null);
      setChamferFirstPick(null);
      setTangentPicks([]);
      setAwaitingCopyBasePoint(false);
      setPlacingCustomQrPos(false);

      if (target === "ZOOM_FIT") {
        handleZoomFit();
        setStatusNotice("全体表示（ズームフィット）を実行しました。");
        return;
      }

      if (target !== "select") {
        setLastTool(target);
      }
      if (target === "measure") {
        setMeasurePts([]);
      }

      if (target === "explode" && selectedIds.size > 0) {
        if (executeExplodeForIds(selectedIds)) {
          return;
        }
      }

      if (target === "join" && selectedIds.size >= 2) {
        if (executeJoinForIds(selectedIds)) {
          return;
        }
      }

      if (target === "envelope") {
        const chosenLines = doc.entities.filter(
          (e): e is LineEntity => selectedIds.has(e.id) && e.type === "line"
        );
        if (chosenLines.length >= 4) {
          const cleaned = applyWallEnvelopeClean(chosenLines);
          const chosenIds = new Set(chosenLines.map((l) => l.id));
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [
              ...prev.entities.filter((e) => !chosenIds.has(e.id)),
              ...cleaned,
            ],
          }));
          setTool("select");
          setStatusNotice("選択壁線の包絡処理を実行しました。");
          return;
        }
      }

      setTool(target);
      if (viaRepeat) {
        const def = CAD_TOOL_DEFINITIONS.find((d) => d.id === target);
        if (def) {
          setStatusNotice(`直前コマンド再実行: ${def.label} [${def.shortcut}]`);
        }
      }
    },
    [
      commitInlineTextSession,
      resetDynamicInput,
      handleZoomFit,
      doc.entities,
      selectedIds,
      commitDocUpdate,
      executeExplodeForIds,
      executeJoinForIds,
    ]
  );

  const executeCommandAliasInput = useCallback(
    (rawText: string): boolean => {
      const cleaned = rawText.trim();
      if (!cleaned) return false;
      const resolved = resolveCommandAlias(cleaned);
      if (!resolved) {
        setStatusNotice(`未登録のコマンドエイリアス: "${cleaned.toUpperCase()}"`);
        setCommandInput("");
        return false;
      }
      activateToolOrCommand(resolved, false);
      const def =
        resolved === "ZOOM_FIT"
          ? null
          : CAD_TOOL_DEFINITIONS.find((d) => d.id === resolved);
      if (def) {
        setStatusNotice(`コマンド実行: ${def.label} [${def.shortcut}]`);
      }
      return true;
    },
    [activateToolOrCommand]
  );

  // Unified Right-Click & Escape handler: clears Dynamic Input locks & cancels start point, commits 2+ pt polyline, clears selection, or returns to Select tool
  const handleCancelOrFinishCurrentOp = useCallback(() => {
    if (inlineTextSessionRef.current) {
      cancelInlineTextSession();
      return;
    }
    if (pinAddMode) {
      setPinAddMode(false);
      setPendingPinPoint(null);
      setStatusNotice("コメント追加モードを終了しました。");
      return;
    }
    if (commandInput.trim() !== "") {
      setCommandInput("");
    }

    // If Dynamic Input has an active lock, Esc/Right-click cancels both the lock and the start point
    if (dynDistLocked || dynAngleLocked) {
      resetDynamicInput();
      setDraftPoints([]);
      setMeasurePts([]);
      return;
    }

    if (tool === "polyline" && draftPoints.length >= 2) {
      const pts = [...draftPoints];
      const targetLayerId = activeLayer?.id || doc.layers[0]?.id || "layer-0";
      commitDocUpdate((prev) => ({
        ...prev,
        entities: [
          ...prev.entities,
          {
            id: `pl-${Date.now()}`,
            type: "polyline",
            layerId: targetLayerId,
            color: "BYLAYER",
            lineStyle: "BYLAYER",
            lineWidth: 0,
            points: pts,
          },
        ],
      }));
      completeOperationAndReturnToSelect("polyline");
      setStatusNotice(`ポリライン（${pts.length}頂点）を確定しました。`);
      return;
    }

    if (
      draftPoints.length > 0 ||
      offsetSourceId !== null ||
      filletFirstLineId !== null ||
      chamferFirstPick !== null ||
      tangentPicks.length > 0 ||
      awaitingCopyBasePoint ||
      placingCustomQrPos ||
      measurePts.length > 0 ||
      numericBuffer !== ""
    ) {
      setDraftPoints([]);
      resetDynamicInput();
      setOffsetSourceId(null);
      setFilletFirstLineId(null);
      setFilletFirstPickPt(null);
      setChamferFirstPick(null);
      setTangentPicks([]);
      setAwaitingCopyBasePoint(false);
      setPlacingCustomQrPos(false);
      setMeasurePts([]);
      setNumericBuffer("");
      setLoupeActive(false);
      return;
    }

    if (
      tool === "move" ||
      tool === "copy" ||
      tool === "mirror" ||
      tool === "array"
    ) {
      setTool("select");
      return;
    }

    if (selectedIds.size > 0) {
      setSelectedIds(new Set());
      return;
    }

    if (tool !== "select") {
      setTool("select");
    }
  }, [
    cancelInlineTextSession,
    commandInput,
    dynDistLocked,
    dynAngleLocked,
    resetDynamicInput,
    completeOperationAndReturnToSelect,
    tool,
    pinAddMode,
    draftPoints,
    activeLayer?.id,
    doc.layers,
    commitDocUpdate,
    offsetSourceId,
    filletFirstLineId,
    chamferFirstPick,
    tangentPicks.length,
    awaitingCopyBasePoint,
    placingCustomQrPos,
    measurePts.length,
    numericBuffer,
    selectedIds.size,
  ]);

  const statusGuideText = useMemo(() => {
    if (pinAddMode) {
      return "コメント追加ON: 図面上の指摘位置をクリックまたはタップして番号付きピンを配置 / 右クリック・Escで解除";
    }
    if (isViewMode) {
      return "閲覧モード: ドラッグ・ホイール・2本指ピンチでパン/ズーム / [F]キー:全体表示 / コメント一覧の「コメント追加」でピンを配置";
    }
    if (isJwwStyle) {
      if (tool === "select") {
        return "範囲選択: 左→右で包含 / 右→左で交差（右クリック: 端点と交点読取 / 両ボタンドラッグ: 拡大縮小とパン）";
      }
      if (tool === "move") {
        if (selectedIds.size === 0) return "移動する図形を選択してください";
        return draftPoints.length === 0 ? "基点を指示" : "移動先を指示";
      }
      if (tool === "copy") {
        if (selectedIds.size === 0) return "複写する図形を選択してください";
        return draftPoints.length === 0 ? "基点を指示" : "複写先を指示";
      }
      if (tool === "line") {
        return draftPoints.length === 0
          ? "始点を指示（右クリックで端点と交点読取）"
          : "終点を指示（右クリックで端点と交点読取）";
      }
      if (tool === "measure") {
        return measurePts.length === 0
          ? "始点を指示"
          : measurePts.length === 1
            ? "終点を指示"
            : "ピンをドラッグして距離を微調整できます";
      }
      if (draftPoints.length === 0) return "始点を指示";
      return "次点を指示";
    }
    return resolveToolStatusGuide(tool, {
      draftPointCount: draftPoints.length,
      hasOffsetSource: offsetSourceId !== null,
      hasFilletFirst: filletFirstLineId !== null,
      hasChamferFirst: chamferFirstPick !== null,
      awaitingCopyBasePoint,
      placingCustomQrPos,
      measurePointCount: measurePts.length,
      selectedCount: selectedIds.size,
      lastTool,
      circleSubMode: circleMode,
      arcSubMode: arcMode,
      rectSubMode: rectMode,
      arraySubMode: arrayMode,
      tangentPickCount: tangentPicks.length,
      inlineTextEditing: inlineTextSession !== null,
    });
  }, [
    isViewMode,
    isJwwStyle,
    pinAddMode,
    tool,
    draftPoints.length,
    offsetSourceId,
    filletFirstLineId,
    chamferFirstPick,
    awaitingCopyBasePoint,
    placingCustomQrPos,
    measurePts.length,
    selectedIds.size,
    lastTool,
    circleMode,
    arcMode,
    rectMode,
    arrayMode,
    tangentPicks.length,
    inlineTextSession,
  ]);

  // PC Keyboard Shortcuts, F3/F8 Function Keys, F Zoom-Fit, Dynamic Input Tab/Digits, Command Aliases, & Idle Enter/Space Repeat
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Suspend global CAD shortcuts completely while inline text editor or format bar is active
      if (inlineTextSessionRef.current !== null) {
        return;
      }

      // View Mode: allow only F (Zoom Fit) and Escape (cancel pin add) when not typing in an input
      if (isViewMode) {
        if (isInputFocused) return;
        if (e.key === "Escape") {
          e.preventDefault();
          setPinAddMode(false);
          setPendingPinPoint(null);
          return;
        }
        if (
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          (e.key === "f" || e.key === "F")
        ) {
          e.preventDefault();
          handleZoomFit();
          setStatusNotice("全体表示 [F] を実行しました。");
        }
        return;
      }

      // F3 (Object Snap Toggle) & F8 (Ortho Toggle) work universally in Edit mode
      if (e.key === "F3") {
        e.preventDefault();
        setSnapEnabled((prev) => {
          const next = !prev;
          setStatusNotice(`オブジェクトスナップ [F3]: ${next ? "ON" : "OFF"}`);
          return next;
        });
        return;
      }
      if (e.key === "F8") {
        e.preventDefault();
        setOrthoToggle((prev) => {
          const next = !prev;
          setStatusNotice(`直交モード [F8]: ${next ? "ON" : "OFF"}`);
          return next;
        });
        return;
      }
      if (e.key === "F2" && selectedIds.size === 1 && !isInputFocused) {
        const onlyId = Array.from(selectedIds)[0];
        const ent = doc.entities.find((item) => item.id === onlyId);
        if (ent && ent.type === "text") {
          const lyr = doc.layers.find((l) => l.id === ent.layerId);
          if (!lyr?.locked) {
            e.preventDefault();
            openInlineTextForEntity(ent);
            return;
          }
        }
      }

      const activeEl = document.activeElement;
      const isCmdFocused = activeEl === commandInputRef.current;
      const isDynFocused =
        activeEl === dynDistInputRef.current ||
        activeEl === dynAngleInputRef.current ||
        activeEl === offsetInputRef.current;

      // Let dedicated input handlers process keys when command box or dynamic input box has explicit DOM focus
      if (isCmdFocused || isDynFocused) {
        return;
      }

      if (e.code === "Space" && !isInputFocused) {
        if (!spacePressedRef.current) {
          spaceUsedForPanRef.current = false;
        }
        spacePressedRef.current = true;
      }

      if (!shortcutsEnabled || isInputFocused) return;

      // Never intercept browser/OS reserved Ctrl/Meta shortcuts except standard Undo/Redo
      if (e.ctrlKey || e.metaKey || e.altKey) {
        if (e.ctrlKey || e.metaKey) {
          const lower = e.key.toLowerCase();
          if (lower === "z" && !e.shiftKey) {
            e.preventDefault();
            handleUndo();
          } else if (lower === "y" || (lower === "z" && e.shiftKey)) {
            e.preventDefault();
            handleRedo();
          }
        }
        return;
      }

      // Instant 1-key "F" shortcut for Zoom-Fit when command buffer & numeric buffer are idle
      if (
        (e.key === "f" || e.key === "F") &&
        commandInput === "" &&
        numericBuffer === "" &&
        dynamicAnchorPt === null
      ) {
        e.preventDefault();
        handleZoomFit();
        setStatusNotice("全体表示 [F] を実行しました。");
        return;
      }

      // Tab key during active Dynamic Input toggles Distance (mm) <-> Angle (°)
      if (e.key === "Tab" && dynamicAnchorPt !== null) {
        e.preventDefault();
        setDynActiveField((prev) =>
          prev === "distance" ? "angle" : "distance"
        );
        return;
      }

      // "/" immediately focuses the bottom command alias input
      if (e.key === "/") {
        e.preventDefault();
        commandInputRef.current?.focus();
        commandInputRef.current?.select();
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        handleCancelOrFinishCurrentOp();
        return;
      }

      // Space executes typed command alias immediately if command buffer is non-empty
      if (e.code === "Space" && commandInput.trim() !== "") {
        e.preventDefault();
        spaceUsedForPanRef.current = true;
        executeCommandAliasInput(commandInput);
        return;
      }

      if (e.key === "Enter") {
        e.preventDefault();
        // 1. Execute typed command alias (e.g. L, PL, REC, C, A, O, TR, F, M, CO, Z)
        if (commandInput.trim() !== "") {
          executeCommandAliasInput(commandInput);
          return;
        }
        // 2. Relative/coordinate numeric buffer (e.g. @1200,800)
        if (numericBuffer.trim() !== "") {
          executeNumericInput(numericBuffer);
          return;
        }
        // 3. Polyline finish when 2+ points and no dynamic lock is awaiting commit -> auto-return to Select
        if (
          tool === "polyline" &&
          draftPoints.length >= 2 &&
          !dynDistLocked &&
          !dynAngleLocked
        ) {
          const pts = [...draftPoints];
          const targetLayerId =
            activeLayer?.id || doc.layers[0]?.id || "layer-0";
          commitDocUpdate((prev) => ({
            ...prev,
            entities: [
              ...prev.entities,
              {
                id: `pl-${Date.now()}`,
                type: "polyline",
                layerId: targetLayerId,
                color: "BYLAYER",
                lineStyle: "BYLAYER",
                lineWidth: 0,
                points: pts,
              },
            ],
          }));
          completeOperationAndReturnToSelect("polyline");
          setStatusNotice(`ポリライン（${pts.length}頂点）を確定しました。`);
          return;
        }
        // 4. Commit active Dynamic Input point (Distance / Angle)
        if (dynamicAnchorPt !== null) {
          commitCanvasPoint(computeLiveDynamicState().effectiveTarget);
          return;
        }
        // 5. Idle Enter in Select mode -> Repeat Last Command (lastTool)
        if (tool === "select" && draftPoints.length === 0 && lastTool) {
          activateToolOrCommand(lastTool, true);
        }
        return;
      }

      // Backspace / Delete handling across command buffer, dynamic input, numeric buffer, and selected entities
      if (e.key === "Backspace") {
        if (commandInput !== "") {
          e.preventDefault();
          setCommandInput((prev) => prev.slice(0, -1));
          return;
        }
        if (dynamicAnchorPt !== null) {
          if (dynActiveField === "distance" && dynDistLocked) {
            e.preventDefault();
            setDynDistText((prev) => {
              const next = prev.slice(0, -1);
              if (!next) setDynDistLocked(false);
              return next;
            });
            return;
          }
          if (dynActiveField === "angle" && dynAngleLocked) {
            e.preventDefault();
            setDynAngleText((prev) => {
              const next = prev.slice(0, -1);
              if (!next) setDynAngleLocked(false);
              return next;
            });
            return;
          }
        }
        if (numericBuffer !== "") {
          e.preventDefault();
          setNumericBuffer((prev) => prev.slice(0, -1));
          return;
        }
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedIds.size > 0 && draftPoints.length === 0) {
          e.preventDefault();
          commitDocUpdate((prev) => ({
            ...prev,
            entities: prev.entities.filter((ent) => !selectedIds.has(ent.id)),
          }));
          setSelectedIds(new Set());
        }
        return;
      }

      // Dynamic Input numeric keystrokes when start point is active (and not typing @relative in numericBuffer)
      if (
        dynamicAnchorPt !== null &&
        commandInput === "" &&
        numericBuffer === "" &&
        /^[0-9.-]$/.test(e.key)
      ) {
        e.preventDefault();
        if (dynActiveField === "distance") {
          setDynDistText((prev) => (dynDistLocked ? prev + e.key : e.key));
          setDynDistLocked(true);
        } else {
          setDynAngleText((prev) => (dynAngleLocked ? prev + e.key : e.key));
          setDynAngleLocked(true);
        }
        return;
      }

      // Direct relative/coordinate buffer (e.g. @1200,800) or idle numeric entry
      if (commandInput === "" && /^[0-9.,@-]$/.test(e.key)) {
        setNumericBuffer((prev) => prev + e.key);
        return;
      }

      // Letter keys populate the bottom Command Alias buffer without needing focus switch
      if (/^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        setCommandInput((prev) => (prev + e.key.toUpperCase()).slice(0, 12));
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        const wasUsedForPan = spaceUsedForPanRef.current;
        spacePressedRef.current = false;
        spaceUsedForPanRef.current = false;

        const activeEl = document.activeElement;
        const isCmdOrDyn =
          activeEl === commandInputRef.current ||
          activeEl === dynDistInputRef.current ||
          activeEl === dynAngleInputRef.current ||
          activeEl === offsetInputRef.current;

        if (
          !isViewMode &&
          !wasUsedForPan &&
          shortcutsEnabled &&
          !isInputFocused &&
          !isCmdOrDyn &&
          commandInput.trim() === "" &&
          draftPoints.length === 0 &&
          tool === "select" &&
          lastTool
        ) {
          activateToolOrCommand(lastTool, true);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [
    isViewMode,
    handleZoomFit,
    shortcutsEnabled,
    isInputFocused,
    handleUndo,
    handleRedo,
    handleCancelOrFinishCurrentOp,
    dynamicAnchorPt,
    commandInput,
    executeCommandAliasInput,
    numericBuffer,
    executeNumericInput,
    tool,
    pinAddMode,
    draftPoints,
    dynDistLocked,
    dynAngleLocked,
    dynActiveField,
    activeLayer?.id,
    doc.entities,
    doc.layers,
    openInlineTextForEntity,
    commitDocUpdate,
    completeOperationAndReturnToSelect,
    commitCanvasPoint,
    computeLiveDynamicState,
    activateToolOrCommand,
    lastTool,
    selectedIds,
  ]);

  // Non-passive Canvas-only Wheel Zoom & 2-Finger Midpoint Pinch-Zoom / Pan (Dynamic minZoom/maxZoom)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (e: WheelEvent) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const stepFactor = e.ctrlKey
        ? Math.exp(-e.deltaY * 0.01)
        : e.deltaY < 0
          ? 1.15
          : 0.87;
      setVp((prev) => {
        const limits = computeDynamicZoomLimits(
          effectiveDoc,
          rect.width || 800,
          rect.height || 600,
          spatialIndex.getBounds()
        );
        const worldX = (sx - prev.panX) / prev.zoom;
        const worldY = (prev.panY - sy) / prev.zoom;
        const nextZoom = Math.max(
          limits.minZoom,
          Math.min(limits.maxZoom, prev.zoom * stepFactor)
        );
        return {
          zoom: nextZoom,
          panX: sx - worldX * nextZoom,
          panY: sy + worldY * nextZoom,
        };
      });
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      if (e.touches.length >= 2) {
        e.stopPropagation();
        const rect = canvas.getBoundingClientRect();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const curDist = Math.hypot(
          t1.clientX - t0.clientX,
          t1.clientY - t0.clientY
        );
        const curMidSx = (t0.clientX + t1.clientX) / 2 - rect.left;
        const curMidSy = (t0.clientY + t1.clientY) / 2 - rect.top;

        const prevDist = touchStateRef.current.pinchDist || curDist;
        const prevMidSx = touchStateRef.current.midSx ?? curMidSx;
        const prevMidSy = touchStateRef.current.midSy ?? curMidSy;

        const dMidX = curMidSx - prevMidSx;
        const dMidY = curMidSy - prevMidSy;
        if (Math.hypot(dMidX, dMidY) > 5 || Math.abs(curDist - prevDist) > 5) {
          touchStateRef.current.moved = true;
        }

        const ratio = prevDist > 1 ? curDist / prevDist : 1;
        touchStateRef.current.pinchDist = curDist;
        touchStateRef.current.midSx = curMidSx;
        touchStateRef.current.midSy = curMidSy;

        // 2本指の中心点（Midpoint）を基準に FitCAD キャンバス内のズーム倍率・パン座標のみを更新（動的最小ズーム対応）
        setVp((prev) => {
          const limits = computeDynamicZoomLimits(
            effectiveDoc,
            rect.width || 800,
            rect.height || 600,
            spatialIndex.getBounds()
          );
          const worldX = (prevMidSx - prev.panX) / prev.zoom;
          const worldY = (prev.panY - prevMidSy) / prev.zoom;
          const nextZoom = Math.max(
            limits.minZoom,
            Math.min(limits.maxZoom, prev.zoom * ratio)
          );
          return {
            zoom: nextZoom,
            panX: curMidSx - worldX * nextZoom,
            panY: curMidSy + worldY * nextZoom,
          };
        });
      }
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("touchmove", onTouchMove);
    };
  }, [effectiveDoc, spatialIndex]);

  // Direct imperative overlay painter (called on rAF during pointermove & after base canvas paint — ZERO React re-render)
  const drawOverlayNow = useCallback(() => {
    const t0 = performance.now();
    const oCanvas = overlayCanvasRef.current;
    const baseCanvas = canvasRef.current;
    if (!oCanvas || !baseCanvas?.parentElement) return;
    const parent = baseCanvas.parentElement;

    const dpr = window.devicePixelRatio || 1;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (w <= 0 || h <= 0) return;

    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (oCanvas.width !== targetW || oCanvas.height !== targetH) {
      oCanvas.width = targetW;
      oCanvas.height = targetH;
      oCanvas.style.width = `${w}px`;
      oCanvas.style.height = `${h}px`;
    }

    const ctx = oCanvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const dynState = computeLiveDynamicState();
    const targetWorld = dynState.effectiveTarget;
    const suppressToolOverlay =
      isViewMode ||
      isRightDragBlocked(
        rightDragMenuRef.current,
        lastRadialActionCloseTsRef.current
      );
    const previewEntity = suppressToolOverlay
      ? null
      : buildPreviewEntity(targetWorld);
    const previewEntities = suppressToolOverlay
      ? []
      : buildPreviewEntities(targetWorld);
    const dynamicRubberBand =
      !suppressToolOverlay && dynamicAnchorPt
        ? { from: dynamicAnchorPt, to: targetWorld }
        : null;
    const selectionMarquee =
      !suppressToolOverlay && marqueeRef.current.active
        ? {
            startScreen: marqueeRef.current.startScreen,
            currentScreen: marqueeRef.current.currentScreen,
          }
        : null;

    const effectiveSelectedIds =
      !isViewMode && tool === "offset" && offsetSourceId
        ? new Set([offsetSourceId])
        : isViewMode
          ? new Set<string>()
          : selectedIds;

    renderCadOverlayScene(ctx, w, h, effectiveDoc, vp, {
      darkCanvas: resolvedDark,
      hideBackgroundGrid: !showGrid,
      lineWidthMode,
      selectedIds: effectiveSelectedIds,
      previewEntity,
      previewEntities,
      dynamicRubberBand,
      selectionMarquee,
      measurePoints: measurePts,
      spatialIndex,
      activeSnap: suppressToolOverlay ? null : activeSnapRef.current,
      overlayComments,
      hoveredCommentId: hoveredCommentIdRef.current,
      activeCommentId,
      draggingCommentOverride: draggingPinRef.current
        ? {
            id: draggingPinRef.current.id,
            worldX: draggingPinRef.current.worldX,
            worldY: draggingPinRef.current.worldY,
          }
        : null,
      commentDisplayMode,
    });

    // Imperative DOM update: Bottom status bar X/Y coordinate readout (0 React re-renders)
    if (coordDisplayRef.current) {
      const displayPt = isViewMode ? cursorWorldRef.current : targetWorld;
      coordDisplayRef.current.textContent = `X:${displayPt.x.toFixed(1)} Y:${displayPt.y.toFixed(1)} mm`;
    }

    // Imperative DOM update: Floating Dynamic Input HUD position & unlocked numeric values (clamped inside canvas)
    if (!isViewMode && dynamicAnchorPt && dynHudRef.current) {
      const cs = cursorScreenRef.current;
      const hudPos = computeClampedCursorOverlayPosition(cs.x, cs.y, w, h, {
        width: dynHudRef.current.offsetWidth || 260,
        height: dynHudRef.current.offsetHeight || 34,
      });
      dynHudRef.current.style.left = `${hudPos.left}px`;
      dynHudRef.current.style.top = `${hudPos.top}px`;
      if (
        !dynDistLocked &&
        dynDistInputRef.current &&
        document.activeElement !== dynDistInputRef.current
      ) {
        dynDistInputRef.current.value = dynState.liveDistance.toFixed(1);
      }
      if (
        !dynAngleLocked &&
        dynAngleInputRef.current &&
        document.activeElement !== dynAngleInputRef.current
      ) {
        dynAngleInputRef.current.value = dynState.liveAngleDeg.toFixed(1);
      }
    }

    // Imperative DOM update: Offset cursor-following distance input HUD (clamped inside canvas)
    if (!isViewMode && tool === "offset" && offsetSourceId && offsetHudRef.current) {
      const cs = cursorScreenRef.current;
      const offsetPos = computeClampedCursorOverlayPosition(cs.x, cs.y, w, h, {
        width: offsetHudRef.current.offsetWidth || 256,
        height: offsetHudRef.current.offsetHeight || 34,
      });
      offsetHudRef.current.style.left = `${offsetPos.left}px`;
      offsetHudRef.current.style.top = `${offsetPos.top}px`;
    }

    // Imperative DOM update: Tablet Offset Magnifier Loupe position & canvas
    if (effectiveMode === "tablet" && loupeActive) {
      if (loupeContainerRef.current) {
        const cs = cursorScreenRef.current;
        loupeContainerRef.current.style.left = `${Math.max(12, cs.x - 150)}px`;
        loupeContainerRef.current.style.top = `${Math.max(12, cs.y - 160)}px`;
      }
      if (loupeCanvasRef.current) {
        const lCanvas = loupeCanvasRef.current;
        const lSize = 136;
        const lTarget = Math.round(lSize * dpr);
        if (lCanvas.width !== lTarget || lCanvas.height !== lTarget) {
          lCanvas.width = lTarget;
          lCanvas.height = lTarget;
        }
        const lCtx = lCanvas.getContext("2d");
        if (lCtx) {
          lCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const magZoom = vp.zoom * 2.4;
          const loupeVp: ViewportTransform = {
            zoom: magZoom,
            panX: lSize / 2 - targetWorld.x * magZoom,
            panY: lSize / 2 + targetWorld.y * magZoom,
          };
          renderCadScene(lCtx, lSize, lSize, effectiveDoc, loupeVp, {
            darkCanvas: resolvedDark,
            hideBackgroundGrid: !showGrid,
            lineWidthMode,
            selectedIds,
            previewEntity,
            previewEntities,
            measurePoints: measurePts,
            spatialIndex,
          });
          lCtx.strokeStyle = "#10b981";
          lCtx.lineWidth = 1.4;
          lCtx.beginPath();
          lCtx.moveTo(lSize / 2 - 16, lSize / 2);
          lCtx.lineTo(lSize / 2 + 16, lSize / 2);
          lCtx.moveTo(lSize / 2, lSize / 2 - 16);
          lCtx.lineTo(lSize / 2, lSize / 2 + 16);
          lCtx.stroke();
        }
      }
    }

    const elapsedMs = performance.now() - t0;
    overlayRenderCountRef.current += 1;
    oCanvas.dataset.renderCount = String(overlayRenderCountRef.current);
    oCanvas.dataset.lastOverlayMs = elapsedMs.toFixed(3);
    oCanvas.dataset.lastMoveMs = lastMoveMsRef.current.toFixed(3);
  }, [
    computeLiveDynamicState,
    buildPreviewEntity,
    buildPreviewEntities,
    isViewMode,
    tool,
    offsetSourceId,
    dynamicAnchorPt,
    effectiveDoc,
    vp,
    resolvedDark,
    showGrid,
    lineWidthMode,
    selectedIds,
    measurePts,
    spatialIndex,
    dynDistLocked,
    dynAngleLocked,
    effectiveMode,
    loupeActive,
    overlayComments,
    activeCommentId,
    commentDisplayMode,
  ]);

  const scheduleOverlayRender = useCallback(() => {
    if (overlayRafRef.current !== null) return;
    overlayRafRef.current = requestAnimationFrame(() => {
      overlayRafRef.current = null;
      drawOverlayNow();
    });
  }, [drawOverlayNow]);

  const executeRadialMenuAction = useCallback(
    (actionId: RadialMenuActionId, originScreen: Point2D) => {
      if (actionId === "zoomFit") {
        activateToolOrCommand("ZOOM_FIT");
        return;
      }

      if (actionId === "delete") {
        const lockedLayerIds = new Set(
          doc.layers.filter((l) => l.locked).map((l) => l.id)
        );
        if (selectedIds.size > 0) {
          const deletableIds = new Set(
            doc.entities
              .filter(
                (ent) => selectedIds.has(ent.id) && !lockedLayerIds.has(ent.layerId)
              )
              .map((ent) => ent.id)
          );
          if (deletableIds.size === 0) {
            setStatusNotice("選択図形のレイヤーがロックされているため消去できません。");
            return;
          }
          commitDocUpdate((prev) => ({
            ...prev,
            entities: prev.entities.filter((ent) => !deletableIds.has(ent.id)),
          }));
          setSelectedIds(new Set());
          setTool("select");
          setStatusNotice(`${deletableIds.size}件の図形を消去しました。`);
          return;
        }

        const worldPt = screenToWorld(originScreen, vp);
        const hitEnt = pickEntityFromIndex(spatialIndex, worldPt, 16 / vp.zoom);
        if (hitEnt) {
          if (lockedLayerIds.has(hitEnt.layerId)) {
            const lyr = doc.layers.find((l) => l.id === hitEnt.layerId);
            setStatusNotice(
              `レイヤー「${lyr?.name ?? ""}」がロックされています。`
            );
            return;
          }
          commitDocUpdate((prev) => ({
            ...prev,
            entities: prev.entities.filter((ent) => ent.id !== hitEnt.id),
          }));
          setSelectedIds(new Set());
          setTool("select");
          setStatusNotice("図形を消去しました。");
          return;
        }

        activateToolOrCommand("select");
        setStatusNotice("消去する図形を選択してから実行してください。");
        return;
      }

      activateToolOrCommand(actionId);
      const labels: Record<Exclude<RadialMenuActionId, "zoomFit" | "delete">, string> = {
        copy: "複写",
        move: "移動",
        line: "線分",
        measure: "計測",
        select: "選択",
        trim: "トリム",
      };
      setStatusNotice(`モード切替: ${labels[actionId]}`);
    },
    [
      activateToolOrCommand,
      doc.entities,
      doc.layers,
      selectedIds,
      commitDocUpdate,
      vp,
      spatialIndex,
    ]
  );

  const handleRightClickTap = useCallback(
    (sx: number, sy: number, shiftKey: boolean) => {
      if (
        lastRadialActionCloseTsRef.current > 0 &&
        Date.now() - lastRadialActionCloseTsRef.current < RIGHT_DRAG_COOLDOWN_MS
      ) {
        return;
      }
      if (isJwwStyle && tool !== "select") {
        const rawWorld = screenToWorld({ x: sx, y: sy }, vp);
        const snap = findEndpointOrIntersectionSnap(
          effectiveDoc,
          rawWorld,
          22 / vp.zoom,
          spatialIndex
        );
        const pt = snap ? snap.point : rawWorld;
        activeSnapRef.current = snap;
        cursorWorldRef.current = pt;
        commitCanvasPoint(pt, shiftKey);
        setStatusNotice(
          snap
            ? `読取点取得（${snap.label}）: X:${pt.x.toFixed(0)} Y:${pt.y.toFixed(0)}`
            : `座標読取: X:${pt.x.toFixed(0)} Y:${pt.y.toFixed(0)}`
        );
        scheduleOverlayRender();
        return;
      }
      handleCancelOrFinishCurrentOp();
    },
    [
      isJwwStyle,
      tool,
      vp,
      effectiveDoc,
      spatialIndex,
      commitCanvasPoint,
      scheduleOverlayRender,
      handleCancelOrFinishCurrentOp,
    ]
  );

  const radialHandlersRef = useRef({
    executeAction: executeRadialMenuAction,
    handleTap: handleRightClickTap,
    scheduleOverlay: scheduleOverlayRender,
  });

  useEffect(() => {
    radialHandlersRef.current = {
      executeAction: executeRadialMenuAction,
      handleTap: handleRightClickTap,
      scheduleOverlay: scheduleOverlayRender,
    };
  }, [executeRadialMenuAction, handleRightClickTap, scheduleOverlayRender]);

  useEffect(() => {
    const consumeRightDragOutcome = (
      finished: ReturnType<typeof finishRightDragSession>
    ) => {
      if (finished.outcome === "tap") {
        radialHandlersRef.current.handleTap(
          finished.originX,
          finished.originY,
          finished.shiftKey
        );
        return;
      }
      if (finished.outcome === "cancel") {
        setStatusNotice("モード切替をキャンセルしました。");
        radialHandlersRef.current.scheduleOverlay();
        return;
      }
      if (finished.outcome === "select") {
        radialHandlersRef.current.executeAction(finished.actionId, {
          x: finished.originX,
          y: finished.originY,
        });
        radialHandlersRef.current.scheduleOverlay();
      }
    };

    const onWindowMouseMove = (e: MouseEvent) => {
      const session = rightDragMenuRef.current;
      if (!isRightDragSessionActive(session)) return;
      if (bothBtnDragRef.current.active) {
        rightDragMenuRef.current = createIdleRightDragSession();
        setRadialMenuState(null);
        return;
      }
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      // Never terminate early on mousemove (strictly wait for window capture-phase right-button mouseup)
      const res = updateRightDragSession(
        session,
        sx,
        sy,
        RADIAL_MENU_TRIGGER_PX
      );
      rightDragMenuRef.current = res.session;
      activeSnapRef.current = null;
      hoveredCommentIdRef.current = null;
      e.preventDefault();
      e.stopPropagation();

      if (res.justOpened) {
        radialHandlersRef.current.scheduleOverlay();
      }
      if (res.session.phase === "open") {
        setRadialMenuState({
          origin: { x: res.session.originX, y: res.session.originY },
          cursor: { x: sx, y: sy },
        });
      }
    };

    const onWindowMouseUp = (e: MouseEvent) => {
      if (e.button !== 2) return;
      const session = rightDragMenuRef.current;
      if (!isRightDragSessionActive(session)) return;
      const canvas = canvasRef.current;
      let sx = session.cursorX;
      let sy = session.cursorY;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        sx = e.clientX - rect.left;
        sy = e.clientY - rect.top;
      }
      const finished = finishRightDragSession(
        session,
        sx,
        sy,
        RADIAL_MENU_CANCEL_RADIUS_PX
      );
      const now = Date.now();
      rightDragMenuRef.current = createIdleRightDragSession();
      lastRadialCloseTsRef.current = now;
      if (finished.outcome === "select" || finished.outcome === "cancel") {
        lastRadialActionCloseTsRef.current = now;
        activeSnapRef.current = null;
        hoveredCommentIdRef.current = null;
      }
      setRadialMenuState(null);
      if (finished.consumeEvent) {
        e.preventDefault();
        e.stopPropagation();
      }
      consumeRightDragOutcome(finished);
    };

    const onWindowPointerDown = (e: PointerEvent) => {
      if (e.button === 2 && (e.buttons & 1) === 0) {
        activeSnapRef.current = null;
        hoveredCommentIdRef.current = null;
      }
    };

    const onWindowPointerMove = (e: PointerEvent) => {
      if (
        isRightDragBlocked(
          rightDragMenuRef.current,
          lastRadialActionCloseTsRef.current
        )
      ) {
        activeSnapRef.current = null;
        hoveredCommentIdRef.current = null;
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onWindowPointerUp = (e: PointerEvent) => {
      if (
        (e.button === 2 && isRightDragSessionActive(rightDragMenuRef.current)) ||
        (lastRadialActionCloseTsRef.current > 0 &&
          Date.now() - lastRadialActionCloseTsRef.current <
            RIGHT_DRAG_COOLDOWN_MS)
      ) {
        activeSnapRef.current = null;
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onWindowClick = (e: MouseEvent) => {
      if (
        isRightDragBlocked(
          rightDragMenuRef.current,
          lastRadialActionCloseTsRef.current
        )
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onWindowContextMenu = (e: MouseEvent) => {
      const now = Date.now();
      if (
        isRightDragSessionActive(rightDragMenuRef.current) ||
        now - lastRadialCloseTsRef.current < RIGHT_DRAG_COOLDOWN_MS ||
        now - lastRadialActionCloseTsRef.current < RIGHT_DRAG_COOLDOWN_MS
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener("pointerdown", onWindowPointerDown, true);
    window.addEventListener("pointermove", onWindowPointerMove, true);
    window.addEventListener("pointerup", onWindowPointerUp, true);
    window.addEventListener("click", onWindowClick, true);
    window.addEventListener("mousemove", onWindowMouseMove, true);
    window.addEventListener("mouseup", onWindowMouseUp, true);
    window.addEventListener("contextmenu", onWindowContextMenu, true);
    return () => {
      window.removeEventListener("pointerdown", onWindowPointerDown, true);
      window.removeEventListener("pointermove", onWindowPointerMove, true);
      window.removeEventListener("pointerup", onWindowPointerUp, true);
      window.removeEventListener("click", onWindowClick, true);
      window.removeEventListener("mousemove", onWindowMouseMove, true);
      window.removeEventListener("mouseup", onWindowMouseUp, true);
      window.removeEventListener("contextmenu", onWindowContextMenu, true);
    };
  }, []);

  // Keep latest drawOverlayNow ref for base canvas effect without adding overlay-only deps
  const drawOverlayNowRef = useRef(drawOverlayNow);
  useEffect(() => {
    drawOverlayNowRef.current = drawOverlayNow;
  }, [drawOverlayNow]);

  // Sync locked dynamic input values to DOM inputs when React state updates them
  useEffect(() => {
    if (dynDistLocked && dynDistInputRef.current) {
      dynDistInputRef.current.value = dynDistText;
    }
  }, [dynDistLocked, dynDistText]);

  useEffect(() => {
    if (dynAngleLocked && dynAngleInputRef.current) {
      dynAngleInputRef.current.value = dynAngleText;
    }
  }, [dynAngleLocked, dynAngleText]);

  const handleOffsetDistChange = useCallback((raw: string) => {
    setOffsetDistText(raw);
    const parsed = Number(raw);
    if (raw.trim() !== "" && Number.isFinite(parsed) && parsed >= 0) {
      setOffsetDistMm(parsed);
    } else if (raw.trim() === "") {
      setOffsetDistMm(0);
    }
  }, []);

  useEffect(() => {
    if (tool === "offset" && offsetSourceId) {
      scheduleOverlayRender();
    }
  }, [tool, offsetSourceId, offsetDistMm, scheduleOverlayRender]);

  // Layer 1 (Base Canvas): Re-renders ONLY on document/viewport/layer/theme/grid/QR/resize changes — NEVER on pointermove!
  useEffect(() => {
    if (baseRenderRafRef.current !== null) {
      cancelAnimationFrame(baseRenderRafRef.current);
    }
    baseRenderRafRef.current = requestAnimationFrame(() => {
      baseRenderRafRef.current = null;
      const canvas = canvasRef.current;
      const oCanvas = overlayCanvasRef.current;
      if (!canvas) return;
      const parent = canvas.parentElement;
      if (!parent) return;

      const dpr = window.devicePixelRatio || 1;
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (w <= 0 || h <= 0) return;

      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      if (oCanvas && (oCanvas.width !== targetW || oCanvas.height !== targetH)) {
        oCanvas.width = targetW;
        oCanvas.height = targetH;
        oCanvas.style.width = `${w}px`;
        oCanvas.style.height = `${h}px`;
      }
      canvasPixelSizeRef.current = { w, h, dpr };

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      renderCadBaseScene(ctx, w, h, effectiveDoc, vp, {
        darkCanvas: resolvedDark,
        hideBackgroundGrid: !showGrid,
        lineWidthMode,
        selectedIds: new Set<string>(),
        skipSelectedHighlightOnBase: true,
        spatialIndex,
        qrImageElement: qrCanvasImg,
      });

      baseRenderCountRef.current += 1;
      canvas.dataset.renderCount = String(baseRenderCountRef.current);
      canvas.dataset.lineWidthMode = lineWidthMode;
      // Re-sync overlay layer immediately after base canvas updates (e.g. pan/zoom/entity commit)
      drawOverlayNowRef.current();
    });

    return () => {
      if (baseRenderRafRef.current !== null) {
        cancelAnimationFrame(baseRenderRafRef.current);
        baseRenderRafRef.current = null;
      }
    };
  }, [
    effectiveDoc,
    vp,
    resolvedDark,
    showGrid,
    lineWidthMode,
    spatialIndex,
    qrCanvasImg,
    resizeTick,
  ]);

  // Layer 2 (Overlay Canvas): Re-renders when overlay-only state changes (selection, draftPoints, tool, measure, dynamic locks, loupe)
  useEffect(() => {
    scheduleOverlayRender();
    return () => {
      if (overlayRafRef.current !== null) {
        cancelAnimationFrame(overlayRafRef.current);
        overlayRafRef.current = null;
      }
    };
  }, [scheduleOverlayRender]);

  // Save Drawing (Overwrite Only; milestones use 複製 + 保護)
  const handleSaveDrawing = async (): Promise<boolean> => {
    if (!canEditDrawing) {
      if (isProtected) {
        setStatusNotice(
          "この図面は保護（ロック）中のため保存できません。保護を解除するか「複製」して編集してください。"
        );
      }
      return false;
    }
    setSaving(true);
    setStatusNotice(null);

    const syncedDoc: CadDocument = {
      ...doc,
      printConfig: printCfg,
      titleBlock: {
        ...doc.titleBlock,
        orientation: "landscape",
        projectName: resolvedProjectName,
        drawingTitle: resolveEffectiveDrawingTitle(title, drawingTitle),
        drawingNumber,
      },
    };

    const res = await fetch(`/api/drawings/${drawingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        drawingTitle,
        drawingNumber,
        cadData: syncedDoc,
        saveAsNewRevision: false,
      }),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      updatedAt?: string;
      error?: string;
    };
    setSaving(false);
    if (!res.ok) {
      setStatusNotice(out.error || "保存に失敗しました");
      return false;
    }
    setSavedDrawingTitle(drawingTitle);
    setUndoStack([]);
    setRedoStack([]);
    setCurrentUpdatedDate(formatCadDateYmd(out.updatedAt || new Date()));
    setStatusNotice("保存しました。");
    return true;
  };

  // Switch between Edit Mode and View Mode cleanly
  const handleSwitchEditorMode = useCallback(
    (nextMode: "edit" | "view") => {
      if (nextMode === "edit" && !canEditDrawing) {
        if (isProtected) {
          setStatusNotice(
            "この図面は保護（ロック）中のため編集モードへ切り替えできません。保護を解除するか「複製」して編集してください。"
          );
        }
        return;
      }
      setEditorMode(nextMode);
      setPinAddMode(false);
      setPendingPinPoint(null);
      if (nextMode === "view") {
        setDraftPoints([]);
        resetDynamicInput();
        setSelectedIds(new Set());
        setOffsetSourceId(null);
        setFilletFirstLineId(null);
        setAwaitingCopyBasePoint(false);
        setPlacingCustomQrPos(false);
        setTool("select");
        if (rightTab !== "layers") {
          setRightTab("layers");
        }
      }
    },
    [canEditDrawing, isProtected, resetDynamicInput, rightTab]
  );

  // Navigate to another drawing while carrying over editorMode & commentsPanelOpen
  const performNavigateToDrawing = useCallback(
    (targetDrawingId: string) => {
      try {
        window.sessionStorage.setItem(
          EDITOR_CARRYOVER_STORAGE_KEY,
          JSON.stringify({
            targetDrawingId,
            editorMode: isViewMode ? "view" : "edit",
            commentsPanelOpen,
            ts: Date.now(),
          })
        );
      } catch {
        // Ignore storage write failure
      }
      router.push(`/editor/${targetDrawingId}`);
    },
    [isViewMode, commentsPanelOpen, router]
  );

  const handleRequestDrawingSwitch = useCallback(
    (targetDrawingId: string) => {
      if (targetDrawingId === drawingId) return;
      if (isDirty) {
        setPendingSwitchDrawingId(targetDrawingId);
        return;
      }
      performNavigateToDrawing(targetDrawingId);
    },
    [drawingId, isDirty, performNavigateToDrawing]
  );

  // Pinned Comment CRUD & Bidirectional Jump Handlers
  const handleChangeCommentFilterMode = useCallback(
    (nextMode: "all" | DrawingCommentStatus) => {
      setCommentFilterMode(nextMode);
      if (nextMode !== "all" && activeCommentId) {
        const current = comments.find((c) => c.id === activeCommentId);
        if (current && current.status !== nextMode) {
          setActiveCommentId(null);
        }
      }
    },
    [activeCommentId, comments]
  );

  const handleJumpToComment = useCallback(
    (comment: DrawingCommentItem) => {
      setActiveCommentId(comment.id);
      if (commentDisplayMode === "none") {
        setCommentDisplayMode("pins");
      }
      const canvas = canvasRef.current;
      const parent = canvas?.parentElement;
      if (!parent) return;
      const cw = parent.clientWidth || 800;
      const ch = parent.clientHeight || 600;
      setVp((prev) => ({
        ...prev,
        panX: cw / 2 - comment.worldX * prev.zoom,
        panY: ch / 2 + comment.worldY * prev.zoom,
      }));
    },
    [commentDisplayMode]
  );

  const handleSelectCanvasPin = useCallback(
    (comment: DrawingCommentItem) => {
      setActiveCommentId(comment.id);
      if (commentFilterMode !== "all" && comment.status !== commentFilterMode) {
        setCommentFilterMode("all");
      }
      setCommentsPanelOpen(true);
      setRightPanelOpen(false);
    },
    [commentFilterMode]
  );

  const hitTestCommentPinAtScreen = useCallback(
    (sx: number, sy: number): OverlayCommentItem | null => {
      if (commentDisplayMode === "none") return null;
      for (let i = overlayComments.length - 1; i >= 0; i--) {
        const c = overlayComments[i];
        const sp = worldToScreen({ x: c.worldX, y: c.worldY }, vp);
        if (hitTestTeardropPinScreen(sx, sy, sp.x, sp.y)) {
          return c;
        }
      }
      return null;
    },
    [commentDisplayMode, overlayComments, vp]
  );

  const handleMoveCommentPin = useCallback(
    async (commentId: string, worldX: number, worldY: number, origX: number, origY: number) => {
      const rx = Math.round(worldX * 10) / 10;
      const ry = Math.round(worldY * 10) / 10;
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId ? { ...c, worldX: rx, worldY: ry } : c
        )
      );
      try {
        const res = await fetch(
          `/api/drawings/${drawingId}/comments/${commentId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ worldX: rx, worldY: ry }),
          }
        );
        const out = (await res.json()) as {
          ok?: boolean;
          worldX?: number;
          worldY?: number;
          error?: string;
        };
        if (!res.ok) {
          setComments((prev) =>
            prev.map((c) =>
              c.id === commentId ? { ...c, worldX: origX, worldY: origY } : c
            )
          );
          setStatusNotice(out.error || "ピン位置の保存に失敗しました。");
          return;
        }
        setStatusNotice(
          `ピン位置を更新しました（X:${(out.worldX ?? rx).toFixed(1)} Y:${(out.worldY ?? ry).toFixed(1)} mm）`
        );
      } catch {
        setComments((prev) =>
          prev.map((c) =>
            c.id === commentId ? { ...c, worldX: origX, worldY: origY } : c
          )
        );
        setStatusNotice("ピン位置の保存中に通信エラーが発生しました。");
      }
    },
    [drawingId]
  );

  const handleCreatePinComment = useCallback(
    async (bodyText: string) => {
      if (!pendingPinPoint) return;
      setPinCreateBusy(true);
      try {
        const res = await fetch(`/api/drawings/${drawingId}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            worldX: pendingPinPoint.x,
            worldY: pendingPinPoint.y,
            body: bodyText,
          }),
        });
        const out = (await res.json()) as {
          ok?: boolean;
          comment?: DrawingCommentItem;
          error?: string;
        };
        if (!res.ok || !out.comment) {
          setStatusNotice(out.error || "コメント登録に失敗しました");
          return;
        }
        const created = out.comment;
        setComments((prev) => [...prev, created]);
        setActiveCommentId(created.id);
        setCommentDisplayMode((prev) => (prev === "none" ? "pins" : prev));
        setPendingPinPoint(null);
        setPinAddMode(false);
        setCommentsPanelOpen(true);
        setRightPanelOpen(false);
        setStatusNotice(`ピン留めコメント #${created.pinNo} を追加しました。`);
      } finally {
        setPinCreateBusy(false);
      }
    },
    [drawingId, pendingPinPoint]
  );

  const handleReplyComment = useCallback(
    async (commentId: string, bodyText: string) => {
      const res = await fetch(
        `/api/drawings/${drawingId}/comments/${commentId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: bodyText }),
        }
      );
      const out = (await res.json()) as {
        ok?: boolean;
        commentStatus?: DrawingCommentStatus;
        commentUpdatedAt?: string;
        reply?: DrawingCommentItem["replies"][number];
        error?: string;
      };
      if (!res.ok || !out.reply) {
        setStatusNotice(out.error || "返信の送信に失敗しました");
        return;
      }
      const added = out.reply;
      const nextStatus: DrawingCommentStatus = out.commentStatus || "ANSWERED";
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? {
                ...c,
                status: nextStatus,
                resolvedAt: null,
                resolvedByName: null,
                updatedAt: out.commentUpdatedAt || added.createdAt,
                replies: [...c.replies, added],
              }
            : c
        )
      );
      setStatusNotice("返信を送信し、ステータスを「回答あり（確認待ち）」へ更新しました。");
    },
    [drawingId]
  );

  const handleToggleResolveComment = useCallback(
    async (commentId: string, nextStatus: DrawingCommentStatus) => {
      const res = await fetch(
        `/api/drawings/${drawingId}/comments/${commentId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const out = (await res.json()) as {
        ok?: boolean;
        status?: DrawingCommentStatus;
        resolvedAt?: string | null;
        resolvedByName?: string | null;
        error?: string;
      };
      if (!res.ok || !out.status) {
        setStatusNotice(out.error || "ステータスの変更に失敗しました");
        return;
      }
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? {
                ...c,
                status: out.status!,
                resolvedAt: out.resolvedAt ?? null,
                resolvedByName: out.resolvedByName ?? null,
              }
            : c
        )
      );
      setStatusNotice(
        out.status === "RESOLVED"
          ? "コメントをクローズ（完了）に更新しました。"
          : out.status === "ANSWERED"
            ? "コメントを回答あり（確認待ち）に更新しました。"
            : "コメントを依頼中（未回答）へ再開しました。"
      );
    },
    [drawingId]
  );

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      const res = await fetch(
        `/api/drawings/${drawingId}/comments/${commentId}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        setStatusNotice("コメントの削除に失敗しました");
        return;
      }
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setActiveCommentId((prev) => (prev === commentId ? null : prev));
    },
    [drawingId]
  );

  const openEditorShareQrModal = useCallback(async () => {
    setShowShareQrModal(true);
    setShareQrCopied(false);
    setShareCollabMsg(null);
    setShareQrBusy(true);
    try {
      const res = await fetch(`/api/drawings/${drawingId}/share`);
      let activeList: typeof shareLinks = [];
      if (res.ok) {
        const json = (await res.json()) as {
          sharePolicyAllowed?: boolean;
          sharePolicy?: typeof sharePolicy;
          links?: typeof shareLinks;
        };
        activeList = (json.links || []).filter((l) => l.isActive);
        if (typeof json.sharePolicyAllowed === "boolean") {
          setSharePolicyAllowed(json.sharePolicyAllowed);
        }
        if (json.sharePolicy) {
          setSharePolicy(json.sharePolicy);
          setShareExpiryDaysInput(
            String(json.sharePolicy.maxExpiresDays.defaultDays)
          );
        }
      }
      if (activeList.length === 0 && canEditCad) {
        const createRes = await fetch(`/api/drawings/${drawingId}/share`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            label: `${title} 共有QR`,
            expiresInDays: 0,
            allowComments: true,
          }),
        });
        if (createRes.ok) {
          const created = (await createRes.json()) as {
            link: (typeof shareLinks)[number];
          };
          activeList = [created.link];
        }
      }
      setShareLinks(activeList);
      const firstUrl = activeList[0]?.url;
      if (firstUrl) {
        const qrUrl =
          activeList[0]?.qrDataUrl ||
          (await QRCode.toDataURL(firstUrl, { margin: 2, width: 320 }));
        setShareQrDataUrl(qrUrl);
      } else {
        setShareQrDataUrl("");
      }
    } finally {
      setShareQrBusy(false);
    }
  }, [drawingId, canEditCad, title]);

  const handleToggleShareAllowComments = useCallback(
    async (linkId: string, nextAllow: boolean) => {
      const res = await fetch(`/api/share/${linkId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowComments: nextAllow }),
      });
      if (res.ok) {
        setShareLinks((prev) =>
          prev.map((l) =>
            l.id === linkId ? { ...l, allowComments: nextAllow } : l
          )
        );
      }
    },
    []
  );

  // Bidirectional Paper ⇔ Scale Recommendation Analysis for Print / PDF Modal
  const paperScaleAnalysis = useMemo(
    () =>
      analyzePaperAndScale(
        effectiveDoc,
        printCfg.paperSize,
        printCfg.scale,
        printCfg.includeTitleFrame
      ),
    [effectiveDoc, printCfg.paperSize, printCfg.scale, printCfg.includeTitleFrame]
  );

  // Prepare preview QR image when Print modal is open & QR embedding is checked
  useEffect(() => {
    if (!showPrintModal || !printCfg.includeQrCode) {
      queueMicrotask(() => setPrintPreviewQrImg(null));
      return;
    }
    let cancelled = false;
    const targetUrl =
      activeQrShareUrl ||
      (typeof window !== "undefined"
        ? `${window.location.origin}/v/preview`
        : "https://fitcad.app/v/preview");
    void QRCode.toDataURL(targetUrl, {
      margin: 1,
      width: 220,
      errorCorrectionLevel: "M",
    }).then((dataUrl) => {
      if (cancelled) return;
      const img = new Image();
      img.onload = () => {
        if (!cancelled) setPrintPreviewQrImg(img);
      };
      img.src = dataUrl;
    });
    return () => {
      cancelled = true;
    };
  }, [showPrintModal, printCfg.includeQrCode, activeQrShareUrl]);

  // Live white-paper Print / PDF color mode & bottom-right QR preview (rendered only while modal is open; screen canvases untouched)
  useEffect(() => {
    if (!showPrintModal) return;
    const rafId = requestAnimationFrame(() => {
      const canvas = printPreviewCanvasRef.current;
      if (!canvas) return;
      const sheet = getPaperSheetMm(printCfg.paperSize, printCfg.orientation);
      const maxW = 520;
      const maxH = 220;
      const pxPerMm = Math.min(maxW / sheet.widthMm, maxH / sheet.heightMm);
      const w = Math.max(120, Math.round(sheet.widthMm * pxPerMm));
      const h = Math.max(80, Math.round(sheet.heightMm * pxPerMm));
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let frameBounds: { fx: number; fy: number; frameW: number; frameH: number };
      let effectiveScaleLabel = printCfg.scale;
      let zoom: number;

      if (printCfg.scaleMode === "fixed") {
        const scaleDenom = Math.max(1, Number(printCfg.scale.split(":")[1]) || 50);
        zoom = pxPerMm / scaleDenom;
        const frameW = sheet.widthMm * scaleDenom;
        const frameH = sheet.heightMm * scaleDenom;
        if (effectiveDoc.titleBlock?.enabled) {
          const f = getTitleFrameWorldRect(effectiveDoc, {
            paperSize: printCfg.paperSize,
            orientation: printCfg.orientation,
            scale: printCfg.scale,
          });
          frameBounds = { fx: f.fx, fy: f.fy, frameW, frameH };
        } else {
          const bounds = computeDrawingContentBounds(effectiveDoc);
          const cx = (bounds.minX + bounds.maxX) / 2;
          const cy = (bounds.minY + bounds.maxY) / 2;
          frameBounds = { fx: cx - frameW / 2, fy: cy - frameH / 2, frameW, frameH };
        }
      } else {
        const bounds = computeDrawingContentBounds(effectiveDoc);
        const contentW = Math.max(500, bounds.maxX - bounds.minX);
        const contentH = Math.max(500, bounds.maxY - bounds.minY);
        const usablePaperW = Math.max(50, sheet.widthMm - 28);
        const usablePaperH = Math.max(50, sheet.heightMm - 28);
        const scaleDenomFit = Math.max(contentW / usablePaperW, contentH / usablePaperH);
        effectiveScaleLabel = `FIT (約1:${Math.round(scaleDenomFit)})`;
        zoom = pxPerMm / scaleDenomFit;
        const frameW = sheet.widthMm * scaleDenomFit;
        const frameH = sheet.heightMm * scaleDenomFit;
        const cx = (bounds.minX + bounds.maxX) / 2;
        const cy = (bounds.minY + bounds.maxY) / 2;
        frameBounds = { fx: cx - frameW / 2, fy: cy - frameH / 2, frameW, frameH };
      }

      const previewVp: ViewportTransform = {
        zoom,
        panX: -frameBounds.fx * zoom,
        panY: h + frameBounds.fy * zoom,
      };
      const activeMode: PrintColorMode = printCfg.colorMode || "color_adjusted";

      const previewDoc: CadDocument = {
        ...effectiveDoc,
        titleBlock: {
          ...effectiveDoc.titleBlock,
          qrEmbed: {
            enabled: false,
            shareToken: "",
            mode: "latest",
            placement: "titleBlock",
            sizeMm: 22,
          },
        },
      };

      renderCadScene(ctx, w, h, previewDoc, previewVp, {
        darkCanvas: false,
        printColorMode: activeMode,
        selectedIds: new Set(),
        qrImageElement: null,
        hideBackgroundGrid: true,
        hideClashMarkers: true,
        overrideFrameSpec: {
          enabled: printCfg.includeTitleFrame,
          paperSize: printCfg.paperSize,
          orientation: printCfg.orientation,
          scale: effectiveScaleLabel,
          worldBounds: frameBounds,
        },
      });

      if (printCfg.includeQrCode && printPreviewQrImg) {
        drawPrintSheetBottomRightQr(
          ctx,
          w,
          h,
          pxPerMm,
          sheet.widthMm,
          sheet.heightMm,
          printPreviewQrImg,
          {
            monochrome: activeMode === "monochrome",
            label: "FitCAD 閲覧QR",
          }
        );
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [showPrintModal, effectiveDoc, printCfg, printPreviewQrImg]);

  // Numeric Move / Rotate / Benchmark Coordinate Placement / Copy to Layer
  const handleNumericMove = () => {
    const dx = Number(moveDx) || 0;
    const dy = Number(moveDy) || 0;
    if (selectedIds.size === 0) return;
    commitDocUpdate((prev) => ({
      ...prev,
      entities: prev.entities.map((e) =>
        selectedIds.has(e.id) ? translateEntity(e, dx, dy) : e
      ),
    }));
  };

  const handleNumericRotate = () => {
    const deg = Number(rotateDeg) || 0;
    if (selectedIds.size === 0) return;
    const chosen = doc.entities.filter((e) => selectedIds.has(e.id));
    const boxes = chosen.map(getEntityBoundingBox);
    const pivot = {
      x:
        (Math.min(...boxes.map((b) => b.minX)) +
          Math.max(...boxes.map((b) => b.maxX))) /
        2,
      y:
        (Math.min(...boxes.map((b) => b.minY)) +
          Math.max(...boxes.map((b) => b.maxY))) /
        2,
    };
    commitDocUpdate((prev) => ({
      ...prev,
      entities: prev.entities.map((e) =>
        selectedIds.has(e.id) ? rotateEntity(e, pivot, deg) : e
      ),
    }));
  };

  const handlePlaceAtBenchmarkCoord = () => {
    if (selectedIds.size === 0) return;
    const targetX = Number(benchmarkX) || 0;
    const targetY = Number(benchmarkY) || 0;
    const chosen = doc.entities.filter((e) => selectedIds.has(e.id));
    const boxes = chosen.map(getEntityBoundingBox);
    const curMinX = Math.min(...boxes.map((b) => b.minX));
    const curMinY = Math.min(...boxes.map((b) => b.minY));
    const dx = targetX - curMinX;
    const dy = targetY - curMinY;
    commitDocUpdate((prev) => ({
      ...prev,
      entities: prev.entities.map((e) =>
        selectedIds.has(e.id) ? translateEntity(e, dx, dy) : e
      ),
    }));
    setStatusNotice(
      `選択要素の基準左下を座標 (${targetX}, ${targetY}) に配置しました。`
    );
  };

  const handleCopySelectedToLayer = () => {
    if (selectedIds.size === 0) return;
    const copies = doc.entities
      .filter((e) => selectedIds.has(e.id))
      .map((e, idx) => ({
        ...e,
        id: `lycp-${Date.now()}-${idx}`,
        layerId: copyTargetLayerId,
      }));
    commitDocUpdate((prev) => ({
      ...prev,
      entities: [...prev.entities, ...copies],
    }));
    setStatusNotice(`${copies.length}要素を指定レイヤーへコピーしました。`);
  };

  const handleAlignSelected = (
    mode: "left" | "right" | "top" | "bottom" | "centerX" | "centerY"
  ) => {
    const chosen = doc.entities.filter((e) => selectedIds.has(e.id));
    if (chosen.length < 2) return;
    const aligned = alignEntities(chosen, mode);
    const map = new Map(aligned.map((a) => [a.id, a]));
    commitDocUpdate((prev) => ({
      ...prev,
      entities: prev.entities.map((e) => map.get(e.id) ?? e),
    }));
  };

  const subtoolPos = editorLayout.subtoolPosition;
  const subtoolMode = editorLayout.subtoolDisplayMode;
  const adSide: "left" | "right" = subtoolPos === "right" ? "left" : "right";
  const mainToolbarPos = editorLayout.mainToolbarPosition;

  const mainDraftingToolbar =
    !isViewMode && mainToolbarPos !== "hidden" ? (
      <CadCategoryToolbar
        activeTool={tool}
        position={mainToolbarPos}
        effectiveMode={effectiveMode}
        onSelectTool={(id) => activateToolOrCommand(id, false)}
      />
    ) : null;

  return (
    <div
      ref={editorRootRef}
      className="h-[100dvh] w-full max-w-full overflow-hidden flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 select-none"
    >
      {/* Top CAD Header Bar */}
      <header className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            href="/projects"
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            ← {t("nav.projects")}
          </Link>

          {/* In-Editor Instant Drawing Switcher (Same Project Prioritized + Incremental Search) */}
          <InEditorDrawingSwitcher
            currentDrawingId={drawingId}
            currentProject={currentProject}
            drawingNumber={drawingNumber}
            title={title}
            isProtected={isProtected}
            switcherData={switcherData}
            onRequestSwitch={handleRequestDrawingSwitch}
          />

          {/* Edit / View Mode Toggle (PC default: Edit, Mobile/Tablet default: View) */}
          <div
            data-testid="editor-mode-toggle"
            className="inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5"
          >
            <button
              type="button"
              data-testid="mode-btn-edit"
              disabled={!canEditDrawing}
              onClick={() => handleSwitchEditorMode("edit")}
              title={
                isProtected
                  ? "保護（ロック）中のため編集できません。保護を解除するか「複製」して編集してください"
                  : canEditCad
                    ? "編集モードへ切替（作図・移動・削除・保存が可能）"
                    : "このプロジェクトでは閲覧とコメント権限のみです"
              }
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-bold transition ${
                !isViewMode
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 disabled:opacity-40"
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>編集</span>
            </button>
            <button
              type="button"
              data-testid="mode-btn-view"
              onClick={() => handleSwitchEditorMode("view")}
              title="閲覧モードへ切替（パン・ズーム・レイヤー表示切替・ピン留めコメント専用）"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-bold transition ${
                isViewMode
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>閲覧</span>
            </button>
          </div>
        </div>

        {/* Simplified Action Controls (Comment add button unified inside CommentsListDrawer for both Edit & View modes) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {ownershipKind !== "OWNER" && (
            <span
              className={`rounded px-2 py-1 text-xs font-bold border ${
                ownershipKind === "REFERENCE"
                  ? "border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-300"
                  : ownershipKind === "SYNCED"
                    ? "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                    : "border-teal-300 bg-teal-50 text-teal-700 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
              }`}
            >
              {ownershipKind === "REFERENCE"
                ? "参照（閲覧）"
                : ownershipKind === "SYNCED"
                  ? "同期（閲覧）"
                  : "複製"}
            </span>
          )}
          <button
            type="button"
            data-testid="editor-share-qr-btn"
            onClick={() => void openEditorShareQrModal()}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 px-2 sm:px-2.5 py-1.5 font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition"
            title="QR共有および印刷 PDF DXF JWW出力"
            aria-label="共有"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">共有</span>
          </button>
          <button
            type="button"
            data-testid="comments-panel-toggle"
            onClick={() => {
              setCommentsPanelOpen((v) => {
                const next = !v;
                if (next) setRightPanelOpen(false);
                return next;
              });
            }}
            className={`relative inline-flex items-center gap-1 rounded-lg border px-2 sm:px-2.5 py-1.5 font-bold transition ${
              commentsPanelOpen
                ? "border-rose-600 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
                : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700"
            }`}
            title="ピン留めコメント一覧パネルを開閉（吹き出し表示ON/OFFもパネル内で切替）"
            aria-label="コメント"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">コメント</span>
            {openCommentsCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 sm:static sm:top-auto sm:right-auto min-w-[16px] h-4 inline-flex items-center justify-center rounded-full bg-rose-600 text-white px-1 sm:px-1.5 text-xs font-extrabold leading-none">
                {openCommentsCount}
              </span>
            )}
          </button>

          {!isViewMode && effectiveMode === "tablet" && (
            <button
              type="button"
              onClick={() => setShowTabletNumpad((v) => !v)}
              className={`rounded-lg px-2.5 py-1.5 font-bold border ${
                showTabletNumpad
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              }`}
            >
              🔢 画面テンキー
            </button>
          )}

          <button
            type="button"
            data-testid="editor-zoom-fit-btn"
            onClick={handleZoomFit}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 sm:px-2.5 py-1.5 font-bold hover:bg-slate-100 dark:hover:bg-slate-700"
            title="図面全体の外接矩形がキャンバスに収まる倍率と中心へ戻す [F]"
            aria-label="全体表示"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">全体表示</span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 sm:px-2.5 py-1.5 font-bold transition ${
              isFullscreen
                ? "border-indigo-600 bg-indigo-600 text-white"
                : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700"
            }`}
            title="ブラウザの全画面表示を切り替え"
            aria-label={isFullscreen ? "全画面解除" : "全画面"}
          >
            {isFullscreen ? (
              <Minimize className="h-3.5 w-3.5" />
            ) : (
              <Maximize className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{isFullscreen ? "全画面解除" : "全画面"}</span>
          </button>

          {!isViewMode && (
            <>
              {showUndoRedoButtons && (
                <>
                  <button
                    type="button"
                    data-testid="editor-undo-btn"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1.5 disabled:opacity-40"
                    title="元に戻す [Ctrl+Z]"
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    data-testid="editor-redo-btn"
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1.5 disabled:opacity-40"
                    title="やり直す [Ctrl+Y]"
                  >
                    Redo
                  </button>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file || !imageInsertAllowed) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    const rawDataUrl =
                      typeof reader.result === "string" ? reader.result : "";
                    if (!rawDataUrl) return;
                    const img = new window.Image();
                    img.onload = () => {
                      const maxSide = 1200;
                      const scale = Math.min(
                        1,
                        maxSide / Math.max(img.width || 1, img.height || 1)
                      );
                      const cw = Math.max(1, Math.round(img.width * scale));
                      const ch = Math.max(1, Math.round(img.height * scale));
                      const off = document.createElement("canvas");
                      off.width = cw;
                      off.height = ch;
                      const octx = off.getContext("2d");
                      if (!octx) return;
                      octx.drawImage(img, 0, 0, cw, ch);
                      const compressedUrl = off.toDataURL("image/jpeg", 0.82);
                      const aspect = ch / cw;
                      const worldW = 3000;
                      const worldH = Math.round(worldW * aspect);
                      const worldCenter = screenToWorld(
                        {
                          x: (canvasRef.current?.clientWidth || 800) / 2,
                          y: (canvasRef.current?.clientHeight || 600) / 2,
                        },
                        vp
                      );
                      const nextEnt: CadEntity = {
                        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                        type: "image",
                        layerId: doc.activeLayerId,
                        color: "BYLAYER",
                        lineStyle: "BYLAYER",
                        lineWidth: 0,
                        x: Math.round(worldCenter.x - worldW / 2),
                        y: Math.round(worldCenter.y - worldH / 2),
                        width: worldW,
                        height: worldH,
                        dataUrl: compressedUrl,
                        fileName: file.name,
                      };
                      commitDocUpdate((prev) => ({
                        ...prev,
                        entities: [...prev.entities, nextEnt],
                      }));
                      setStatusNotice(`画像「${file.name}」を挿入しました`);
                    };
                    img.src = rawDataUrl;
                  };
                  reader.readAsDataURL(file);
                }}
              />
              <button
                type="button"
                data-testid="cad-image-insert-btn"
                disabled={!imageInsertAllowed}
                onClick={() => {
                  if (!imageInsertAllowed) {
                    setStatusNotice(
                      "画像挿入機能はPersonal以上のプランで利用できます。"
                    );
                    return;
                  }
                  fileInputRef.current?.click();
                }}
                title={
                  imageInsertAllowed
                    ? "図面へ画像を挿入します"
                    : "画像挿入はPersonal以上のプランで利用できます"
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span className="hidden md:inline">画像挿入</span>
              </button>
              <button
                type="button"
                data-testid="editor-revisions-btn"
                onClick={() => setShowRevisionsModal(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                title="版管理と履歴（スナップショット保存 復元 別ファイル取出し）"
              >
                <History className="h-3.5 w-3.5" />
                <span className="hidden md:inline">履歴</span>
              </button>
              <button
                type="button"
                data-testid="editor-save-btn"
                disabled={saving}
                onClick={() => void handleSaveDrawing()}
                className="rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 font-bold text-white disabled:opacity-50"
                title="図面を上書き保存します（確定版を残す場合は「履歴」から版を保存してください）"
              >
                {saving ? "保存中..." : "保存"}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setRightPanelOpen((v) => {
                const next = !v;
                if (next) setCommentsPanelOpen(false);
                return next;
              });
            }}
            className={`hidden sm:inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-bold transition ${
              rightPanelOpen
                ? "border-blue-600 bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300"
                : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700"
            }`}
            title={
              isViewMode
                ? "レイヤー表示切替パネルの開閉"
                : "右パネル（レイヤー 座標配置 図面枠 干渉確認）の開閉"
            }
          >
            {rightPanelOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
            <span>{isViewMode ? "レイヤー" : "パネル"}</span>
          </button>

          <Link
            href="/manual"
            className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
            title="操作マニュアルを開く"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>{t("nav.manual")}</span>
          </Link>

          <div className="relative">
            <button
              type="button"
              data-testid="editor-settings-gear-btn"
              onClick={() => setShowLayoutSettingsPopover((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 font-bold transition ${
                showLayoutSettingsPopover
                  ? "border-blue-600 bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300"
                  : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700"
              }`}
              title="配置と操作モードの設定"
              aria-label="配置と操作モードの設定"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
            {showLayoutSettingsPopover && (
              <div
                data-testid="editor-layout-settings-panel"
                className="absolute right-0 top-full mt-1.5 z-50 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 shadow-2xl space-y-3 text-xs select-auto"
              >
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                  <span className="font-bold">端末配置と操作設定</span>
                  <button
                    type="button"
                    onClick={() => setShowLayoutSettingsPopover(false)}
                    className="rounded p-0.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="font-semibold text-xs text-slate-500">
                    メインツールバー配置
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ["top", "上"],
                        ["bottom", "下"],
                        ["hidden", "非表示"],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        data-testid={`layout-toolbar-${val}`}
                        onClick={() =>
                          setEditorLayout((p) => ({
                            ...p,
                            mainToolbarPosition: val,
                          }))
                        }
                        className={`rounded-md border py-1 font-bold transition ${
                          mainToolbarPos === val
                            ? "border-blue-600 bg-blue-600 text-white"
                            : "border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="font-semibold text-xs text-slate-500">
                    サブツール配置
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        ["right", "右"],
                        ["left", "左"],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        data-testid={`layout-subtool-pos-${val}`}
                        onClick={() =>
                          setEditorLayout((p) => ({
                            ...p,
                            subtoolPosition: val,
                          }))
                        }
                        className={`rounded-md border py-1 font-bold transition ${
                          subtoolPos === val
                            ? "border-blue-600 bg-blue-600 text-white"
                            : "border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="font-semibold text-xs text-slate-500">
                    サブツール表示方式
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        ["docked", "常時並列"],
                        ["overlay", "オーバーレイ"],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        data-testid={`layout-subtool-mode-${val}`}
                        onClick={() =>
                          setEditorLayout((p) => ({
                            ...p,
                            subtoolDisplayMode: val,
                          }))
                        }
                        className={`rounded-md border py-1 font-bold transition ${
                          subtoolMode === val
                            ? "border-blue-600 bg-blue-600 text-white"
                            : "border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-xs text-slate-500">
                    操作モード
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        ["standard", "標準"],
                        ["jww_style", "JWWスタイル"],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        data-testid={`editor-op-mode-${val}`}
                        onClick={() => setOperationMode(val)}
                        className={`rounded-md border py-1 font-bold transition ${
                          operationMode === val
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Optional JWW-Style Slim Control Bar (Shown only when operationMode === "jww_style" in Edit Mode) */}
      {!isViewMode && isJwwStyle && (
        <div
          data-testid="jww-style-control-bar"
          className="shrink-0 border-b border-indigo-200 dark:border-indigo-900 bg-indigo-50/90 dark:bg-indigo-950/60 px-3 py-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs"
        >
          <span className="rounded bg-indigo-600 text-white px-2 py-0.5 font-bold text-xs">
            JWWスタイル
          </span>
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => activateToolOrCommand("move", false)}
              className={`rounded border px-2 py-0.5 font-bold ${
                tool === "move"
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900"
              }`}
            >
              移動
            </button>
            <button
              type="button"
              onClick={() => activateToolOrCommand("copy", false)}
              className={`rounded border px-2 py-0.5 font-bold ${
                tool === "copy"
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900"
              }`}
            >
              複写
            </button>
          </div>
          <label className="inline-flex items-center gap-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              倍率
            </span>
            <input
              type="number"
              step="0.1"
              min="0.01"
              value={jwwScaleFactor}
              onChange={(e) => setJwwScaleFactor(e.target.value)}
              className="w-16 rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
            />
          </label>
          <label className="inline-flex items-center gap-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              角度(°)
            </span>
            <input
              type="number"
              step="1"
              value={jwwAngleDeg}
              onChange={(e) => setJwwAngleDeg(e.target.value)}
              className="w-16 rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
            />
          </label>
          <label className="inline-flex items-center gap-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              オフセット(mm)
            </span>
            <input
              type="number"
              step="10"
              value={offsetDistText}
              onChange={(e) => handleOffsetDistChange(e.target.value)}
              className="w-20 rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
            />
          </label>
          <span className="text-indigo-800 dark:text-indigo-200">
            右クリック: 端点と交点読取 / 両ボタンドラッグ: 拡大縮小とパン
          </span>
        </div>
      )}

      {/* Main Drafting Toolbar (Top position) */}
      {mainToolbarPos === "top" && mainDraftingToolbar}

      {/* Main Full-Width CAD Workspace (Wide-PC free-plan outer ad sits opposite to subtool side) */}
      <div className="flex-1 min-h-0 min-w-0 flex overflow-hidden">
        {adSide === "left" && (
          <EditorWideSideAdColumn
            side="left"
            planType={tenantPlanType}
            showsAds={showsAds}
          />
        )}
        {/* Center 2D CAD Canvas (Maximized full width; subtool drawer respects Left/Right and Docked/Overlay) */}
        <div
          className={`flex-1 min-h-0 min-w-0 overflow-hidden relative bg-white dark:bg-slate-950 ${
            subtoolMode === "docked" && commentsPanelOpen
              ? subtoolPos === "left"
                ? "md:ml-96"
                : "md:mr-96"
              : subtoolMode === "docked" && rightPanelOpen
                ? subtoolPos === "left"
                  ? "md:ml-[22rem]"
                  : "md:mr-[22rem]"
                : ""
          }`}
          onContextMenu={(e) => {
            e.preventDefault();
          }}
        >
          <canvas
            ref={canvasRef}
            data-testid="cad-base-canvas"
            style={{ touchAction: "none" }}
            className={`touch-none block ${
              pinAddMode
                ? "cursor-cell"
                : isViewMode
                  ? "cursor-grab active:cursor-grabbing"
                  : "cursor-crosshair"
            }`}
            onContextMenu={(e) => {
              e.preventDefault();
            }}
            onClick={(e) => {
              if (
                isRightDragBlocked(
                  rightDragMenuRef.current,
                  lastRadialActionCloseTsRef.current
                )
              ) {
                e.preventDefault();
                e.stopPropagation();
              }
            }}
            onDoubleClick={(e) => {
              if (
                isRightDragBlocked(
                  rightDragMenuRef.current,
                  lastRadialActionCloseTsRef.current
                )
              ) {
                e.preventDefault();
                e.stopPropagation();
                return;
              }
              if (isViewMode || pinAddMode) return;
              if (inlineTextSessionRef.current) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const sx = e.clientX - rect.left;
              const sy = e.clientY - rect.top;
              const rawWorld = screenToWorld({ x: sx, y: sy }, vp);
              const hitEnt = pickEntityFromIndex(
                spatialIndex,
                rawWorld,
                16 / vp.zoom
              );
              if (hitEnt && hitEnt.type === "text") {
                const lyr = doc.layers.find((l) => l.id === hitEnt.layerId);
                if (lyr?.locked) {
                  setStatusNotice(
                    `レイヤー「${lyr.name}」がロックされています。`
                  );
                  return;
                }
                e.preventDefault();
                marqueeRef.current.active = false;
                setSelectedIds(new Set([hitEnt.id]));
                openInlineTextForEntity(hitEnt);
              }
            }}
            onMouseDown={(e) => {
              // Ignore synthetic mouse events emitted by mobile browsers right after touch gestures
              if (Date.now() - lastTouchTimestampRef.current < 450) return;

              // Outside click while inline text editor is active commits (left click) or cancels (right click)
              if (inlineTextSessionRef.current) {
                e.preventDefault();
                if (e.button === 2) {
                  cancelInlineTextSession();
                } else if (e.button === 0) {
                  commitInlineTextSession();
                }
                return;
              }

              // Highest-priority right-button capture (runs before snap/pick/pan/both-button handlers)
              if (
                !isViewMode &&
                !pinAddMode &&
                e.button === 2 &&
                (e.buttons & 1) === 0
              ) {
                e.preventDefault();
                e.stopPropagation();
                activeSnapRef.current = null;
                hoveredCommentIdRef.current = null;
                panDragRef.current.active = false;
                marqueeRef.current.active = false;
                draggingPinRef.current = null;
                draggingMeasureIdxRef.current = null;
                const rect = e.currentTarget.getBoundingClientRect();
                const sx = e.clientX - rect.left;
                const sy = e.clientY - rect.top;
                rightDragMenuRef.current = beginRightDragSession(
                  sx,
                  sy,
                  e.shiftKey
                );
                scheduleOverlayRender();
                return;
              }

              if (
                isRightDragBlocked(
                  rightDragMenuRef.current,
                  lastRadialActionCloseTsRef.current
                )
              ) {
                e.preventDefault();
                e.stopPropagation();
                return;
              }

              // JWW-style both-button drag -> zoom (vertical) & pan (horizontal), blocked while radial menu is open
              if (
                isJwwStyle &&
                (e.buttons & 3) === 3 &&
                rightDragMenuRef.current.phase !== "open"
              ) {
                e.preventDefault();
                if (isRightDragSessionActive(rightDragMenuRef.current)) {
                  rightDragMenuRef.current = createIdleRightDragSession();
                  setRadialMenuState(null);
                }
                const rect = e.currentTarget.getBoundingClientRect();
                const sx = e.clientX - rect.left;
                const sy = e.clientY - rect.top;
                const w = screenToWorld({ x: sx, y: sy }, vp);
                bothBtnDragRef.current = {
                  active: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  lastX: e.clientX,
                  lastY: e.clientY,
                  startZoom: vp.zoom,
                  startWorldX: w.x,
                  startWorldY: w.y,
                  moved: false,
                };
                return;
              }

              // Dragging 2-point distance measurement start/end pin (available in both Edit & View modes)
              if (e.button === 0 && measurePtsRef.current.length > 0 && !pinAddMode) {
                const rect = e.currentTarget.getBoundingClientRect();
                const sx = e.clientX - rect.left;
                const sy = e.clientY - rect.top;
                const hitMeasureIdx = hitTestMeasurePinScreen(
                  measurePtsRef.current,
                  vp,
                  sx,
                  sy,
                  16
                );
                if (hitMeasureIdx !== null) {
                  e.preventDefault();
                  draggingMeasureIdxRef.current = hitMeasureIdx;
                  return;
                }
              }

              // View Mode Mouse Handling: Right-click cancels pinAddMode; Pin click opens thread; Left-drag pans (or drops comment pin when pinAddMode is ON)
              if (isViewMode) {
                if (e.button === 2) {
                  e.preventDefault();
                  setPinAddMode(false);
                  return;
                }
                if (e.button === 0 && !pinAddMode) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const sx = e.clientX - rect.left;
                  const sy = e.clientY - rect.top;
                  const hitPin = hitTestCommentPinAtScreen(sx, sy);
                  if (hitPin) {
                    const target = comments.find((c) => c.id === hitPin.id);
                    if (target) {
                      e.preventDefault();
                      if (!isProtected && commentsPanelOpen) {
                        draggingPinRef.current = {
                          id: target.id,
                          pinNo: target.pinNo,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origWorldX: target.worldX,
                          origWorldY: target.worldY,
                          worldX: target.worldX,
                          worldY: target.worldY,
                          moved: false,
                        };
                        return;
                      }
                      handleSelectCanvasPin(target);
                      return;
                    }
                  }
                }
                if (e.button === 1 || e.button === 0) {
                  e.preventDefault();
                  viewMouseDragRef.current = {
                    down: true,
                    moved: false,
                    startX: e.clientX,
                    startY: e.clientY,
                    lastX: e.clientX,
                    lastY: e.clientY,
                  };
                }
                return;
              }

              // Edit Mode Comment Pin Placement Mode (triggered from CommentsListDrawer)
              if (pinAddMode && canComment) {
                if (e.button === 2) {
                  e.preventDefault();
                  setPinAddMode(false);
                  setStatusNotice("コメント追加モードを終了しました。");
                  return;
                }
                if (e.button === 0) {
                  e.preventDefault();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const sx = e.clientX - rect.left;
                  const sy = e.clientY - rect.top;
                  const worldPt = screenToWorld({ x: sx, y: sy }, vp);
                  setPendingPinPoint({
                    x: Math.round(worldPt.x * 10) / 10,
                    y: Math.round(worldPt.y * 10) / 10,
                  });
                  return;
                }
              }

              // Right mouse button (fallback safety if reached with left button held)
              if (e.button === 2) {
                e.preventDefault();
                e.stopPropagation();
                return;
              }

              // Middle mouse button: Double-click -> Zoom Fit; Drag -> Pan
              if (e.button === 1) {
                e.preventDefault();
                const now = Date.now();
                const prev = lastMiddleClickRef.current;
                if (
                  now - prev.time < 380 &&
                  Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 10
                ) {
                  lastMiddleClickRef.current = { time: 0, x: 0, y: 0 };
                  panDragRef.current.active = false;
                  handleZoomFit();
                  setStatusNotice("全体表示（ホイールダブルクリック）を実行しました。");
                  return;
                }
                lastMiddleClickRef.current = {
                  time: now,
                  x: e.clientX,
                  y: e.clientY,
                };
                panDragRef.current = {
                  active: true,
                  lastX: e.clientX,
                  lastY: e.clientY,
                };
                return;
              }

              // Space + LeftDrag -> Pan
              if (e.button === 0 && spacePressedRef.current) {
                spaceUsedForPanRef.current = true;
                panDragRef.current = {
                  active: true,
                  lastX: e.clientX,
                  lastY: e.clientY,
                };
                return;
              }

              // Left mouse button
              if (e.button === 0) {
                const rect = e.currentTarget.getBoundingClientRect();
                const sx = e.clientX - rect.left;
                const sy = e.clientY - rect.top;

                // In Select mode (or Move/Copy/Mirror/Array before entities are selected), empty-area drag starts Window/Crossing selection
                const inSelectionPhase =
                  !placingCustomQrPos &&
                  !awaitingCopyBasePoint &&
                  (tool === "select" ||
                    ((tool === "move" ||
                      tool === "copy" ||
                      tool === "mirror" ||
                      tool === "array") &&
                      selectedIds.size === 0));

                if (inSelectionPhase) {
                  // Select mode also lets users click or drag a comment pin on the overlay canvas
                  const hitPin = hitTestCommentPinAtScreen(sx, sy);
                  if (hitPin) {
                    const target = comments.find((c) => c.id === hitPin.id);
                    if (target) {
                      if (!isProtected && (canEditCad || commentsPanelOpen)) {
                        draggingPinRef.current = {
                          id: target.id,
                          pinNo: target.pinNo,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origWorldX: target.worldX,
                          origWorldY: target.worldY,
                          worldX: target.worldX,
                          worldY: target.worldY,
                          moved: false,
                        };
                        return;
                      }
                      handleSelectCanvasPin(target);
                      return;
                    }
                  }
                  const rawWorld = screenToWorld({ x: sx, y: sy }, vp);
                  const tol = 14 / vp.zoom;
                  const hitEnt = pickEntityFromIndex(spatialIndex, rawWorld, tol);

                  if (hitEnt) {
                    const hitId = hitEnt.id;
                    setSelectedIds((prev) => {
                      const next = new Set(e.shiftKey ? prev : []);
                      if (e.shiftKey && next.has(hitId)) next.delete(hitId);
                      else next.add(hitId);
                      return next;
                    });
                    return;
                  }

                  marqueeRef.current = {
                    active: true,
                    startScreen: { x: sx, y: sy },
                    currentScreen: { x: sx, y: sy },
                    shiftKey: e.shiftKey,
                  };
                  scheduleOverlayRender();
                  return;
                }

                const snappedPt = computeSnappedWorldPoint(sx, sy, e.shiftKey);
                cursorWorldRef.current = snappedPt;
                const liveDyn = computeLiveDynamicState();
                const commitPt =
                  dynamicAnchorPt &&
                  (liveDyn.hasLockedDist || liveDyn.hasLockedAngle)
                    ? pointFromPolarDeg(
                        dynamicAnchorPt,
                        liveDyn.hasLockedDist
                          ? Number(dynDistText)
                          : dist2D(dynamicAnchorPt, snappedPt),
                        liveDyn.hasLockedAngle
                          ? Number(dynAngleText)
                          : computePolarDeg(dynamicAnchorPt, snappedPt).angleDeg
                      )
                    : snappedPt;
                commitCanvasPoint(commitPt, e.shiftKey);
              }
            }}
            onMouseMove={(e) => {
              const tStart = performance.now();
              // Complete exclusion during right-drag pending/open and post-menu cooldown (blocks snap, nearest-point, hover, rubber-band, marquee, pan)
              if (
                isRightDragBlocked(
                  rightDragMenuRef.current,
                  lastRadialActionCloseTsRef.current
                )
              ) {
                activeSnapRef.current = null;
                hoveredCommentIdRef.current = null;
                lastMoveMsRef.current = performance.now() - tStart;
                return;
              }

              const rect = e.currentTarget.getBoundingClientRect();
              const sx = e.clientX - rect.left;
              const sy = e.clientY - rect.top;
              cursorScreenRef.current = { x: sx, y: sy };

              // JWW-style both-button drag (zoom vertically / pan horizontally)
              if (bothBtnDragRef.current.active) {
                const b = bothBtnDragRef.current;
                if ((e.buttons & 3) === 0) {
                  b.active = false;
                } else {
                  const dx = e.clientX - b.lastX;
                  const dyTotal = e.clientY - b.startY;
                  if (Math.hypot(e.clientX - b.startX, dyTotal) > 3) {
                    b.moved = true;
                  }
                  b.lastX = e.clientX;
                  b.lastY = e.clientY;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const startSx = b.startX - rect.left;
                  const startSy = b.startY - rect.top;
                  const limits = computeDynamicZoomLimits(
                    effectiveDoc,
                    rect.width || 800,
                    rect.height || 600
                  );
                  const nextZoom = Math.max(
                    limits.minZoom,
                    Math.min(limits.maxZoom, b.startZoom * Math.exp(-dyTotal * 0.008))
                  );
                  setVp((prev) => ({
                    zoom: nextZoom,
                    panX:
                      Math.abs(dyTotal) > 6
                        ? startSx - b.startWorldX * nextZoom
                        : prev.panX + dx,
                    panY:
                      Math.abs(dyTotal) > 6
                        ? startSy + b.startWorldY * nextZoom
                        : prev.panY,
                  }));
                  lastMoveMsRef.current = performance.now() - tStart;
                  return;
                }
              }

              // Dragging 2-point distance measurement start/end pin with live distance update
              if (draggingMeasureIdxRef.current !== null) {
                const idx = draggingMeasureIdxRef.current;
                const pt = computeSnappedWorldPoint(sx, sy, e.shiftKey);
                const nextPts = [...measurePtsRef.current];
                nextPts[idx] = pt;
                measurePtsRef.current = nextPts;
                setMeasurePts(nextPts);
                if (coordDisplayRef.current && nextPts.length >= 2) {
                  const dMm = dist2D(nextPts[0], nextPts[1]);
                  coordDisplayRef.current.textContent = `計測距離: ${dMm.toFixed(1)} mm`;
                }
                scheduleOverlayRender();
                lastMoveMsRef.current = performance.now() - tStart;
                return;
              }

              // Dragging an existing teardrop comment pin (0 base canvas redraws, 0 React rerenders during drag)
              if (draggingPinRef.current) {
                const drag = draggingPinRef.current;
                const worldPt = screenToWorld({ x: sx, y: sy }, vp);
                const rx = Math.round(worldPt.x * 10) / 10;
                const ry = Math.round(worldPt.y * 10) / 10;
                drag.worldX = rx;
                drag.worldY = ry;
                if (
                  Math.hypot(
                    e.clientX - drag.startClientX,
                    e.clientY - drag.startClientY
                  ) > 4
                ) {
                  drag.moved = true;
                }
                cursorWorldRef.current = { x: rx, y: ry };
                if (coordDisplayRef.current) {
                  coordDisplayRef.current.textContent = `ピン#${drag.pinNo}移動中 X:${rx.toFixed(1)} Y:${ry.toFixed(1)} mm`;
                }
                scheduleOverlayRender();
                lastMoveMsRef.current = performance.now() - tStart;
                return;
              }

              if (isViewMode) {
                const rawW = screenToWorld({ x: sx, y: sy }, vp);
                cursorWorldRef.current = {
                  x: Math.round(rawW.x * 10) / 10,
                  y: Math.round(rawW.y * 10) / 10,
                };
                if (viewMouseDragRef.current.down) {
                  const dx = e.clientX - viewMouseDragRef.current.lastX;
                  const dy = e.clientY - viewMouseDragRef.current.lastY;
                  if (
                    Math.hypot(
                      e.clientX - viewMouseDragRef.current.startX,
                      e.clientY - viewMouseDragRef.current.startY
                    ) > 4
                  ) {
                    viewMouseDragRef.current.moved = true;
                  }
                  viewMouseDragRef.current.lastX = e.clientX;
                  viewMouseDragRef.current.lastY = e.clientY;
                  if (!pinAddMode || viewMouseDragRef.current.moved) {
                    setVp((prev) => ({
                      ...prev,
                      panX: prev.panX + dx,
                      panY: prev.panY + dy,
                    }));
                  }
                } else {
                  const hit = hitTestCommentPinAtScreen(sx, sy);
                  const nextHoverId = hit ? hit.id : null;
                  if (hoveredCommentIdRef.current !== nextHoverId) {
                    hoveredCommentIdRef.current = nextHoverId;
                    scheduleOverlayRender();
                  } else if (coordDisplayRef.current) {
                    coordDisplayRef.current.textContent = `X:${cursorWorldRef.current.x.toFixed(1)} Y:${cursorWorldRef.current.y.toFixed(1)} mm`;
                  }
                }
                lastMoveMsRef.current = performance.now() - tStart;
                return;
              }

              if (panDragRef.current.active) {
                const dx = e.clientX - panDragRef.current.lastX;
                const dy = e.clientY - panDragRef.current.lastY;
                if (Math.hypot(dx, dy) > 1 && spacePressedRef.current) {
                  spaceUsedForPanRef.current = true;
                }
                panDragRef.current.lastX = e.clientX;
                panDragRef.current.lastY = e.clientY;
                setVp((prev) => ({
                  ...prev,
                  panX: prev.panX + dx,
                  panY: prev.panY + dy,
                }));
                lastMoveMsRef.current = performance.now() - tStart;
                return;
              }

              if (marqueeRef.current.active) {
                marqueeRef.current.currentScreen = { x: sx, y: sy };
                const rawW = screenToWorld({ x: sx, y: sy }, vp);
                cursorWorldRef.current = {
                  x: Math.round(rawW.x * 10) / 10,
                  y: Math.round(rawW.y * 10) / 10,
                };
                scheduleOverlayRender();
                lastMoveMsRef.current = performance.now() - tStart;
                return;
              }

              const pt = computeSnappedWorldPoint(sx, sy, e.shiftKey);
              cursorWorldRef.current = pt;
              const hitPinEdit = hitTestCommentPinAtScreen(sx, sy);
              hoveredCommentIdRef.current = hitPinEdit ? hitPinEdit.id : null;
              scheduleOverlayRender();
              lastMoveMsRef.current = performance.now() - tStart;
            }}
            onMouseUp={(e) => {
              if (
                e.button === 2 ||
                isRightDragBlocked(
                  rightDragMenuRef.current,
                  lastRadialActionCloseTsRef.current
                )
              ) {
                return;
              }
              if (bothBtnDragRef.current.active) {
                bothBtnDragRef.current.active = false;
                return;
              }
              if (draggingMeasureIdxRef.current !== null) {
                draggingMeasureIdxRef.current = null;
                scheduleOverlayRender();
                return;
              }
              if (draggingPinRef.current) {
                const drag = draggingPinRef.current;
                draggingPinRef.current = null;
                scheduleOverlayRender();
                if (drag.moved) {
                  void handleMoveCommentPin(
                    drag.id,
                    drag.worldX,
                    drag.worldY,
                    drag.origWorldX,
                    drag.origWorldY
                  );
                } else {
                  const target = comments.find((c) => c.id === drag.id);
                  if (target) handleSelectCanvasPin(target);
                }
                return;
              }

              if (isViewMode) {
                if (viewMouseDragRef.current.down) {
                  const wasMoved = viewMouseDragRef.current.moved;
                  viewMouseDragRef.current.down = false;
                  if (
                    e.button === 0 &&
                    pinAddMode &&
                    canComment &&
                    !wasMoved
                  ) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const sx = e.clientX - rect.left;
                    const sy = e.clientY - rect.top;
                    const worldPt = screenToWorld({ x: sx, y: sy }, vp);
                    setPendingPinPoint({
                      x: Math.round(worldPt.x * 10) / 10,
                      y: Math.round(worldPt.y * 10) / 10,
                    });
                  }
                }
                return;
              }

              panDragRef.current.active = false;
              if (marqueeRef.current.active) {
                const rect = e.currentTarget.getBoundingClientRect();
                const endScreen = {
                  x: e.clientX - rect.left,
                  y: e.clientY - rect.top,
                };
                const startScreen = marqueeRef.current.startScreen;
                const shiftHeld = marqueeRef.current.shiftKey || e.shiftKey;
                marqueeRef.current.active = false;
                scheduleOverlayRender();

                const dragDist = Math.hypot(
                  endScreen.x - startScreen.x,
                  endScreen.y - startScreen.y
                );
                if (dragDist < 5) {
                  if (!shiftHeld) setSelectedIds(new Set());
                  return;
                }

                const mode: "window" | "crossing" =
                  endScreen.x >= startScreen.x ? "window" : "crossing";
                const w1 = screenToWorld(startScreen, vp);
                const w2 = screenToWorld(endScreen, vp);
                const hitIds = selectEntitiesByMarquee(
                  doc,
                  {
                    minX: Math.min(w1.x, w2.x),
                    minY: Math.min(w1.y, w2.y),
                    maxX: Math.max(w1.x, w2.x),
                    maxY: Math.max(w1.y, w2.y),
                  },
                  mode
                );

                setSelectedIds((prev) => {
                  if (!shiftHeld) return new Set(hitIds);
                  const next = new Set(prev);
                  for (const id of hitIds) next.add(id);
                  return next;
                });
                setStatusNotice(
                  `${mode === "window" ? "窓選択（左→右・完全包含）" : "交差選択（右→左・接触含む）"}: ${hitIds.length}件`
                );
              }
            }}
            // Multi-Touch: 2-Finger Midpoint Pinch Zoom & Pan (handled by non-passive listener), 2-Finger Tap Undo, Offset Loupe + Lift-to-Commit
            onTouchStart={(e) => {
              lastTouchTimestampRef.current = Date.now();
              if (inlineTextSessionRef.current && e.touches.length === 1) {
                commitInlineTextSession();
                return;
              }
              const rect = e.currentTarget.getBoundingClientRect();
              if (e.touches.length >= 2) {
                setLoupeActive(false);
                const t0 = e.touches[0];
                const t1 = e.touches[1];
                const dist = Math.hypot(
                  t1.clientX - t0.clientX,
                  t1.clientY - t0.clientY
                );
                touchStateRef.current = {
                  activeCount: 2,
                  startTime: Date.now(),
                  moved: false,
                  pinchDist: dist,
                  midSx: (t0.clientX + t1.clientX) / 2 - rect.left,
                  midSy: (t0.clientY + t1.clientY) / 2 - rect.top,
                };
                return;
              }

              if (e.touches.length === 1) {
                const t0 = e.touches[0];
                const sx = t0.clientX - rect.left;
                const sy = t0.clientY - rect.top;
                cursorScreenRef.current = { x: sx, y: sy };
                if (measurePtsRef.current.length > 0 && !pinAddMode) {
                  const hitMeasureIdx = hitTestMeasurePinScreen(
                    measurePtsRef.current,
                    vp,
                    sx,
                    sy,
                    20
                  );
                  if (hitMeasureIdx !== null) {
                    draggingMeasureIdxRef.current = hitMeasureIdx;
                    touchStateRef.current = {
                      activeCount: 1,
                      startTime: Date.now(),
                      moved: true,
                    };
                    return;
                  }
                }
                if (isViewMode) {
                  const rawPt = screenToWorld({ x: sx, y: sy }, vp);
                  touchStateRef.current = {
                    activeCount: 1,
                    startTime: Date.now(),
                    moved: false,
                    startSx: sx,
                    startSy: sy,
                    lastSx: sx,
                    lastSy: sy,
                    liftPoint: {
                      x: Math.round(rawPt.x * 10) / 10,
                      y: Math.round(rawPt.y * 10) / 10,
                    },
                  };
                  return;
                }
                const pt = computeSnappedWorldPoint(sx, sy, false);
                cursorWorldRef.current = pt;
                setLoupeActive(true);
                scheduleOverlayRender();
                touchStateRef.current = {
                  activeCount: 1,
                  startTime: Date.now(),
                  moved: false,
                  liftPoint: pt,
                };
              }
            }}
            onTouchMove={(e) => {
              if (
                e.touches.length === 1 &&
                touchStateRef.current.activeCount === 1
              ) {
                const rect = e.currentTarget.getBoundingClientRect();
                const t0 = e.touches[0];
                const sx = t0.clientX - rect.left;
                const sy = t0.clientY - rect.top;
                cursorScreenRef.current = { x: sx, y: sy };
                if (draggingMeasureIdxRef.current !== null) {
                  const idx = draggingMeasureIdxRef.current;
                  const pt = computeSnappedWorldPoint(sx, sy, false);
                  const nextPts = [...measurePtsRef.current];
                  nextPts[idx] = pt;
                  measurePtsRef.current = nextPts;
                  setMeasurePts(nextPts);
                  scheduleOverlayRender();
                  return;
                }
                if (isViewMode) {
                  const prevSx = touchStateRef.current.lastSx ?? sx;
                  const prevSy = touchStateRef.current.lastSy ?? sy;
                  const startSx = touchStateRef.current.startSx ?? sx;
                  const startSy = touchStateRef.current.startSy ?? sy;
                  const dx = sx - prevSx;
                  const dy = sy - prevSy;
                  if (Math.hypot(sx - startSx, sy - startSy) > 6) {
                    touchStateRef.current.moved = true;
                  }
                  touchStateRef.current.lastSx = sx;
                  touchStateRef.current.lastSy = sy;
                  if (!pinAddMode || touchStateRef.current.moved) {
                    setVp((prev) => ({
                      ...prev,
                      panX: prev.panX + dx,
                      panY: prev.panY + dy,
                    }));
                  }
                  return;
                }
                const pt = computeSnappedWorldPoint(sx, sy, false);
                cursorWorldRef.current = pt;
                touchStateRef.current.liftPoint = pt;
                scheduleOverlayRender();
              }
            }}
            onTouchEnd={(e) => {
              lastTouchTimestampRef.current = Date.now();
              // 2-Finger Quick Tap -> Undo (Edit mode only)
              if (
                touchStateRef.current.activeCount === 2 &&
                e.touches.length === 0
              ) {
                const elapsed = Date.now() - touchStateRef.current.startTime;
                if (!isViewMode && !touchStateRef.current.moved && elapsed < 320) {
                  handleUndo();
                  setStatusNotice("2本指タップ: Undo を実行しました。");
                }
                touchStateRef.current.activeCount = 0;
                touchStateRef.current.pinchDist = undefined;
                touchStateRef.current.midSx = undefined;
                touchStateRef.current.midSy = undefined;
                return;
              }

              // Single finger release
              if (
                touchStateRef.current.activeCount === 1 &&
                e.touches.length === 0
              ) {
                if (draggingMeasureIdxRef.current !== null) {
                  draggingMeasureIdxRef.current = null;
                  touchStateRef.current.activeCount = 0;
                  scheduleOverlayRender();
                  return;
                }
                setLoupeActive(false);
                if (isViewMode) {
                  if (
                    pinAddMode &&
                    canComment &&
                    !touchStateRef.current.moved &&
                    touchStateRef.current.liftPoint
                  ) {
                    setPendingPinPoint(touchStateRef.current.liftPoint);
                  }
                  touchStateRef.current.activeCount = 0;
                  return;
                }
                if (pinAddMode && canComment) {
                  if (
                    !touchStateRef.current.moved &&
                    touchStateRef.current.liftPoint
                  ) {
                    setPendingPinPoint(touchStateRef.current.liftPoint);
                  }
                  touchStateRef.current.activeCount = 0;
                  return;
                }
                if (touchStateRef.current.liftPoint) {
                  commitCanvasPoint(touchStateRef.current.liftPoint);
                }
                touchStateRef.current.activeCount = 0;
              }
            }}
          />

          {/* Layer 2 (Overlay Canvas): Temporary previews, rubber-band, snap markers, selection highlights, marquee & comment pins/balloons */}
          <canvas
            ref={overlayCanvasRef}
            data-testid="cad-overlay-canvas"
            style={{ touchAction: "none" }}
            className="pointer-events-none absolute inset-0 block"
          />

          {/* Right-Drag 8-Direction Clock Radial Menu Overlay */}
          {!isViewMode && radialMenuState && (
            <CadRadialMenuOverlay
              open={true}
              origin={radialMenuState.origin}
              cursor={radialMenuState.cursor}
              containerWidth={canvasCssSize.w}
              containerHeight={canvasCssSize.h}
              darkCanvas={resolvedDark}
            />
          )}

          {/* Inline Text Input & Floating Format Bar (New text & Double-click / F2 edit) */}
          {!isViewMode && (
            <FloatingTextEditorOverlay
              session={inlineTextSession}
              vp={vp}
              canvasWidth={canvasCssSize.w}
              canvasHeight={canvasCssSize.h}
              activeLayerColor={
                activeLayer?.color || (resolvedDark ? "#e2e8f0" : "#0f172a")
              }
              darkCanvas={resolvedDark}
              onChange={(patch) =>
                setInlineTextSession((prev) =>
                  prev ? { ...prev, ...patch } : null
                )
              }
              onCommit={commitInlineTextSession}
              onCancel={cancelInlineTextSession}
            />
          )}

          {/* Cursor-following Offset Distance Input Overlay (reusable component, bidirectional sync with bottom status bar) */}
          <CursorDynamicInputOverlay
            hudRef={offsetHudRef}
            inputRef={offsetInputRef}
            visible={
              !isViewMode &&
              !radialMenuState &&
              tool === "offset" &&
              offsetSourceId !== null
            }
            label="オフセット距離"
            unit="mm"
            value={offsetDistText}
            onChange={handleOffsetDistChange}
            onCommit={() => {
              const distVal = Number(offsetDistText);
              const useDist =
                offsetDistText.trim() !== "" && Number.isFinite(distVal) && distVal > 0
                  ? distVal
                  : offsetDistMm;
              if (!offsetSourceId || !Number.isFinite(useDist) || useDist <= 0) {
                setStatusNotice("正のオフセット距離を入力してください。");
                return;
              }
              const src = doc.entities.find((e) => e.id === offsetSourceId);
              setOffsetSourceId(null);
              if (!src) return;
              const created = createOffsetEntity(
                src,
                useDist,
                cursorWorldRef.current,
                `ofs-${Date.now()}`,
                doc.activeLayerId
              );
              if (created) {
                commitDocUpdate((prev) => ({
                  ...prev,
                  entities: [...prev.entities, created],
                }));
              }
              offsetInputRef.current?.blur();
              completeOperationAndReturnToSelect("offset");
            }}
            onCancel={() => {
              offsetInputRef.current?.blur();
              handleCancelOrFinishCurrentOp();
            }}
            hint="Enterまたはクリックで確定"
            testId="offset-dynamic-input-overlay"
          />

          {/* Floating Dynamic Input HUD (Edit mode only; position & unlocked values updated imperatively on rAF) */}
          {!isViewMode && !radialMenuState && dynamicAnchorPt !== null && (
            <div
              ref={dynHudRef}
              data-testid="dynamic-input-hud"
              style={{
                left: "26px",
                top: "26px",
              }}
              className="pointer-events-none absolute z-30 flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/95 px-2 py-1 text-xs text-slate-100 shadow-xl backdrop-blur"
            >
              <label
                className={`flex items-center gap-1 rounded px-1.5 py-0.5 border ${
                  dynActiveField === "distance"
                    ? "border-sky-400 bg-sky-950/90 text-sky-100 ring-1 ring-sky-400/60"
                    : "border-slate-700 bg-slate-800/90 text-slate-300"
                }`}
              >
                <span className="text-xs text-slate-400">距離</span>
                <input
                  ref={dynDistInputRef}
                  data-cad-control-input="true"
                  data-dyn-field="distance"
                  type="text"
                  inputMode="decimal"
                  defaultValue=""
                  onFocus={() => setDynActiveField("distance")}
                  onChange={(e) => {
                    const v = e.target.value;
                    setDynDistText(v);
                    setDynDistLocked(v.trim() !== "");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Tab") {
                      e.preventDefault();
                      setDynActiveField("angle");
                      dynAngleInputRef.current?.focus();
                      dynAngleInputRef.current?.select();
                    } else if (e.key === "Enter") {
                      e.preventDefault();
                      e.currentTarget.blur();
                      commitCanvasPoint(computeLiveDynamicState().effectiveTarget);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      e.currentTarget.blur();
                      handleCancelOrFinishCurrentOp();
                    }
                  }}
                  className="w-16 bg-transparent font-mono font-bold text-right focus:outline-none"
                />
                <span className="text-xs text-slate-400">
                  mm{dynDistLocked ? "🔒" : ""}
                </span>
              </label>

              <label
                className={`flex items-center gap-1 rounded px-1.5 py-0.5 border ${
                  dynActiveField === "angle"
                    ? "border-sky-400 bg-sky-950/90 text-sky-100 ring-1 ring-sky-400/60"
                    : "border-slate-700 bg-slate-800/90 text-slate-300"
                }`}
              >
                <span className="text-xs text-slate-400">角度</span>
                <input
                  ref={dynAngleInputRef}
                  data-cad-control-input="true"
                  data-dyn-field="angle"
                  type="text"
                  inputMode="decimal"
                  defaultValue=""
                  onFocus={() => setDynActiveField("angle")}
                  onChange={(e) => {
                    const v = e.target.value;
                    setDynAngleText(v);
                    setDynAngleLocked(v.trim() !== "");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Tab") {
                      e.preventDefault();
                      setDynActiveField("distance");
                      dynDistInputRef.current?.focus();
                      dynDistInputRef.current?.select();
                    } else if (e.key === "Enter") {
                      e.preventDefault();
                      e.currentTarget.blur();
                      commitCanvasPoint(computeLiveDynamicState().effectiveTarget);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      e.currentTarget.blur();
                      handleCancelOrFinishCurrentOp();
                    }
                  }}
                  className="w-12 bg-transparent font-mono font-bold text-right focus:outline-none"
                />
                <span className="text-xs text-slate-400">
                  °{dynAngleLocked ? "🔒" : ""}
                </span>
              </label>

              <span className="hidden sm:inline text-xs text-slate-400 pl-0.5">
                Tab:切替
              </span>
            </div>
          )}

          {/* Tablet Offset Magnifier Loupe (Positioned imperatively via ref on rAF) */}
          {effectiveMode === "tablet" && loupeActive && (
            <div
              ref={loupeContainerRef}
              style={{
                left: "12px",
                top: "12px",
              }}
              className="pointer-events-none absolute z-30 rounded-full border-4 border-emerald-500 shadow-2xl overflow-hidden bg-slate-900"
            >
              <canvas
                ref={loupeCanvasRef}
                className="h-[136px] w-[136px] block"
              />
            </div>
          )}

          {/* Tablet On-Screen Numeric Keypad */}
          {effectiveMode === "tablet" && showTabletNumpad && (
            <div className="absolute bottom-12 right-4 z-30 w-56 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur p-3 shadow-2xl space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>画面内テンキー</span>
                <span className="font-mono text-blue-600 dark:text-blue-400">
                  {numericBuffer || "0"}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-sm font-bold">
                {[
                  "7",
                  "8",
                  "9",
                  "@",
                  "4",
                  "5",
                  "6",
                  ",",
                  "1",
                  "2",
                  "3",
                  "-",
                  "0",
                  ".",
                  "BS",
                  "OK",
                ].map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      if (k === "BS") {
                        setNumericBuffer((p) => p.slice(0, -1));
                      } else if (k === "OK") {
                        executeNumericInput(numericBuffer);
                      } else {
                        setNumericBuffer((p) => p + k);
                      }
                    }}
                    className={`rounded-lg py-2 ${
                      k === "OK"
                        ? "bg-blue-600 text-white"
                        : k === "BS"
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
                          : "bg-slate-100 dark:bg-slate-800"
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Edge Slim Vertical Tab Strip (Follows subtoolPosition Left/Right) */}
          <div
            className={`absolute top-3 ${
              subtoolPos === "left"
                ? subtoolMode === "docked" && rightPanelOpen
                  ? "left-0 md:-left-[22rem]"
                  : "left-0"
                : subtoolMode === "docked" && rightPanelOpen
                  ? "right-0 md:-right-[22rem]"
                  : "right-0"
            } z-20 flex flex-col gap-1`}
          >
            {(isViewMode
              ? ([["layers", `レイヤー(${doc.layers.length})`]] as const)
              : ([
                  ["layers", `レイヤー(${doc.layers.length})`],
                  ["transform", "座標配置"],
                  ["titleBlock", "図面枠"],
                  ["interference", "干渉確認"],
                ] as const)
            ).map(([k, label]) => {
              const active = rightPanelOpen && rightTab === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    if (rightPanelOpen && rightTab === k) {
                      setRightPanelOpen(false);
                    } else {
                      setRightTab(k);
                      setRightPanelOpen(true);
                      setCommentsPanelOpen(false);
                    }
                  }}
                  className={`${
                    subtoolPos === "left"
                      ? "rounded-r-lg border border-l-0"
                      : "rounded-l-lg border border-r-0"
                  } px-2 py-2 text-xs font-bold shadow-md transition [writing-mode:vertical-rl] ${
                    active
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-300 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Slide-In Pinned Comments List Panel (PC / Tablet / Smartphone common, bidirectional jump) */}
          {commentsPanelOpen && (
            <CommentsListDrawer
              comments={comments}
              filterMode={commentFilterMode}
              onChangeFilterMode={handleChangeCommentFilterMode}
              activeCommentId={activeCommentId}
              canEditCad={canEditCad}
              canComment={canComment}
              currentUserId={currentUserId}
              commentDisplayMode={commentDisplayMode}
              onChangeCommentDisplayMode={setCommentDisplayMode}
              pinAddMode={pinAddMode}
              onTogglePinAddMode={() =>
                setPinAddMode((v) => {
                  const next = !v;
                  if (next) {
                    setRightPanelOpen(false);
                    setCommentsPanelOpen(false);
                  }
                  return next;
                })
              }
              isProtected={isProtected}
              side={subtoolPos}
              displayMode={subtoolMode}
              onJumpToComment={handleJumpToComment}
              onReply={handleReplyComment}
              onToggleResolve={handleToggleResolveComment}
              onDeleteComment={handleDeleteComment}
              onClose={() => setCommentsPanelOpen(false)}
            />
          )}

          {/* Collapsible Slide-In Inspector Drawer (Follows Left/Right & Docked/Overlay preferences) */}
          {rightPanelOpen && (
            <aside
              data-testid="editor-subtool-panel"
              data-panel-side={subtoolPos}
              data-panel-mode={subtoolMode}
              className={`absolute top-0 bottom-0 ${
                subtoolPos === "left"
                  ? subtoolMode === "docked"
                    ? "left-8 md:-left-80 border-r"
                    : "left-8 border-r"
                  : subtoolMode === "docked"
                    ? "right-8 md:-right-80 border-l"
                    : "right-8 border-l"
              } z-20 w-80 ${
                subtoolMode === "docked" ? "md:shadow-none" : ""
              } border-slate-200 dark:border-slate-800 bg-white/98 dark:bg-slate-900/98 backdrop-blur shadow-2xl flex flex-col text-xs`}
            >
              <div className="flex items-center border-b border-slate-200 dark:border-slate-800">
                <div
                  className={`flex-1 grid ${
                    isViewMode ? "grid-cols-1 px-3 text-left" : "grid-cols-4"
                  } font-bold text-xs`}
                >
                  {(isViewMode
                    ? ([["layers", "レイヤー表示切替（閲覧モード）"]] as const)
                    : ([
                        ["layers", "レイヤー"],
                        ["transform", "座標配置"],
                        ["titleBlock", "図面枠"],
                        ["interference", "干渉確認"],
                      ] as const)
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setRightTab(k)}
                      className={`py-2.5 border-b-2 transition ${
                        rightTab === k
                          ? "border-blue-600 text-blue-600 dark:text-blue-400"
                          : "border-transparent text-slate-500"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setRightPanelOpen(false)}
                  className="px-2.5 py-2 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  title="右パネルを折りたたむ"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

          <div className="flex-1 min-h-0 overflow-y-auto fitcad-table-scroll p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] space-y-4">
            {/* Tab 1: Compact 1-Row Layer Management */}
            {rightTab === "layers" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-600 dark:text-slate-300">
                    レイヤー一覧 ({doc.layers.length})
                  </span>
                  {!isViewMode && (
                  <button
                    type="button"
                    onClick={() => {
                      const name = window.prompt(
                        "新規レイヤー名",
                        `レイヤー${doc.layers.length}`
                      );
                      if (!name?.trim()) return;
                      const id = `layer-${Date.now()}`;
                      commitDocUpdate((prev) => ({
                        ...prev,
                        activeLayerId: id,
                        layers: [
                          ...prev.layers,
                          {
                            id,
                            name: name.trim(),
                            color: "#0284c7",
                            lineStyle: "solid",
                            lineWidth: 1.5,
                            visible: true,
                            locked: false,
                          },
                        ],
                      }));
                    }}
                    className="rounded bg-blue-600 hover:bg-blue-700 text-white px-2 py-0.5 text-xs font-bold"
                  >
                    + 追加
                  </button>
                  )}
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                  {doc.layers.map((layer) => {
                    const isActive = doc.activeLayerId === layer.id;
                    const menuOpen = expandedLayerMenuId === layer.id;
                    const lineChipLabel =
                      layer.lineStyle === "dashed"
                        ? "破"
                        : layer.lineStyle === "center"
                          ? "鎖"
                          : layer.lineStyle === "dotted"
                            ? "点"
                            : "実";

                    return (
                      <div
                        key={layer.id}
                        className={`${
                          isActive
                            ? "bg-blue-50/80 dark:bg-blue-950/40"
                            : "bg-white dark:bg-slate-900"
                        }`}
                      >
                        {/* 1レイヤー1行の高密度行: 色線種チップ / レイヤー名 / 表示アイコン / ロックアイコン / 編集メニュー */}
                        <div className="flex items-center gap-1.5 px-2 py-1">
                          <label
                            className="relative inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            title="レイヤー色と線種"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="color"
                              value={layer.color}
                              onChange={(e) => {
                                const nextColor = e.target.value;
                                commitDocUpdate((prev) => ({
                                  ...prev,
                                  layers: prev.layers.map((l) =>
                                    l.id === layer.id
                                      ? { ...l, color: nextColor }
                                      : l
                                  ),
                                }));
                              }}
                              className="h-3.5 w-3.5 rounded-xs cursor-pointer border-0 p-0"
                            />
                            <span className="rounded bg-slate-100 dark:bg-slate-800 px-1 text-xs font-mono text-slate-600 dark:text-slate-300">
                              {lineChipLabel}
                            </span>
                          </label>

                          <button
                            type="button"
                            onClick={() =>
                              setDoc((prev) => ({
                                ...prev,
                                activeLayerId: layer.id,
                              }))
                            }
                            className={`flex-1 truncate text-left text-xs ${
                              isActive
                                ? "font-bold text-blue-700 dark:text-blue-300"
                                : "font-medium text-slate-800 dark:text-slate-200"
                            }`}
                            title={layer.name}
                          >
                            {layer.name}
                          </button>

                          <button
                            type="button"
                            title={layer.visible ? "非表示にする" : "表示する"}
                            onClick={() => {
                              const updater = (prev: CadDocument): CadDocument => ({
                                ...prev,
                                layers: prev.layers.map((l) =>
                                  l.id === layer.id
                                    ? { ...l, visible: !l.visible }
                                    : l
                                ),
                              });
                              // 閲覧モードでの表示/非表示切替は未保存変更（Undo履歴）を汚さない
                              if (isViewMode) {
                                setDoc(updater);
                              } else {
                                commitDocUpdate(updater);
                              }
                            }}
                            className={`rounded p-1 transition ${
                              layer.visible
                                ? "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                : "text-slate-400 dark:text-slate-600"
                            }`}
                          >
                            {layer.visible ? (
                              <Eye className="h-3.5 w-3.5" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5" />
                            )}
                          </button>

                          {!isViewMode && (
                            <>
                              <button
                                type="button"
                                title={layer.locked ? "ロック解除" : "ロックする"}
                                onClick={() =>
                                  commitDocUpdate((prev) => ({
                                    ...prev,
                                    layers: prev.layers.map((l) =>
                                      l.id === layer.id
                                        ? { ...l, locked: !l.locked }
                                        : l
                                    ),
                                  }))
                                }
                                className={`rounded p-1 transition ${
                                  layer.locked
                                    ? "text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50"
                                    : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                }`}
                              >
                                {layer.locked ? (
                                  <Lock className="h-3.5 w-3.5" />
                                ) : (
                                  <Unlock className="h-3.5 w-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                title="線種変更・名称変更・削除メニュー"
                                onClick={() =>
                                  setExpandedLayerMenuId(menuOpen ? null : layer.id)
                                }
                                className={`rounded p-1 transition ${
                                  menuOpen
                                    ? "bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white"
                                    : "text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                }`}
                              >
                                <MoreHorizontal className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>

                        {/* クリック展開メニュー内に線種変更・名称変更・削除を収納 */}
                        {!isViewMode && menuOpen && (
                          <div className="flex items-center justify-between gap-1.5 border-t border-slate-200/70 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-xs">
                            <select
                              value={layer.lineStyle}
                              onChange={(e) => {
                                const ls = e.target.value as LineStyle;
                                commitDocUpdate((prev) => ({
                                  ...prev,
                                  layers: prev.layers.map((l) =>
                                    l.id === layer.id
                                      ? { ...l, lineStyle: ls }
                                      : l
                                  ),
                                }));
                              }}
                              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
                            >
                              <option value="solid">実線</option>
                              <option value="dashed">破線</option>
                              <option value="center">一点鎖線</option>
                              <option value="dotted">点線</option>
                            </select>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextName = window.prompt(
                                    "レイヤー名称変更",
                                    layer.name
                                  );
                                  if (!nextName?.trim()) return;
                                  commitDocUpdate((prev) => ({
                                    ...prev,
                                    layers: prev.layers.map((l) =>
                                      l.id === layer.id
                                        ? { ...l, name: nextName.trim() }
                                        : l
                                    ),
                                  }));
                                  setExpandedLayerMenuId(null);
                                }}
                                className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                名称変更
                              </button>
                              {doc.layers.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    commitDocUpdate((prev) => {
                                      const rem = prev.layers.filter(
                                        (l) => l.id !== layer.id
                                      );
                                      return {
                                        ...prev,
                                        activeLayerId: rem[0].id,
                                        layers: rem,
                                        entities: prev.entities.filter(
                                          (e) => e.layerId !== layer.id
                                        ),
                                      };
                                    });
                                    setExpandedLayerMenuId(null);
                                  }}
                                  className="font-medium text-red-600 hover:underline"
                                >
                                  削除
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Copy selected elements to same or another layer (Edit mode only) */}
                {!isViewMode && (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 space-y-1.5">
                  <div className="font-bold text-xs">
                    選択要素の同一/別レイヤーコピー ({selectedIds.size}件)
                  </div>
                  <div className="flex gap-1.5">
                    <select
                      value={copyTargetLayerId}
                      onChange={(e) => setCopyTargetLayerId(e.target.value)}
                      className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                    >
                      {doc.layers.map((l: CadLayer) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={selectedIds.size === 0}
                      onClick={handleCopySelectedToLayer}
                      className="rounded bg-slate-800 text-white px-2.5 py-1 text-xs font-bold disabled:opacity-40"
                    >
                      コピー
                    </button>
                  </div>
                </div>
                )}
              </div>
            )}

            {/* Tab 2: Alignment, X/Y Move, Rotate, Benchmark Placement */}
            {rightTab === "transform" && (
              <div className="space-y-4">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5 border border-slate-200 dark:border-slate-800">
                  選択中の要素数: <b>{selectedIds.size}</b> 件
                </div>

                {!isViewMode && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
                    <div className="font-bold">
                      要素の色設定（ByLayer基本・個別上書き）
                    </div>
                    {(() => {
                      const chosen = doc.entities.filter((e) =>
                        selectedIds.has(e.id)
                      );
                      const colors = new Set(
                        chosen.map((e) => e.color || "BYLAYER")
                      );
                      const singleColor =
                        colors.size === 1 ? Array.from(colors)[0] : null;
                      const pickerVal =
                        singleColor && singleColor.startsWith("#")
                          ? singleColor
                          : "#2563eb";
                      return (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-500 truncate">
                            現在:{" "}
                            <b>
                              {chosen.length === 0
                                ? "未選択"
                                : singleColor === "BYLAYER"
                                  ? "ByLayer"
                                  : singleColor || "混在"}
                            </b>
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <input
                              type="color"
                              disabled={chosen.length === 0}
                              value={pickerVal}
                              title="選択要素の色を個別指定で上書き"
                              onChange={(e) => {
                                const nextHex = e.target.value;
                                commitDocUpdate((prev) => ({
                                  ...prev,
                                  entities: prev.entities.map((ent) =>
                                    selectedIds.has(ent.id)
                                      ? { ...ent, color: nextHex }
                                      : ent
                                  ),
                                }));
                              }}
                              className="h-6 w-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer disabled:opacity-40"
                            />
                            <button
                              type="button"
                              disabled={chosen.length === 0}
                              onClick={() => {
                                commitDocUpdate((prev) => ({
                                  ...prev,
                                  entities: prev.entities.map((ent) =>
                                    selectedIds.has(ent.id)
                                      ? { ...ent, color: "BYLAYER" }
                                      : ent
                                  ),
                                }));
                              }}
                              className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                            >
                              ByLayerに戻す
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="font-bold">整列（アライン: 2要素以上選択）</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ["left", "左揃え"],
                        ["centerX", "左右中央"],
                        ["right", "右揃え"],
                        ["top", "上揃え"],
                        ["centerY", "上下中央"],
                        ["bottom", "下揃え"],
                      ] as const
                    ).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        disabled={selectedIds.size < 2}
                        onClick={() => handleAlignSelected(m)}
                        className="rounded border border-slate-300 dark:border-slate-700 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-3">
                  <div className="font-bold">数値指定 X/Y 移動 (mm)</div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      value={moveDx}
                      onChange={(e) => setMoveDx(e.target.value)}
                      placeholder="ΔX"
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                    />
                    <input
                      type="number"
                      value={moveDy}
                      onChange={(e) => setMoveDy(e.target.value)}
                      placeholder="ΔY"
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={selectedIds.size === 0}
                    onClick={handleNumericMove}
                    className="w-full rounded bg-blue-600 text-white py-1.5 font-bold disabled:opacity-40"
                  >
                    X/Y 移動を適用
                  </button>
                </div>

                <div className="space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-3">
                  <div className="font-bold">数値指定 回転 (度)</div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={rotateDeg}
                      onChange={(e) => setRotateDeg(e.target.value)}
                      className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                    />
                    <button
                      type="button"
                      disabled={selectedIds.size === 0}
                      onClick={handleNumericRotate}
                      className="rounded bg-blue-600 text-white px-3 py-1 font-bold disabled:opacity-40"
                    >
                      回転
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-3">
                  <div className="font-bold">
                    現場実測 基準座標配置 (絶対座標 mm)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      value={benchmarkX}
                      onChange={(e) => setBenchmarkX(e.target.value)}
                      placeholder="基準X"
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                    />
                    <input
                      type="number"
                      value={benchmarkY}
                      onChange={(e) => setBenchmarkY(e.target.value)}
                      placeholder="基準Y"
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={selectedIds.size === 0}
                    onClick={handlePlaceAtBenchmarkCoord}
                    className="w-full rounded bg-slate-800 text-white py-1.5 font-bold disabled:opacity-40"
                  >
                    基準座標へ配置
                  </button>
                </div>
              </div>
            )}

            {/* Tab 3: Title Block Frame (Unified A-Series Landscape √2:1), QR Frame Embed & Linked Parameter Input Table */}
            {!isViewMode && rightTab === "titleBlock" && (
              <div className="space-y-3">
                <label className="flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={doc.titleBlock.enabled}
                    onChange={(e) =>
                      commitDocUpdate((prev) => ({
                        ...prev,
                        titleBlock: {
                          ...prev.titleBlock,
                          orientation: "landscape",
                          enabled: e.target.checked,
                        },
                      }))
                    }
                  />
                  A系図面枠（横長 √2:1）と下端表題欄を表示
                </label>

                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="block mb-0.5 text-slate-500">
                      枠ガイド用紙（A系）
                    </label>
                    <select
                      value={doc.titleBlock.paperSize}
                      onChange={(e) =>
                        commitDocUpdate((prev) => ({
                          ...prev,
                          titleBlock: {
                            ...prev.titleBlock,
                            orientation: "landscape",
                            paperSize: e.target.value as PaperSize,
                          },
                        }))
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1"
                    >
                      <option value="A4">A4（√2:1 横）</option>
                      <option value="A3">A3（√2:1 横）</option>
                      <option value="A2">A2（√2:1 横）</option>
                      <option value="A1">A1（√2:1 横）</option>
                    </select>
                  </div>
                  <div>
                    <label className="block mb-0.5 text-slate-500">
                      枠ガイド倍率
                    </label>
                    <select
                      value={doc.titleBlock.scale}
                      onChange={(e) =>
                        commitDocUpdate((prev) => ({
                          ...prev,
                          titleBlock: {
                            ...prev.titleBlock,
                            orientation: "landscape",
                            scale: e.target.value,
                          },
                        }))
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1"
                    >
                      <option value="1:10">1:10</option>
                      <option value="1:20">1:20</option>
                      <option value="1:30">1:30</option>
                      <option value="1:50">1:50</option>
                      <option value="1:100">1:100</option>
                      <option value="1:200">1:200</option>
                      <option value="1:500">1:500</option>
                    </select>
                  </div>
                </div>

                {/* QR Code Embed into Title Block Frame or Custom Position */}
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/25 p-2.5 space-y-2">
                  <label className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
                    <input
                      type="checkbox"
                      checked={Boolean(doc.titleBlock.qrEmbed?.enabled)}
                      onChange={async (e) => {
                        const checked = e.target.checked;
                        let token =
                          doc.titleBlock.qrEmbed?.shareToken ||
                          shareLinks[0]?.token ||
                          "";
                        if (checked && !token) {
                          const createRes = await fetch(
                            `/api/drawings/${drawingId}/share`,
                            {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                label: `${title} 図面枠QR(最新版追従)`,
                                revisionMode: "latest",
                                expiresInDays: 0,
                              }),
                            }
                          );
                          if (createRes.ok) {
                            const created = (await createRes.json()) as {
                              link: { token: string };
                            };
                            token = created.link.token;
                            await refreshShareLinks();
                          }
                        }
                        commitDocUpdate((prev) => ({
                          ...prev,
                          titleBlock: {
                            ...prev.titleBlock,
                            qrEmbed: {
                              enabled: checked,
                              shareToken: token,
                              mode: prev.titleBlock.qrEmbed?.mode || "latest",
                              pinnedRevisionNo:
                                prev.titleBlock.qrEmbed?.pinnedRevisionNo ??
                                null,
                              placement:
                                prev.titleBlock.qrEmbed?.placement ||
                                "titleBlock",
                              customPosMm: prev.titleBlock.qrEmbed?.customPosMm,
                              sizeMm: prev.titleBlock.qrEmbed?.sizeMm || 22,
                            },
                          },
                        }));
                      }}
                    />
                    図面枠に閲覧ビューQRを埋め込む
                  </label>

                  {doc.titleBlock.qrEmbed?.enabled && (
                    <div className="space-y-2 text-xs">
                      <div>
                        <label className="block mb-0.5 text-slate-600 dark:text-slate-300">
                          対象QRリンク
                        </label>
                        <select
                          value={doc.titleBlock.qrEmbed.shareToken}
                          onChange={(e) => {
                            const tok = e.target.value;
                            commitDocUpdate((prev) => ({
                              ...prev,
                              titleBlock: {
                                ...prev.titleBlock,
                                qrEmbed: {
                                  ...prev.titleBlock.qrEmbed!,
                                  shareToken: tok,
                                  mode: "latest",
                                  pinnedRevisionNo: null,
                                },
                              },
                            }));
                          }}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1"
                        >
                          {shareLinks.map((s) => (
                            <option key={s.id} value={s.token}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch(
                              `/api/drawings/${drawingId}/share`,
                              {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  label: `${title} 共有QR`,
                                  expiresInDays: 0,
                                }),
                              }
                            );
                            if (res.ok) {
                              const out = (await res.json()) as {
                                link: { token: string };
                              };
                              await refreshShareLinks();
                              commitDocUpdate((prev) => ({
                                ...prev,
                                titleBlock: {
                                  ...prev.titleBlock,
                                  qrEmbed: {
                                    ...prev.titleBlock.qrEmbed!,
                                    shareToken: out.link.token,
                                    mode: "latest",
                                    pinnedRevisionNo: null,
                                  },
                                },
                              }));
                              setStatusNotice(
                                "共有QRコードを発行し図面枠にセットしました。"
                              );
                            }
                          }}
                          className="flex-1 rounded border border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 py-1 font-bold"
                        >
                          共有QRを発行してセット
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 items-end">
                        <div>
                          <label className="block mb-0.5 text-slate-600 dark:text-slate-300">
                            埋め込み位置
                          </label>
                          <select
                            value={
                              doc.titleBlock.qrEmbed.placement || "titleBlock"
                            }
                            onChange={(e) =>
                              commitDocUpdate((prev) => ({
                                ...prev,
                                titleBlock: {
                                  ...prev.titleBlock,
                                  qrEmbed: {
                                    ...prev.titleBlock.qrEmbed!,
                                    placement: e.target
                                      .value as QrEmbedPlacement,
                                  },
                                },
                              }))
                            }
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1"
                          >
                            <option value="titleBlock">表題欄内</option>
                            <option value="topRight">図面枠 右上</option>
                            <option value="bottomLeft">図面枠 左下</option>
                            <option value="custom">任意座標指定</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPlacingCustomQrPos(true);
                            setStatusNotice(
                              "キャンバス上でQRコードを配置する位置をクリックしてください。"
                            );
                          }}
                          className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1 font-semibold hover:bg-slate-100"
                        >
                          座標クリック指定
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 p-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-blue-800 dark:text-blue-300">
                    <span>下端帯状表題欄 動的データ連動中</span>
                    <Link
                      href="/settings"
                      className="underline hover:opacity-80"
                    >
                      設定を開く
                    </Link>
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-slate-600 dark:text-slate-300">
                    <div className="truncate col-span-2">
                      工事名（プロジェクト名直接参照）:{" "}
                      <b>{resolvedProjectName || "-"}</b>
                    </div>
                    <div className="truncate">
                      会社名: <b>{liveDynamicMeta.companyName || "-"}</b>
                    </div>
                    <div className="truncate">
                      作成者: <b>{liveDynamicMeta.authorName || "-"}</b>
                    </div>
                    <div className="truncate">
                      図番/表題:{" "}
                      <b>
                        {drawingNumber} /{" "}
                        {resolveEffectiveDrawingTitle(title, drawingTitle)}
                      </b>
                    </div>
                    <div className="truncate">
                      更新日: <b>{currentUpdatedDate}</b>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block mb-0.5 text-slate-500">
                    図面名称（表題欄用 / 空欄時はファイル名「{title}」を表示）
                  </label>
                  <input
                    type="text"
                    placeholder={`空欄時は「${title}」を表示`}
                    value={drawingTitle}
                    onChange={(e) => setDrawingTitle(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                  />
                </div>

                <div>
                  <label className="block mb-0.5 text-slate-500">
                    現場基準墨メモ
                  </label>
                  <input
                    type="text"
                    value={doc.titleBlock.siteBenchmarkNote}
                    onChange={(e) =>
                      commitDocUpdate((prev) => ({
                        ...prev,
                        titleBlock: {
                          ...prev.titleBlock,
                          siteBenchmarkNote: e.target.value,
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                  />
                </div>

                <div className="border-t border-slate-200 dark:border-slate-800 pt-2 space-y-2">
                  <div className="font-bold">
                    図面枠連動パラメータ入力表（キャンバス即時反映）
                  </div>
                  {doc.titleBlock.parameters.map((row, idx) => (
                    <div key={row.key} className="grid grid-cols-5 gap-1">
                      <input
                        type="text"
                        value={row.label}
                        onChange={(e) => {
                          const v = e.target.value;
                          commitDocUpdate((prev) => ({
                            ...prev,
                            titleBlock: {
                              ...prev.titleBlock,
                              parameters: prev.titleBlock.parameters.map(
                                (p, i) => (i === idx ? { ...p, label: v } : p)
                              ),
                            },
                          }));
                        }}
                        className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1"
                      />
                      <input
                        type="text"
                        value={row.value}
                        onChange={(e) => {
                          const v = e.target.value;
                          commitDocUpdate((prev) => ({
                            ...prev,
                            titleBlock: {
                              ...prev.titleBlock,
                              parameters: prev.titleBlock.parameters.map(
                                (p, i) => (i === idx ? { ...p, value: v } : p)
                              ),
                            },
                          }));
                        }}
                        className="col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 4: Interference Check Layer Overlay */}
            {rightTab === "interference" && (
              <div className="space-y-3">
                <label className="flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={doc.interference.enabled}
                    onChange={(e) =>
                      commitDocUpdate((prev) => ({
                        ...prev,
                        interference: {
                          ...prev.interference,
                          enabled: e.target.checked,
                        },
                      }))
                    }
                  />
                  干渉チェックレイヤー重ね合わせを有効化
                </label>

                <div>
                  <label className="block mb-1 text-slate-500">
                    基準レイヤー（躯体壁・柱・梁など）
                  </label>
                  <select
                    value={doc.interference.primaryLayerId}
                    onChange={(e) =>
                      commitDocUpdate((prev) => ({
                        ...prev,
                        interference: {
                          ...prev.interference,
                          primaryLayerId: e.target.value,
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                  >
                    {doc.layers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block mb-1 text-slate-500">
                    検証対象レイヤー（設備スリーブ・配管など）
                  </label>
                  <select
                    value={doc.interference.secondaryLayerId}
                    onChange={(e) =>
                      commitDocUpdate((prev) => ({
                        ...prev,
                        interference: {
                          ...prev.interference,
                          secondaryLayerId: e.target.value,
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                  >
                    {doc.layers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block mb-1 text-slate-500">
                    クリアランス許容クリア値 (mm)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={doc.interference.toleranceMm}
                    onChange={(e) =>
                      commitDocUpdate((prev) => ({
                        ...prev,
                        interference: {
                          ...prev.interference,
                          toleranceMm: Number(e.target.value),
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                  />
                </div>

                <div
                  className={`rounded-xl p-3 font-bold ${
                    clashesCount > 0
                      ? "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 border border-red-300 dark:border-red-800"
                      : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                  }`}
                >
                  現在の干渉検知ポイント: {clashesCount} 箇所
                </div>
              </div>
            )}
          </div>
            </aside>
          )}
        </div>
        {adSide === "right" && (
          <EditorWideSideAdColumn
            side="right"
            planType={tenantPlanType}
            showsAds={showsAds}
          />
        )}
      </div>

      {/* Main Drafting Toolbar (Bottom position) */}
      {mainToolbarPos === "bottom" && mainDraftingToolbar}

      {/* Bottom Canvas Status Bar (Wraps cleanly on narrow screens / max font scale; shrinks central canvas via flex-1 min-h-0) */}
      <footer
        data-testid="editor-bottom-status-bar"
        className="shrink-0 min-h-8 py-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-100 px-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs"
      >
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
          {!isViewMode && (
            <>
              <button
                type="button"
                data-testid="editor-snap-toggle"
                aria-pressed={snapEnabled}
                onClick={() => setSnapEnabled((v) => !v)}
                className={`shrink-0 rounded px-2 py-0.5 text-xs font-bold transition ${
                  snapEnabled
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                }`}
                title="オブジェクトスナップ [F3]（端□・中△・交×・心○・垂∟・近◇） / クリックまたはF3キーでON/OFF切替"
              >
                スナップ
              </button>
              <button
                type="button"
                data-testid="editor-ortho-toggle"
                aria-pressed={orthoToggle}
                onClick={() => setOrthoToggle((v) => !v)}
                className={`shrink-0 rounded px-2 py-0.5 text-xs font-bold transition ${
                  orthoToggle
                    ? "bg-blue-600 text-white"
                    : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                }`}
                title="直交モード [F8 / Shift]（0°・90°・180°・270°固定） / クリックまたはF8キーでON/OFF切替（Shift押下中は一時直交）"
              >
                直交
              </button>
              <button
                type="button"
                data-testid="editor-frame-toggle"
                aria-pressed={doc.titleBlock.enabled}
                onClick={() =>
                  commitDocUpdate((prev) => ({
                    ...prev,
                    titleBlock: {
                      ...prev.titleBlock,
                      orientation: "landscape",
                      enabled: !prev.titleBlock.enabled,
                    },
                  }))
                }
                className={`shrink-0 inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-bold transition ${
                  doc.titleBlock.enabled
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                }`}
                title="A系横長（下端帯状表題欄）の図面枠表示を切り替え"
              >
                <Frame className="h-3 w-3" />
                <span>図面枠</span>
              </button>
              <button
                type="button"
                data-testid="editor-base-copy-btn"
                disabled={selectedIds.size === 0}
                onClick={() => {
                  setAwaitingCopyBasePoint(true);
                  setStatusNotice("コピー基準点をクリックしてください。");
                }}
                className="shrink-0 rounded border border-slate-600 bg-slate-800 hover:bg-slate-700 px-2 py-0.5 text-xs font-semibold text-slate-100 disabled:opacity-40"
                title="選択図形を基準点指定でコピー"
              >
                基準点コピー
              </button>
              {clipboard && (
                <button
                  type="button"
                  onClick={() => setTool("pasteBase")}
                  className="shrink-0 rounded bg-amber-500 text-white px-2 py-0.5 text-xs font-bold"
                >
                  基準点貼付 ({clipboard.entities.length})
                </button>
              )}

              {/* Quick Edit Text button when a single TextEntity is selected */}
              {tool === "select" &&
                selectedIds.size === 1 &&
                (() => {
                  const selId = Array.from(selectedIds)[0];
                  const selEnt = doc.entities.find((item) => item.id === selId);
                  if (!selEnt || selEnt.type !== "text") return null;
                  return (
                    <button
                      type="button"
                      data-testid="status-edit-selected-text-btn"
                      onClick={() => openInlineTextForEntity(selEnt)}
                      className="shrink-0 rounded bg-sky-600 hover:bg-sky-500 text-white px-2 py-0.5 font-bold"
                    >
                      文字編集 [F2]
                    </button>
                  );
                })()}

              {/* Dynamic active-tool parameter & sub-mode inputs (zero data-cad-control-input so typing works naturally) */}
              {tool === "circle" && (
                <div className="flex flex-wrap items-center gap-1 text-slate-300">
                  <select
                    data-testid="status-circle-submode"
                    value={circleMode}
                    onChange={(e) => {
                      setCircleMode(e.target.value as CircleSubMode);
                      setDraftPoints([]);
                      setTangentPicks([]);
                    }}
                    className="rounded border border-slate-600 bg-slate-950 px-1.5 py-0.5 text-white"
                  >
                    <option value="center_radius">中心と半径</option>
                    <option value="center_diameter">中心と直径</option>
                    <option value="two_point">2点直径</option>
                    <option value="three_point">3点通過</option>
                    <option value="ttr">2接線と半径</option>
                    <option value="ttt">3接線</option>
                  </select>
                  {circleMode === "ttr" && (
                    <label className="flex items-center gap-1">
                      R(mm):
                      <input
                        type="number"
                        data-testid="status-circle-ttr-radius"
                        min={1}
                        value={ttrRadiusMm}
                        onChange={(e) =>
                          setTtrRadiusMm(Math.max(1, Number(e.target.value)))
                        }
                        className="w-16 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                      />
                    </label>
                  )}
                </div>
              )}
              {tool === "arc" && (
                <div className="flex flex-wrap items-center gap-1 text-slate-300">
                  <select
                    data-testid="status-arc-submode"
                    value={arcMode}
                    onChange={(e) => {
                      setArcMode(e.target.value as ArcSubMode);
                      setDraftPoints([]);
                    }}
                    className="rounded border border-slate-600 bg-slate-950 px-1.5 py-0.5 text-white"
                  >
                    <option value="three_point">3点通過</option>
                    <option value="start_center_end">始点と中心と終点</option>
                    <option value="start_end_radius">始点と終点と半径</option>
                  </select>
                  {arcMode === "start_end_radius" && (
                    <label className="flex items-center gap-1">
                      R(mm):
                      <input
                        type="number"
                        data-testid="status-arc-radius"
                        min={1}
                        value={arcRadiusMm}
                        onChange={(e) =>
                          setArcRadiusMm(Math.max(1, Number(e.target.value)))
                        }
                        className="w-16 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                      />
                    </label>
                  )}
                </div>
              )}
              {tool === "rect" && (
                <select
                  data-testid="status-rect-submode"
                  value={rectMode}
                  onChange={(e) => {
                    setRectMode(e.target.value as RectSubMode);
                    setDraftPoints([]);
                  }}
                  className="shrink-0 rounded border border-slate-600 bg-slate-950 px-1.5 py-0.5 text-white"
                >
                  <option value="two_point">2点指定</option>
                  <option value="rotated">回転矩形</option>
                </select>
              )}
              {tool === "offset" && (
                <label className="shrink-0 flex items-center gap-1 text-slate-300">
                  距離(mm):
                  <input
                    type="number"
                    data-testid="status-offset-distance-input"
                    value={offsetDistText}
                    onChange={(e) => handleOffsetDistChange(e.target.value)}
                    className="w-16 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                  />
                </label>
              )}
              {tool === "fillet" && (
                <label className="shrink-0 flex items-center gap-1 text-slate-300">
                  R(mm):
                  <input
                    type="number"
                    min={0}
                    value={filletRadiusMm}
                    onChange={(e) => setFilletRadiusMm(Number(e.target.value))}
                    className="w-16 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                  />
                </label>
              )}
              {tool === "chamfer" && (
                <div className="flex flex-wrap items-center gap-1.5 text-slate-300">
                  <label className="flex items-center gap-1">
                    C1(mm):
                    <input
                      type="number"
                      data-testid="status-chamfer-c1"
                      min={0}
                      value={chamferDistAMm}
                      onChange={(e) =>
                        setChamferDistAMm(Math.max(0, Number(e.target.value)))
                      }
                      className="w-14 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                    />
                  </label>
                  <label className="flex items-center gap-1">
                    C2(mm):
                    <input
                      type="number"
                      data-testid="status-chamfer-c2"
                      min={0}
                      value={chamferDistBMm}
                      onChange={(e) =>
                        setChamferDistBMm(Math.max(0, Number(e.target.value)))
                      }
                      className="w-14 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                    />
                  </label>
                </div>
              )}
              {tool === "mirror" && (
                <label className="shrink-0 inline-flex items-center gap-1 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="status-mirror-keep-source"
                    checked={mirrorKeepSource}
                    onChange={(e) => setMirrorKeepSource(e.target.checked)}
                  />
                  <span>元図形を残す</span>
                </label>
              )}
              {tool === "array" && (
                <div className="flex flex-wrap items-center gap-1.5 text-slate-300">
                  <select
                    data-testid="status-array-submode"
                    value={arrayMode}
                    onChange={(e) =>
                      setArrayMode(e.target.value as ArraySubMode)
                    }
                    className="rounded border border-slate-600 bg-slate-950 px-1.5 py-0.5 text-white"
                  >
                    <option value="rectangular">矩形配列</option>
                    <option value="polar">円形配列</option>
                  </select>
                  {arrayMode === "rectangular" ? (
                    <>
                      <label className="flex items-center gap-0.5">
                        行:
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={arrayRows}
                          onChange={(e) =>
                            setArrayRows(Math.max(1, Number(e.target.value)))
                          }
                          className="w-10 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                        />
                      </label>
                      <label className="flex items-center gap-0.5">
                        列:
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={arrayCols}
                          onChange={(e) =>
                            setArrayCols(Math.max(1, Number(e.target.value)))
                          }
                          className="w-10 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                        />
                      </label>
                      <label className="flex items-center gap-0.5">
                        行ピッチ:
                        <input
                          type="number"
                          value={arrayRowSpacingMm}
                          onChange={(e) =>
                            setArrayRowSpacingMm(Number(e.target.value))
                          }
                          className="w-16 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                        />
                      </label>
                      <label className="flex items-center gap-0.5">
                        列ピッチ:
                        <input
                          type="number"
                          value={arrayColSpacingMm}
                          onChange={(e) =>
                            setArrayColSpacingMm(Number(e.target.value))
                          }
                          className="w-16 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                        />
                      </label>
                      <button
                        type="button"
                        data-testid="status-array-exec-btn"
                        disabled={selectedIds.size === 0}
                        onClick={() => executeRectangularArraySelected()}
                        className="rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white px-2 py-0.5 font-bold"
                      >
                        配列実行
                      </button>
                    </>
                  ) : (
                    <>
                      <label className="flex items-center gap-0.5">
                        個数:
                        <input
                          type="number"
                          min={2}
                          max={360}
                          value={arrayPolarCount}
                          onChange={(e) =>
                            setArrayPolarCount(
                              Math.max(2, Number(e.target.value))
                            )
                          }
                          className="w-12 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                        />
                      </label>
                      <label className="flex items-center gap-0.5">
                        角度(°):
                        <input
                          type="number"
                          value={arrayPolarAngleDeg}
                          onChange={(e) =>
                            setArrayPolarAngleDeg(Number(e.target.value))
                          }
                          className="w-14 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={arrayPolarRotate}
                          onChange={(e) =>
                            setArrayPolarRotate(e.target.checked)
                          }
                        />
                        <span>回転連動</span>
                      </label>
                    </>
                  )}
                </div>
              )}
              {tool === "explode" && selectedIds.size > 0 && (
                <button
                  type="button"
                  data-testid="status-explode-exec-btn"
                  onClick={() => executeExplodeForIds(selectedIds)}
                  className="shrink-0 rounded bg-emerald-600 hover:bg-emerald-500 text-white px-2 py-0.5 font-bold"
                >
                  分解実行 ({selectedIds.size})
                </button>
              )}
              {tool === "join" && selectedIds.size >= 2 && (
                <button
                  type="button"
                  data-testid="status-join-exec-btn"
                  onClick={() => {
                    if (!executeJoinForIds(selectedIds)) {
                      setStatusNotice(
                        "選択された線分の中に端点が一致するペアがありません。"
                      );
                    }
                  }}
                  className="shrink-0 rounded bg-emerald-600 hover:bg-emerald-500 text-white px-2 py-0.5 font-bold"
                >
                  結合実行 ({selectedIds.size}本)
                </button>
              )}
              {tool === "polygon" && (
                <div className="flex flex-wrap items-center gap-1.5 text-slate-300">
                  <label className="flex items-center gap-1">
                    角数:
                    <input
                      type="number"
                      min={3}
                      max={24}
                      value={polygonSides}
                      onChange={(e) => setPolygonSides(Number(e.target.value))}
                      className="w-12 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                    />
                  </label>
                  <select
                    data-testid="status-polygon-mode"
                    value={polygonMode}
                    onChange={(e) =>
                      setPolygonMode(e.target.value as PolygonRadiusMode)
                    }
                    className="rounded border border-slate-600 bg-slate-950 px-1.5 py-0.5 text-white"
                  >
                    <option value="circumscribed">外接</option>
                    <option value="inscribed">内接</option>
                  </select>
                </div>
              )}
              {tool === "gridAxis" && (
                <label className="shrink-0 flex items-center gap-1 text-slate-300">
                  芯:
                  <input
                    type="text"
                    value={axisLabelInput}
                    onChange={(e) => setAxisLabelInput(e.target.value)}
                    className="w-12 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                  />
                </label>
              )}
              {tool === "dimension" && (
                <select
                  value={dimMode}
                  onChange={(e) =>
                    setDimMode(
                      e.target.value as "aligned" | "horizontal" | "vertical"
                    )
                  }
                  className="shrink-0 rounded border border-slate-600 bg-slate-950 px-1.5 py-0.5 text-white"
                >
                  <option value="horizontal">水平寸法</option>
                  <option value="vertical">垂直寸法</option>
                  <option value="aligned">平行寸法</option>
                </select>
              )}
              {tool === "leader" && (
                <div className="shrink-0 flex items-center gap-1">
                  <input
                    type="text"
                    value={textContentInput}
                    onChange={(e) => setTextContentInput(e.target.value)}
                    placeholder="注記文字 (⌀ / ± / ㎡)"
                    className="w-32 rounded border border-slate-600 bg-slate-950 px-1.5 py-0.5 text-white"
                  />
                </div>
              )}
              {tool === "text" && (
                <label className="shrink-0 flex items-center gap-1 text-slate-300">
                  既定高さ(mm):
                  <input
                    type="number"
                    min={10}
                    step={10}
                    value={textSizeInput}
                    onChange={(e) =>
                      setTextSizeInput(Math.max(10, Number(e.target.value)))
                    }
                    className="w-16 rounded border border-slate-600 bg-slate-950 px-1 py-0.5 text-white font-mono"
                  />
                </label>
              )}
              {tool === "hatch" && (
                <select
                  value={hatchPattern}
                  onChange={(e) =>
                    setHatchPattern(
                      e.target.value as "diagonal" | "cross" | "concrete"
                    )
                  }
                  className="shrink-0 rounded border border-slate-600 bg-slate-950 px-1.5 py-0.5 text-white"
                >
                  <option value="diagonal">斜線</option>
                  <option value="cross">クロス</option>
                  <option value="concrete">RC躯体</option>
                </select>
              )}
              {tool === "polyline" && draftPoints.length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    const pts = [...draftPoints];
                    commitDocUpdate((prev) => ({
                      ...prev,
                      entities: [
                        ...prev.entities,
                        {
                          id: `pl-${Date.now()}`,
                          type: "polyline",
                          layerId: prev.activeLayerId,
                          color: "BYLAYER",
                          lineStyle: "BYLAYER",
                          lineWidth: 0,
                          points: pts,
                        },
                      ],
                    }));
                    completeOperationAndReturnToSelect("polyline");
                    setStatusNotice(
                      `ポリライン（${pts.length}頂点）を確定しました。`
                    );
                  }}
                  className="shrink-0 rounded bg-emerald-600 text-white px-2 py-0.5 font-bold"
                >
                  確定 ({draftPoints.length}点)
                </button>
              )}

              <span aria-hidden="true" className="h-3.5 w-px bg-slate-700 shrink-0 mx-0.5" />

              {/* Compact Direct Numeric Input */}
              <div className="shrink-0 flex items-center gap-1">
                <input
                  type="text"
                  data-testid="editor-numeric-input"
                  aria-label="数値ダイレクト入力"
                  value={numericBuffer}
                  onChange={(e) => setNumericBuffer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      executeNumericInput(numericBuffer);
                    }
                  }}
                  placeholder="数値 例:3600 / @1200,0"
                  className="w-36 rounded border border-slate-600 bg-slate-950 px-1.5 py-0.5 font-mono text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() => executeNumericInput(numericBuffer)}
                  className="rounded bg-slate-700 hover:bg-slate-600 text-white px-1.5 py-0.5 text-xs font-bold"
                >
                  確定
                </button>
              </div>

              {/* Compact Command Alias Input */}
              <div className="shrink-0 flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono">
                <span className="text-sky-400 font-bold">&gt;</span>
                <input
                  ref={commandInputRef}
                  data-cad-control-input="true"
                  aria-label="コマンドエイリアス入力"
                  type="text"
                  value={commandInput}
                  onChange={(e) =>
                    setCommandInput(e.target.value.toUpperCase().slice(0, 12))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.code === "Space") {
                      e.preventDefault();
                      if (commandInput.trim() !== "") {
                        executeCommandAliasInput(commandInput);
                      } else if (
                        tool === "select" &&
                        draftPoints.length === 0 &&
                        lastTool
                      ) {
                        activateToolOrCommand(lastTool, true);
                      }
                      e.currentTarget.blur();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      setCommandInput("");
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="コマンド"
                  className="w-16 bg-transparent text-xs font-bold text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>

              <span aria-hidden="true" className="h-3.5 w-px bg-slate-700 shrink-0 mx-0.5" />
            </>
          )}

          <span
            className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-bold text-white ${
              isViewMode ? "bg-emerald-600" : "bg-blue-600"
            }`}
          >
            {isViewMode ? "閲覧ガイド" : "操作ガイド"}
          </span>
          <span
            className="hidden sm:inline truncate font-medium text-slate-200 max-w-full sm:max-w-[260px]"
            title={statusGuideText}
          >
            {statusGuideText}
          </span>
          {statusNotice && (
            <span className="shrink-0 rounded bg-emerald-600/90 px-2 py-0.5 text-xs font-semibold text-white">
              {statusNotice}
            </span>
          )}
        </div>

        <div className="shrink-0 hidden md:flex items-center gap-2 font-mono text-xs text-slate-300">
          <span ref={coordDisplayRef} data-testid="cad-cursor-coords">
            X:0.0 Y:0.0 mm
          </span>
          <span>|</span>
          <span>Zoom:{(vp.zoom * 100).toFixed(2)}%</span>
          <span>|</span>
          <span>コメント:{comments.length}件</span>
        </div>
      </footer>

      {/* Modal: Independent Print & PDF Output Settings with Bidirectional Paper ⇔ Scale Recommendation */}
      {showPrintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 select-auto">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3.5 text-xs shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-bold text-base">
                  印刷とPDF出力設定（用紙 ⇔ 縮尺 双方向連動）
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  1:1実寸図面範囲（{paperScaleAnalysis.worldWidthMm.toLocaleString()}×
                  {paperScaleAnalysis.worldHeightMm.toLocaleString()}{" "}
                  mm）をもとに、推奨縮尺と必要用紙サイズをリアルタイム逆算します。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="shrink-0 whitespace-nowrap rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                閉じる
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block mb-1 font-semibold">
                  出力用紙サイズ
                </label>
                <select
                  data-testid="print-paper-select"
                  value={printCfg.paperSize}
                  onChange={(e) =>
                    setPrintCfg((p) => ({
                      ...p,
                      paperSize: e.target.value as PaperSize,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-bold"
                >
                  <option value="A4">A4 (297×210 mm)</option>
                  <option value="A3">A3 (420×297 mm)</option>
                  <option value="A2">A2 (594×420 mm)</option>
                  <option value="A1">A1 (841×594 mm)</option>
                </select>
              </div>

              <div>
                <label className="block mb-1 font-semibold">
                  用紙の向き
                </label>
                <select
                  data-testid="print-orientation-select"
                  value={printCfg.orientation}
                  onChange={(e) =>
                    setPrintCfg((p) => ({
                      ...p,
                      orientation: e.target.value as PaperOrientation,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-bold"
                >
                  <option value="landscape">横</option>
                  <option value="portrait">縦</option>
                </select>
              </div>
            </div>

            {/* Direction 1: Selected Paper -> Recommended Scale */}
            <div
              data-testid="paper-to-scale-recommendation"
              className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 p-3 flex flex-wrap items-center justify-between gap-2"
            >
              <div>
                <div className="font-bold text-blue-900 dark:text-blue-200">
                  {printCfg.paperSize} 用紙に全体が収まる推奨縮尺:{" "}
                  <span>{paperScaleAnalysis.recommendedRatioLabelForPaper}</span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  有効描画領域: {paperScaleAnalysis.usablePaperWidthMm}×
                  {paperScaleAnalysis.usablePaperHeightMm} mm
                </div>
              </div>
              {paperScaleAnalysis.recommendedScaleForPaper ? (
                <button
                  type="button"
                  onClick={() =>
                    setPrintCfg((p) => ({
                      ...p,
                      scaleMode: "fixed",
                      scale: paperScaleAnalysis.recommendedScaleForPaper!,
                    }))
                  }
                  className="rounded-lg bg-blue-600 hover:bg-blue-700 px-2.5 py-1.5 text-xs font-bold text-white shrink-0"
                >
                  推奨縮尺 ({paperScaleAnalysis.recommendedScaleForPaper}) を適用
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setPrintCfg((p) => ({ ...p, scaleMode: "fit" }))
                  }
                  className="rounded-lg bg-blue-600 hover:bg-blue-700 px-2.5 py-1.5 text-xs font-bold text-white shrink-0"
                >
                  用紙にフィットへ切替
                </button>
              )}
            </div>

            <div className="space-y-2">
              <label className="block font-semibold">縮尺と拡大縮小モード</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="print-scale-mode-fit"
                  onClick={() =>
                    setPrintCfg((p) => ({ ...p, scaleMode: "fit" }))
                  }
                  className={`rounded-xl border p-2.5 text-left ${
                    printCfg.scaleMode === "fit"
                      ? "border-blue-600 bg-blue-50 dark:bg-blue-950/60 font-bold"
                      : "border-slate-300 dark:border-slate-700"
                  }`}
                >
                  <div>用紙にフィット</div>
                  <div className="text-xs text-slate-500 font-normal">
                    作図範囲全体を選択した用紙サイズへ自動拡大縮小
                  </div>
                </button>
                <button
                  type="button"
                  data-testid="print-scale-mode-fixed"
                  onClick={() =>
                    setPrintCfg((p) => ({ ...p, scaleMode: "fixed" }))
                  }
                  className={`rounded-xl border p-2.5 text-left ${
                    printCfg.scaleMode === "fixed"
                      ? "border-blue-600 bg-blue-50 dark:bg-blue-950/60 font-bold"
                      : "border-slate-300 dark:border-slate-700"
                  }`}
                >
                  <div>実寸縮尺を指定</div>
                  <div className="text-xs text-slate-500 font-normal">
                    1:20 / 1:50 / 1:100 等の正確な建築縮尺で出力
                  </div>
                </button>
              </div>

              {printCfg.scaleMode === "fixed" && (
                <div className="pt-1 space-y-2">
                  <div>
                    <label className="block mb-1 text-slate-500">出力縮尺</label>
                    <select
                      data-testid="print-scale-select"
                      value={printCfg.scale}
                      onChange={(e) =>
                        setPrintCfg((p) => ({ ...p, scale: e.target.value }))
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                    >
                      <option value="1:10">1:10</option>
                      <option value="1:20">1:20</option>
                      <option value="1:30">1:30</option>
                      <option value="1:50">1:50</option>
                      <option value="1:100">1:100</option>
                      <option value="1:200">1:200</option>
                      <option value="1:500">1:500</option>
                    </select>
                  </div>

                  {/* Direction 2: Selected Scale -> Required Paper Size & Overflow Warning */}
                  <div
                    data-testid="scale-to-paper-recommendation"
                    className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2 ${
                      paperScaleAnalysis.fitsSelectedPaper
                        ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200"
                        : "border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200"
                    }`}
                  >
                    <div className="font-semibold">
                      {paperScaleAnalysis.fitsSelectedPaper ? "✓ " : "⚠ "}
                      {paperScaleAnalysis.scaleStatusMessage}
                    </div>
                    {!paperScaleAnalysis.fitsSelectedPaper &&
                      paperScaleAnalysis.recommendedPaperForScale && (
                        <button
                          type="button"
                          onClick={() =>
                            setPrintCfg((p) => ({
                              ...p,
                              paperSize:
                                paperScaleAnalysis.recommendedPaperForScale!,
                            }))
                          }
                          className="rounded-lg bg-amber-600 hover:bg-amber-700 px-2.5 py-1.5 text-xs font-bold text-white shrink-0"
                        >
                          {paperScaleAnalysis.recommendedPaperForScale} に変更
                        </button>
                      )}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <label className="block font-semibold">
                  カラーモード（印刷とPDF出力専用）
                </label>
                <span className="text-xs text-slate-500">
                  画面表示色には影響しません
                </span>
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                {PRINT_COLOR_MODE_OPTIONS.map((opt) => {
                  const selected =
                    (printCfg.colorMode || "color_adjusted") === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`print-color-mode-${opt.value}`}
                      onClick={() =>
                        setPrintCfg((p) => ({ ...p, colorMode: opt.value }))
                      }
                      className={`rounded-xl border p-2.5 text-left transition ${
                        selected
                          ? "border-blue-600 bg-blue-50 dark:bg-blue-950/60 ring-1 ring-blue-500"
                          : "border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      }`}
                    >
                      <div className="flex items-center gap-1 flex-wrap font-bold text-xs">
                        <span>{opt.label}</span>
                        {opt.recommended && (
                          <span className="rounded bg-blue-600 text-white px-1 py-0.2 text-xs font-bold">
                            推奨
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                        {opt.description}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-2.5 flex flex-col items-center gap-1.5">
                <div className="w-full flex items-center justify-between text-xs text-slate-500">
                  <span>出力プレビュー（白背景）</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {PRINT_COLOR_MODE_OPTIONS.find(
                      (o) =>
                        o.value === (printCfg.colorMode || "color_adjusted")
                    )?.label || "カラー（白背景向け補正）"}
                  </span>
                </div>
                <canvas
                  ref={printPreviewCanvasRef}
                  data-testid="print-preview-canvas"
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white shadow-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-1.5 font-medium">
                <input
                  type="checkbox"
                  checked={printCfg.includeTitleFrame}
                  onChange={(e) =>
                    setPrintCfg((p) => ({
                      ...p,
                      includeTitleFrame: e.target.checked,
                    }))
                  }
                />
                外枠と表題欄を出力
              </label>
              <label className="flex items-center gap-1.5 font-medium">
                <input
                  type="checkbox"
                  data-testid="print-include-qr-checkbox"
                  checked={printCfg.includeQrCode}
                  onChange={(e) =>
                    setPrintCfg((p) => ({
                      ...p,
                      includeQrCode: e.target.checked,
                    }))
                  }
                />
                閲覧ビューQRコードを用紙右下に埋め込む
              </label>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
              <button
                type="button"
                disabled={printBusy}
                onClick={async () => {
                  setPrintBusy(true);
                  try {
                    let url = activeQrShareUrl;
                    if (printCfg.includeQrCode && !url && canEditCad) {
                      const res = await fetch(
                        `/api/drawings/${drawingId}/share`,
                        {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            label: `${title} 共有QR`,
                            expiresInDays: 0,
                            allowComments: true,
                          }),
                        }
                      );
                      if (res.ok) {
                        const out = (await res.json()) as {
                          link: { url: string };
                        };
                        url = out.link.url;
                        await refreshShareLinks();
                      }
                    }
                    await openBrowserPrintDialog({
                      doc: effectiveDoc,
                      printConfig: printCfg,
                      shareUrl: printCfg.includeQrCode ? url || null : null,
                      paperSize: printCfg.paperSize,
                      orientation: printCfg.orientation,
                    });
                  } finally {
                    setPrintBusy(false);
                  }
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                プリンタ印刷
              </button>

              <button
                type="button"
                data-testid="print-pdf-download-btn"
                disabled={printBusy}
                onClick={async () => {
                  setPrintBusy(true);
                  try {
                    let url = activeQrShareUrl;
                    if (printCfg.includeQrCode && !url && canEditCad) {
                      const res = await fetch(
                        `/api/drawings/${drawingId}/share`,
                        {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            label: `${title} 共有QR`,
                            expiresInDays: 0,
                            allowComments: true,
                          }),
                        }
                      );
                      if (res.ok) {
                        const out = (await res.json()) as {
                          link: { url: string };
                        };
                        url = out.link.url;
                        await refreshShareLinks();
                      }
                    }
                    if (canEditCad) {
                      await fetch(`/api/drawings/${drawingId}/revisions`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          action: "milestone_export",
                          exportFormat: "PDF",
                        }),
                      }).catch(() => {});
                    }
                    await exportCadDocumentToPdf({
                      doc: effectiveDoc,
                      printConfig: printCfg,
                      shareUrl: printCfg.includeQrCode ? url || null : null,
                      fileName: `${drawingNumber}_${title}_${printCfg.paperSize}.pdf`,
                    });
                    setShowPrintModal(false);
                  } finally {
                    setPrintBusy(false);
                  }
                }}
                className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 font-bold text-white disabled:opacity-50"
              >
                PDFダウンロード
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Unified Share (QR / Link / Collaborators) & Export (Print / PDF / DXF / JWW) */}
      {showShareQrModal && (
        <div
          data-testid="editor-share-qr-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 select-auto"
        >
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5 text-xs shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-bold text-base flex items-center gap-1.5">
                  <Share2 className="h-4 w-4 text-emerald-600" />
                  <span>共有と出力</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 truncate max-w-[340px]">
                  [{drawingNumber}] {title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShareQrModal(false)}
                className="shrink-0 whitespace-nowrap rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                閉じる
              </button>
            </div>

            {/* Section 1: QR / Link Share */}
            <section
              data-testid="share-modal-qr-section"
              className="space-y-3.5"
            >
              <div className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-200">
                <QrCode className="h-3.5 w-3.5 text-emerald-600" />
                <span>QR / リンク共有</span>
              </div>
              <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <div className="font-semibold">
                  ゲスト閲覧は7日間有効（無料アカウント作成で期限延長、複製で無期限保存）
                </div>
                <div className="text-amber-800/90 dark:text-amber-300/90">
                  ブラウザの仕様上、スクリーンショットや画面録画までは完全に防止できません。
                </div>
              </div>

              {shareQrBusy ? (
                <div className="py-10 text-center text-slate-500">
                  QRコードを準備中...
                </div>
              ) : shareLinks[0] && shareQrDataUrl ? (
                <div className="space-y-3">
                  <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={shareQrDataUrl}
                      alt="共有QRコード"
                      className="h-44 w-44 object-contain"
                    />
                    <div className="text-xs text-slate-600 font-semibold">
                      スマートフォンのカメラで読み取ると図面を開けます
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={shareLinks[0].url}
                      className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(shareLinks[0].url);
                        setShareQrCopied(true);
                        setTimeout(() => setShareQrCopied(false), 1800);
                      }}
                      className="shrink-0 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 font-bold text-white"
                    >
                      {shareQrCopied ? "コピー完了" : "リンクをコピー"}
                    </button>
                  </div>

                  {canEditCad && (
                    <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2">
                      <div>
                        <div className="font-bold">コメント投稿を許可</div>
                        <div className="text-xs text-slate-500">
                          OFFにすると共有リンクからの新規コメントと返信を停止します
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        data-testid="share-allow-comments-toggle"
                        checked={shareLinks[0].allowComments !== false}
                        onChange={(e) =>
                          void handleToggleShareAllowComments(
                            shareLinks[0].id,
                            e.target.checked
                          )
                        }
                        className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                      />
                    </label>
                  )}

                  {canEditCad && shareLinks[0].reissueRequestedAt && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2">
                      <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                        再発行依頼あり
                      </span>
                      <button
                        type="button"
                        disabled={shareControlBusy}
                        onClick={async () => {
                          setShareControlBusy(true);
                          try {
                            const days = Math.max(
                              1,
                              Number(shareExpiryDaysInput) ||
                                sharePolicy?.maxExpiresDays.defaultDays ||
                                7
                            );
                            const r = await fetch(`/api/share/${shareLinks[0].id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                isActive: true,
                                extendFromNow: true,
                                expiresInDays: days,
                              }),
                            });
                            if (r.ok) {
                              await refreshShareLinks();
                              setStatusNotice(`共有リンクを再発行しました（${days}日間有効）。`);
                            }
                          } finally {
                            setShareControlBusy(false);
                          }
                        }}
                        className="rounded-lg bg-rose-600 hover:bg-rose-700 px-2.5 py-1 text-xs font-bold text-white disabled:opacity-50"
                      >
                        再発行（期限延長）
                      </button>
                    </div>
                  )}

                  {canEditCad && sharePolicyAllowed && sharePolicy && (
                    <div
                      data-testid="share-modal-policy-controls"
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2"
                    >
                      <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        法人向け共有制御
                      </div>
                      {(
                        [
                          {
                            key: "disableDownload",
                            label: "ダウンロード禁止",
                            checked: Boolean(shareLinks[0].disableDownload),
                          },
                          {
                            key: "disableCopy",
                            label: "複製禁止",
                            checked: Boolean(shareLinks[0].disableCopy),
                          },
                          {
                            key: "disableReshare",
                            label: "再共有禁止",
                            checked: Boolean(shareLinks[0].disableReshare),
                          },
                        ] as const
                      ).map((ctrl) => {
                        const locked = sharePolicy[ctrl.key].locked;
                        return (
                          <label
                            key={ctrl.key}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="flex items-center gap-1.5">
                              <span>{ctrl.label}</span>
                              {locked && (
                                <span className="rounded bg-amber-100 dark:bg-amber-950 px-1.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                                  管理者固定
                                </span>
                              )}
                            </span>
                            <input
                              type="checkbox"
                              disabled={locked || shareControlBusy}
                              checked={ctrl.checked}
                              onChange={async (e) => {
                                setShareControlBusy(true);
                                try {
                                  const r = await fetch(
                                    `/api/share/${shareLinks[0].id}`,
                                    {
                                      method: "PATCH",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({
                                        [ctrl.key]: e.target.checked,
                                      }),
                                    }
                                  );
                                  if (r.ok) {
                                    await refreshShareLinks();
                                  }
                                } finally {
                                  setShareControlBusy(false);
                                }
                              }}
                              className="h-4 w-4 rounded border-slate-300 accent-blue-600 disabled:opacity-50"
                            />
                          </label>
                        );
                      })}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800 text-xs">
                        <span className="flex items-center gap-1.5">
                          <span>有効期限（上限 {sharePolicy.maxExpiresDays.maxDays} 日）</span>
                          {sharePolicy.maxExpiresDays.locked && (
                            <span className="rounded bg-amber-100 dark:bg-amber-950 px-1.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                              管理者固定
                            </span>
                          )}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={sharePolicy.maxExpiresDays.maxDays}
                            disabled={
                              sharePolicy.maxExpiresDays.locked || shareControlBusy
                            }
                            value={shareExpiryDaysInput}
                            onChange={(e) => setShareExpiryDaysInput(e.target.value)}
                            className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right text-xs disabled:opacity-50"
                          />
                          <span>日</span>
                          {!sharePolicy.maxExpiresDays.locked && (
                            <button
                              type="button"
                              disabled={shareControlBusy}
                              onClick={async () => {
                                setShareControlBusy(true);
                                try {
                                  const days = Math.max(
                                    1,
                                    Math.min(
                                      sharePolicy.maxExpiresDays.maxDays,
                                      Number(shareExpiryDaysInput) ||
                                        sharePolicy.maxExpiresDays.defaultDays
                                    )
                                  );
                                  const r = await fetch(
                                    `/api/share/${shareLinks[0].id}`,
                                    {
                                      method: "PATCH",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({
                                        expiresInDays: days,
                                        extendFromNow: true,
                                      }),
                                    }
                                  );
                                  if (r.ok) {
                                    await refreshShareLinks();
                                    setStatusNotice(`共有有効期限を ${days} 日間に更新しました。`);
                                  }
                                } finally {
                                  setShareControlBusy(false);
                                }
                              }}
                              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                            >
                              期限を更新
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {canEditCad && ownershipKind === "OWNER" && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!shareCollabEmail.trim()) return;
                        setShareCollabBusy(true);
                        setShareCollabMsg(null);
                        try {
                          const res = await fetch(
                            `/api/drawings/${drawingId}/collaborators`,
                            {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                email: shareCollabEmail.trim(),
                              }),
                            }
                          );
                          const data = (await res.json()) as {
                            error?: string;
                            collaborator?: { displayName: string };
                          };
                          if (!res.ok) {
                            setShareCollabMsg(
                              data.error || "招待に失敗しました。"
                            );
                          } else {
                            setShareCollabMsg(
                              `${data.collaborator?.displayName || shareCollabEmail} へ「参照」共有しました。`
                            );
                            setShareCollabEmail("");
                          }
                        } finally {
                          setShareCollabBusy(false);
                        }
                      }}
                      className="space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-3"
                    >
                      <div className="font-bold flex items-center gap-1 text-purple-800 dark:text-purple-300">
                        <Users className="h-3.5 w-3.5" />
                        <span>アカウント指定で「参照」共有</span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="email"
                          required
                          value={shareCollabEmail}
                          onChange={(e) => setShareCollabEmail(e.target.value)}
                          placeholder="partner@example.com"
                          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="submit"
                          disabled={shareCollabBusy}
                          className="shrink-0 rounded-lg bg-purple-600 hover:bg-purple-700 px-3 py-1.5 font-bold text-white disabled:opacity-50"
                        >
                          招待
                        </button>
                      </div>
                      {shareCollabMsg && (
                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          {shareCollabMsg}
                        </div>
                      )}
                    </form>
                  )}
                </div>
              ) : (
                <div className="py-6 text-center text-slate-500">
                  まだ有効な共有リンクが発行されていません。オーナーが共有リンクを発行するとここにQRコードが表示されます。
                </div>
              )}
            </section>

            {/* Section 2: Unified Export (Print / PDF / DXF / JWW) */}
            <section
              data-testid="share-modal-export-section"
              className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5"
            >
              <div className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-200">
                <Download className="h-3.5 w-3.5 text-blue-600" />
                <span>出力（印刷 / PDF / DXF / JWW）</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  data-testid="share-export-print-btn"
                  onClick={() => {
                    setShowShareQrModal(false);
                    setShowPrintModal(true);
                  }}
                  className="inline-flex flex-col items-center justify-center gap-1 rounded-xl border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 py-2.5 px-2 font-bold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition"
                >
                  <Printer className="h-4 w-4" />
                  <span>印刷</span>
                </button>
                <button
                  type="button"
                  data-testid="share-export-pdf-btn"
                  onClick={() => {
                    setShowShareQrModal(false);
                    setShowPrintModal(true);
                  }}
                  className="inline-flex flex-col items-center justify-center gap-1 rounded-xl border border-blue-400 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 py-2.5 px-2 font-bold hover:bg-blue-100 dark:hover:bg-blue-900/50 transition"
                >
                  <FileText className="h-4 w-4" />
                  <span>PDF</span>
                </button>
                <a
                  href={`/api/drawings/${drawingId}/export?format=dxf`}
                  data-testid="share-export-dxf-btn"
                  className="inline-flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 py-2.5 px-2 font-bold hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                  title="DXF形式（業界標準メイン）をダウンロード"
                >
                  <Download className="h-4 w-4" />
                  <span>DXF</span>
                </a>
                <button
                  type="button"
                  data-testid="share-export-jww-btn"
                  onClick={() => {
                    setShowShareQrModal(false);
                    setShowJwwExportModal(true);
                  }}
                  className="inline-flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 py-2.5 px-2 font-bold hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                  title="用紙サイズと縮尺を指定してJWW形式をダウンロード"
                >
                  <Download className="h-4 w-4" />
                  <span>JWW</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Modal: New Pinned Comment Input (View mode pin placement) */}
      {pendingPinPoint && (
        <NewPinCommentDialog
          point={pendingPinPoint}
          busy={pinCreateBusy}
          onSubmit={handleCreatePinComment}
          onCancel={() => setPendingPinPoint(null)}
        />
      )}

      {/* Modal: Unsaved Changes 3-Way Confirmation before Switching Drawing */}
      {pendingSwitchDrawingId && (
        <UnsavedSwitchConfirmDialog
          busy={saving}
          onSaveAndSwitch={async () => {
            const target = pendingSwitchDrawingId;
            const ok = await handleSaveDrawing();
            if (ok && target) {
              setPendingSwitchDrawingId(null);
              performNavigateToDrawing(target);
            }
          }}
          onDiscardAndSwitch={() => {
            const target = pendingSwitchDrawingId;
            setPendingSwitchDrawingId(null);
            if (target) {
              performNavigateToDrawing(target);
            }
          }}
          onCancel={() => setPendingSwitchDrawingId(null)}
        />
      )}

      {/* Modal: One-Time JWW Output Paper & Scale Dialog */}
      {showJwwExportModal && (
        <EditorJwwExportDialog
          drawingId={drawingId}
          drawingNumber={drawingNumber}
          title={title}
          defaultPaperSize={userOutputDefaults.paperSize}
          defaultScale={userOutputDefaults.scale}
          onClose={() => setShowJwwExportModal(false)}
          onExported={(paperSize, scale) => {
            const url = `/api/drawings/${drawingId}/export?format=jww&paperSize=${encodeURIComponent(
              paperSize
            )}&scale=${encodeURIComponent(scale)}`;
            const a = document.createElement("a");
            a.href = url;
            a.click();
            setShowJwwExportModal(false);
            setStatusNotice(
              `JWW形式（${paperSize} / ${scale}）をダウンロードしました。`
            );
          }}
        />
      )}

      {/* Modal: 2D Drawing Revisions & Snapshots */}
      {showRevisionsModal && (
        <DrawingRevisionsModal
          drawingId={drawingId}
          drawingTitle={title}
          canEdit={canEditCad}
          isDrawingProtected={isProtected}
          onClose={() => setShowRevisionsModal(false)}
          onRestored={({ cadData, currentRevisionNo }) => {
            setDoc(cadData as unknown as CadDocument);
            setStatusNotice(
              `過去版から復元しました（現在 Rev.${currentRevisionNo} / 工程メモは変更されていません）。`
            );
          }}
        />
      )}
    </div>
  );
}
