export type RadialMenuActionId =
  | "zoomFit"
  | "copy"
  | "move"
  | "delete"
  | "line"
  | "measure"
  | "select"
  | "trim";

export type RadialMenuDirection =
  | "N"
  | "NE"
  | "E"
  | "SE"
  | "S"
  | "SW"
  | "W"
  | "NW";

export interface RadialMenuItem {
  id: RadialMenuActionId;
  label: string;
  direction: RadialMenuDirection;
  angleFromTopDeg: number;
}

export interface RadialMenuSelection {
  cancelled: boolean;
  sectorIndex: number | null;
  item: RadialMenuItem | null;
  distance: number;
  angleFromTopDeg: number;
}

export interface RadialMenuLabelPosition {
  id: RadialMenuActionId;
  label: string;
  x: number;
  y: number;
}

export type RightDragMenuPhase = "idle" | "pending" | "open";

export interface RightDragMenuSession {
  phase: RightDragMenuPhase;
  originX: number;
  originY: number;
  cursorX: number;
  cursorY: number;
  shiftKey: boolean;
}

export interface RightDragMoveResult {
  session: RightDragMenuSession;
  justOpened: boolean;
  shouldBlockToolHandlers: boolean;
  suppressToolOverlay: boolean;
}

export type RightDragFinishResult =
  | { outcome: "none"; consumeEvent: false }
  | {
      outcome: "tap";
      originX: number;
      originY: number;
      shiftKey: boolean;
      consumeEvent: true;
    }
  | {
      outcome: "cancel";
      originX: number;
      originY: number;
      consumeEvent: true;
    }
  | {
      outcome: "select";
      actionId: RadialMenuActionId;
      item: RadialMenuItem;
      originX: number;
      originY: number;
      consumeEvent: true;
    };

export const RADIAL_MENU_TRIGGER_PX = 12;
export const RADIAL_MENU_CANCEL_RADIUS_PX = 10;
export const RADIAL_MENU_RING_RADIUS_PX = 84;
export const RADIAL_MENU_LABEL_RADIUS_PX = 104;
export const RIGHT_DRAG_COOLDOWN_MS = 250;

export function createIdleRightDragSession(): RightDragMenuSession {
  return {
    phase: "idle",
    originX: 0,
    originY: 0,
    cursorX: 0,
    cursorY: 0,
    shiftKey: false,
  };
}

export function isRightDragSessionActive(session: RightDragMenuSession): boolean {
  return session.phase !== "idle";
}

export function isRightDragBlocked(
  session: RightDragMenuSession,
  lastActionCloseTsMs: number,
  nowMs = Date.now(),
  cooldownMs = RIGHT_DRAG_COOLDOWN_MS
): boolean {
  if (session.phase !== "idle") return true;
  if (lastActionCloseTsMs > 0 && nowMs - lastActionCloseTsMs < cooldownMs) {
    return true;
  }
  return false;
}

export function beginRightDragSession(
  originX: number,
  originY: number,
  shiftKey: boolean
): RightDragMenuSession {
  return {
    phase: "pending",
    originX,
    originY,
    cursorX: originX,
    cursorY: originY,
    shiftKey,
  };
}

export function updateRightDragSession(
  session: RightDragMenuSession,
  cursorX: number,
  cursorY: number,
  triggerPx = RADIAL_MENU_TRIGGER_PX
): RightDragMoveResult {
  if (session.phase === "idle") {
    return {
      session,
      justOpened: false,
      shouldBlockToolHandlers: false,
      suppressToolOverlay: false,
    };
  }

  const dist = Math.hypot(cursorX - session.originX, cursorY - session.originY);
  if (session.phase === "pending") {
    if (dist >= triggerPx) {
      return {
        session: {
          ...session,
          phase: "open",
          cursorX,
          cursorY,
        },
        justOpened: true,
        shouldBlockToolHandlers: true,
        suppressToolOverlay: true,
      };
    }
    return {
      session: {
        ...session,
        cursorX,
        cursorY,
      },
      justOpened: false,
      shouldBlockToolHandlers: true,
      suppressToolOverlay: false,
    };
  }

  return {
    session: {
      ...session,
      cursorX,
      cursorY,
    },
    justOpened: false,
    shouldBlockToolHandlers: true,
    suppressToolOverlay: true,
  };
}

export function finishRightDragSession(
  session: RightDragMenuSession,
  cursorX: number,
  cursorY: number,
  cancelRadiusPx = RADIAL_MENU_CANCEL_RADIUS_PX
): RightDragFinishResult {
  if (session.phase === "idle") {
    return { outcome: "none", consumeEvent: false };
  }

  if (session.phase === "pending") {
    return {
      outcome: "tap",
      originX: session.originX,
      originY: session.originY,
      shiftKey: session.shiftKey,
      consumeEvent: true,
    };
  }

  const sel = resolveRadialMenuSelection(
    cursorX - session.originX,
    cursorY - session.originY,
    cancelRadiusPx
  );
  if (sel.cancelled || !sel.item) {
    return {
      outcome: "cancel",
      originX: session.originX,
      originY: session.originY,
      consumeEvent: true,
    };
  }

  return {
    outcome: "select",
    actionId: sel.item.id,
    item: sel.item,
    originX: session.originX,
    originY: session.originY,
    consumeEvent: true,
  };
}

export const RADIAL_MENU_ITEMS: readonly RadialMenuItem[] = [
  { id: "zoomFit", label: "全体表示", direction: "N", angleFromTopDeg: 0 },
  { id: "copy", label: "複写", direction: "NE", angleFromTopDeg: 45 },
  { id: "move", label: "移動", direction: "E", angleFromTopDeg: 90 },
  { id: "delete", label: "消去", direction: "SE", angleFromTopDeg: 135 },
  { id: "line", label: "線分", direction: "S", angleFromTopDeg: 180 },
  { id: "measure", label: "計測", direction: "SW", angleFromTopDeg: 225 },
  { id: "select", label: "選択", direction: "W", angleFromTopDeg: 270 },
  { id: "trim", label: "トリム", direction: "NW", angleFromTopDeg: 315 },
] as const;

export function resolveRadialMenuSelection(
  dx: number,
  dy: number,
  cancelRadiusPx = RADIAL_MENU_CANCEL_RADIUS_PX
): RadialMenuSelection {
  const distance = Math.hypot(dx, dy);
  if (distance < cancelRadiusPx) {
    return {
      cancelled: true,
      sectorIndex: null,
      item: null,
      distance,
      angleFromTopDeg: 0,
    };
  }

  const rawDeg = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const angleFromTopDeg = ((rawDeg % 360) + 360) % 360;
  const sectorIndex = Math.floor(((angleFromTopDeg + 22.5) % 360) / 45);
  const item = RADIAL_MENU_ITEMS[sectorIndex] ?? null;

  return {
    cancelled: item === null,
    sectorIndex: item ? sectorIndex : null,
    item,
    distance,
    angleFromTopDeg,
  };
}

export function computeClampedRadialLabelPositions(
  originX: number,
  originY: number,
  containerWidth: number,
  containerHeight: number,
  labelRadiusPx = RADIAL_MENU_LABEL_RADIUS_PX
): RadialMenuLabelPosition[] {
  const padX = 44;
  const padY = 20;
  const maxX = Math.max(padX, containerWidth - padX);
  const maxY = Math.max(padY, containerHeight - padY);

  return RADIAL_MENU_ITEMS.map((item) => {
    const rad = (item.angleFromTopDeg * Math.PI) / 180;
    const rawX = originX + Math.sin(rad) * labelRadiusPx;
    const rawY = originY - Math.cos(rad) * labelRadiusPx;
    return {
      id: item.id,
      label: item.label,
      x: Math.max(padX, Math.min(maxX, rawX)),
      y: Math.max(padY, Math.min(maxY, rawY)),
    };
  });
}

export function buildSectorArcPath(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startFromTopDeg: number,
  endFromTopDeg: number
): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const sRad = toRad(startFromTopDeg);
  const eRad = toRad(endFromTopDeg);

  const ox1 = cx + Math.sin(sRad) * outerR;
  const oy1 = cy - Math.cos(sRad) * outerR;
  const ox2 = cx + Math.sin(eRad) * outerR;
  const oy2 = cy - Math.cos(eRad) * outerR;

  const ix2 = cx + Math.sin(eRad) * innerR;
  const iy2 = cy - Math.cos(eRad) * innerR;
  const ix1 = cx + Math.sin(sRad) * innerR;
  const iy1 = cy - Math.cos(sRad) * innerR;

  const sweepDeg = (((endFromTopDeg - startFromTopDeg) % 360) + 360) % 360;
  const largeArcFlag = sweepDeg > 180 ? 1 : 0;

  return [
    `M ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArcFlag} 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)}`,
    `L ${ix2.toFixed(2)} ${iy2.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArcFlag} 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    "Z",
  ].join(" ");
}
