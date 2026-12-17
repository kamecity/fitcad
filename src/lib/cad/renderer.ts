import {
  getPaperSheetMm,
  type CadDocument,
  type CadEntity,
  type LineStyle,
  type PaperOrientation,
  type PaperSize,
  type Point2D,
} from "./types";
import {
  detectLayerInterferences,
  dist2D,
  getEntityBoundingBox,
  resolveEntityDisplayColor,
} from "./geometry";

export interface ViewportTransform {
  panX: number; // screen pixels
  panY: number; // screen pixels
  zoom: number; // pixels per mm
}

export function worldToScreen(pt: Point2D, vp: ViewportTransform): Point2D {
  return {
    x: vp.panX + pt.x * vp.zoom,
    y: vp.panY - pt.y * vp.zoom,
  };
}

export function screenToWorld(pt: Point2D, vp: ViewportTransform): Point2D {
  return {
    x: (pt.x - vp.panX) / vp.zoom,
    y: (vp.panY - pt.y) / vp.zoom,
  };
}

function applyDashPattern(
  ctx: CanvasRenderingContext2D,
  style: LineStyle,
  scale = 1
) {
  if (style === "dashed") {
    ctx.setLineDash([8 * scale, 5 * scale]);
  } else if (style === "center") {
    ctx.setLineDash([14 * scale, 4 * scale, 3 * scale, 4 * scale]);
  } else if (style === "dotted") {
    ctx.setLineDash([2 * scale, 4 * scale]);
  } else {
    ctx.setLineDash([]);
  }
}

export interface RenderOptions {
  darkCanvas: boolean;
  selectedIds: Set<string>;
  previewEntity?: CadEntity | null;
  measurePoints?: Point2D[];
  qrImageElement?: HTMLImageElement | HTMLCanvasElement | null;
  qrBadgeLabel?: string;
  hideBackgroundGrid?: boolean;
  hideClashMarkers?: boolean;
  overrideFrameSpec?: {
    enabled: boolean;
    paperSize: PaperSize;
    orientation: PaperOrientation;
    scale: string;
    worldBounds?: { fx: number; fy: number; frameW: number; frameH: number };
  };
}

export function getTitleFrameWorldRect(
  doc: CadDocument,
  override?: {
    paperSize?: PaperSize;
    orientation?: PaperOrientation;
    scale?: string;
  }
): { fx: number; fy: number; frameW: number; frameH: number; scaleDenom: number } {
  const tb = doc.titleBlock;
  const paperSize = override?.paperSize || tb.paperSize || "A3";
  const orientation = override?.orientation || tb.orientation || "landscape";
  const scaleStr = override?.scale || tb.scale || "1:50";
  const scaleDenom = Math.max(1, Number(scaleStr.split(":")[1]) || 50);
  const sheet = getPaperSheetMm(paperSize, orientation);
  const frameW = sheet.widthMm * scaleDenom;
  const frameH = sheet.heightMm * scaleDenom;
  return {
    fx: -2200,
    fy: -1800,
    frameW,
    frameH,
    scaleDenom,
  };
}

export function computeDrawingContentBounds(doc: CadDocument): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  const visibleLayers = new Set(
    doc.layers.filter((l) => l.visible).map((l) => l.id)
  );
  const ents = doc.entities.filter((e) => visibleLayers.has(e.layerId));

  if (ents.length === 0) {
    const f = getTitleFrameWorldRect(doc);
    return {
      minX: f.fx,
      minY: f.fy,
      maxX: f.fx + f.frameW,
      maxY: f.fy + f.frameH,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const e of ents) {
    const bb = getEntityBoundingBox(e);
    if (bb.minX < minX) minX = bb.minX;
    if (bb.minY < minY) minY = bb.minY;
    if (bb.maxX > maxX) maxX = bb.maxX;
    if (bb.maxY > maxY) maxY = bb.maxY;
  }
  const padX = Math.max(400, (maxX - minX) * 0.08);
  const padY = Math.max(400, (maxY - minY) * 0.08);
  return {
    minX: minX - padX,
    minY: minY - padY,
    maxX: maxX + padX,
    maxY: maxY + padY,
  };
}

export function renderCadScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  doc: CadDocument,
  vp: ViewportTransform,
  opts: RenderOptions
) {
  ctx.save();
  ctx.fillStyle = opts.darkCanvas ? "#090e1a" : "#ffffff";
  ctx.fillRect(0, 0, width, height);

  if (!opts.hideBackgroundGrid) {
    const rawStep = doc.gridStepMm || 100;
    let stepMm = rawStep;
    while (stepMm * vp.zoom < 18) stepMm *= 5;
    while (stepMm * vp.zoom > 140) stepMm /= 2;

    const topLeft = screenToWorld({ x: 0, y: 0 }, vp);
    const bottomRight = screenToWorld({ x: width, y: height }, vp);
    const minX =
      Math.floor(Math.min(topLeft.x, bottomRight.x) / stepMm) * stepMm;
    const maxX =
      Math.ceil(Math.max(topLeft.x, bottomRight.x) / stepMm) * stepMm;
    const minY =
      Math.floor(Math.min(topLeft.y, bottomRight.y) / stepMm) * stepMm;
    const maxY =
      Math.ceil(Math.max(topLeft.y, bottomRight.y) / stepMm) * stepMm;

    ctx.strokeStyle = opts.darkCanvas
      ? "rgba(148, 163, 184, 0.11)"
      : "rgba(15, 23, 42, 0.07)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = minX; gx <= maxX; gx += stepMm) {
      const sx = vp.panX + gx * vp.zoom;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let gy = minY; gy <= maxY; gy += stepMm) {
      const sy = vp.panY - gy * vp.zoom;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();

    const originScr = worldToScreen({ x: 0, y: 0 }, vp);
    ctx.strokeStyle = opts.darkCanvas
      ? "rgba(56, 189, 248, 0.35)"
      : "rgba(37, 99, 235, 0.25)";
    ctx.beginPath();
    ctx.moveTo(originScr.x - 16, originScr.y);
    ctx.lineTo(originScr.x + 16, originScr.y);
    ctx.moveTo(originScr.x, originScr.y - 16);
    ctx.lineTo(originScr.x, originScr.y + 16);
    ctx.stroke();
  }

  const showFrame = opts.overrideFrameSpec
    ? opts.overrideFrameSpec.enabled
    : Boolean(doc.titleBlock?.enabled);

  if (showFrame) {
    drawTitleBlockFrame(ctx, doc, vp, opts);
  }

  const layerMap = new Map(doc.layers.map((l) => [l.id, l]));

  const drawSingleEntity = (ent: CadEntity, isPreview = false) => {
    const layer = layerMap.get(ent.layerId);
    if (!isPreview && layer && !layer.visible) return;

    const isSelected = opts.selectedIds.has(ent.id);
    const strokeColor = isSelected
      ? "#f59e0b"
      : resolveEntityDisplayColor(ent, layer, opts.darkCanvas);

    const style: LineStyle =
      ent.lineStyle === "BYLAYER"
        ? layer?.lineStyle || "solid"
        : ent.lineStyle;
    const baseWidth =
      ent.lineWidth > 0 ? ent.lineWidth : layer?.lineWidth || 1.5;

    ctx.save();
    if (layer?.isInterferenceOverlay && doc.interference?.enabled) {
      ctx.globalAlpha = layer.overlayOpacity ?? 0.85;
    }
    if (isPreview) {
      ctx.globalAlpha = 0.75;
    }

    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    ctx.lineWidth = isSelected ? baseWidth + 1.4 : baseWidth;
    applyDashPattern(ctx, style);

    if (ent.type === "line") {
      const s1 = worldToScreen(ent.p1, vp);
      const s2 = worldToScreen(ent.p2, vp);
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.stroke();
    } else if (ent.type === "gridAxis") {
      const s1 = worldToScreen(ent.p1, vp);
      const s2 = worldToScreen(ent.p2, vp);
      applyDashPattern(ctx, "center");
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.stroke();

      ctx.setLineDash([]);
      const angle = Math.atan2(s1.y - s2.y, s1.x - s2.x);
      const bx = s1.x + Math.cos(angle) * 16;
      const by = s1.y + Math.sin(angle) * 16;
      ctx.beginPath();
      ctx.arc(bx, by, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ent.label, bx, by);
    } else if (ent.type === "rect") {
      const s1 = worldToScreen({ x: ent.x, y: ent.y + ent.height }, vp);
      ctx.strokeRect(s1.x, s1.y, ent.width * vp.zoom, ent.height * vp.zoom);
    } else if (ent.type === "polyline") {
      if (ent.points.length >= 2) {
        ctx.beginPath();
        const first = worldToScreen(ent.points[0], vp);
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < ent.points.length; i++) {
          const sp = worldToScreen(ent.points[i], vp);
          ctx.lineTo(sp.x, sp.y);
        }
        if (ent.closed) ctx.closePath();
        ctx.stroke();
      }
    } else if (ent.type === "circle") {
      const sc = worldToScreen(ent.center, vp);
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, Math.max(1, ent.radius * vp.zoom), 0, Math.PI * 2);
      ctx.stroke();
    } else if (ent.type === "arc") {
      const sc = worldToScreen(ent.center, vp);
      ctx.beginPath();
      ctx.arc(
        sc.x,
        sc.y,
        Math.max(1, ent.radius * vp.zoom),
        -ent.endAngle,
        -ent.startAngle
      );
      ctx.stroke();
    } else if (ent.type === "polygon") {
      ctx.beginPath();
      for (let i = 0; i < ent.sides; i++) {
        const ang = (Math.PI * 2 * i) / ent.sides;
        const wp = {
          x: ent.center.x + Math.cos(ang) * ent.radius,
          y: ent.center.y + Math.sin(ang) * ent.radius,
        };
        const sp = worldToScreen(wp, vp);
        if (i === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      }
      ctx.closePath();
      ctx.stroke();
    } else if (ent.type === "hatch") {
      const topLeftScr = worldToScreen({ x: ent.x, y: ent.y + ent.height }, vp);
      const wPx = ent.width * vp.zoom;
      const hPx = ent.height * vp.zoom;
      ctx.strokeRect(topLeftScr.x, topLeftScr.y, wPx, hPx);

      ctx.save();
      ctx.beginPath();
      ctx.rect(topLeftScr.x, topLeftScr.y, wPx, hPx);
      ctx.clip();
      ctx.setLineDash([]);
      ctx.lineWidth = 0.9;
      const pitchPx = Math.max(6, (ent.pitch || 200) * vp.zoom);
      for (let offset = -hPx; offset < wPx + hPx; offset += pitchPx) {
        ctx.beginPath();
        ctx.moveTo(topLeftScr.x + offset, topLeftScr.y + hPx);
        ctx.lineTo(topLeftScr.x + offset + hPx, topLeftScr.y);
        ctx.stroke();
        if (ent.pattern === "cross") {
          ctx.beginPath();
          ctx.moveTo(topLeftScr.x + offset, topLeftScr.y);
          ctx.lineTo(topLeftScr.x + offset + hPx, topLeftScr.y + hPx);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else if (ent.type === "cloud") {
      const sTopLeft = worldToScreen({ x: ent.x, y: ent.y + ent.height }, vp);
      const w = ent.width * vp.zoom;
      const h = ent.height * vp.zoom;
      ctx.setLineDash([]);
      drawRevisionCloudRect(ctx, sTopLeft.x, sTopLeft.y, w, h);
      if (ent.note) {
        ctx.font = "bold 11px sans-serif";
        ctx.fillText(ent.note, sTopLeft.x + 6, sTopLeft.y - 6);
      }
    } else if (ent.type === "dimension") {
      ctx.setLineDash([]);
      drawDimensionEntity(ctx, ent, vp);
    } else if (ent.type === "leader") {
      ctx.setLineDash([]);
      const sTip = worldToScreen(ent.arrowTip, vp);
      const sElbow = worldToScreen(ent.elbow, vp);
      const sLand = worldToScreen(ent.landing, vp);
      ctx.beginPath();
      ctx.moveTo(sTip.x, sTip.y);
      ctx.lineTo(sElbow.x, sElbow.y);
      ctx.lineTo(sLand.x, sLand.y);
      ctx.stroke();

      const ang = Math.atan2(sElbow.y - sTip.y, sElbow.x - sTip.x);
      ctx.beginPath();
      ctx.moveTo(sTip.x, sTip.y);
      ctx.lineTo(
        sTip.x + Math.cos(ang + 0.35) * 10,
        sTip.y + Math.sin(ang + 0.35) * 10
      );
      ctx.lineTo(
        sTip.x + Math.cos(ang - 0.35) * 10,
        sTip.y + Math.sin(ang - 0.35) * 10
      );
      ctx.closePath();
      ctx.fill();

      ctx.font = "12px sans-serif";
      ctx.fillText(ent.text, Math.min(sElbow.x, sLand.x) + 4, sElbow.y - 5);
    } else if (ent.type === "text") {
      const sp = worldToScreen(ent.position, vp);
      const px = Math.max(10, Math.min(60, ent.fontSize * vp.zoom));
      ctx.save();
      ctx.translate(sp.x, sp.y);
      if (ent.rotation) {
        ctx.rotate((-ent.rotation * Math.PI) / 180);
      }
      ctx.font = `${px}px sans-serif`;
      ctx.fillText(ent.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  };

  for (const ent of doc.entities) {
    drawSingleEntity(ent, false);
  }
  if (opts.previewEntity) {
    drawSingleEntity(opts.previewEntity, true);
  }

  // If frame is hidden but QR embed is enabled with custom position, still render embedded QR
  if (!showFrame && opts.qrImageElement && doc.titleBlock?.qrEmbed?.enabled) {
    const f = getTitleFrameWorldRect(doc);
    drawEmbeddedQrOnCanvas(ctx, doc, vp, f, opts);
  }

  if (!opts.hideClashMarkers) {
    const clashes = detectLayerInterferences(doc);
    if (clashes.length > 0) {
      ctx.save();
      for (const pt of clashes) {
        const sp = worldToScreen(pt, vp);
        ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ef4444";
        ctx.font = "bold 10px sans-serif";
        ctx.fillText("干渉", sp.x + 19, sp.y + 3);
      }
      ctx.restore();
    }
  }

  if (opts.measurePoints && opts.measurePoints.length > 0) {
    ctx.save();
    ctx.strokeStyle = "#ec4899";
    ctx.fillStyle = "#ec4899";
    ctx.lineWidth = 2;
    const pA = worldToScreen(opts.measurePoints[0], vp);
    ctx.beginPath();
    ctx.arc(pA.x, pA.y, 5, 0, Math.PI * 2);
    ctx.fill();

    if (opts.measurePoints.length >= 2) {
      const pB = worldToScreen(opts.measurePoints[1], vp);
      ctx.beginPath();
      ctx.arc(pB.x, pB.y, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const dMm = dist2D(opts.measurePoints[0], opts.measurePoints[1]);
      const dx = Math.abs(opts.measurePoints[1].x - opts.measurePoints[0].x);
      const dy = Math.abs(opts.measurePoints[1].y - opts.measurePoints[0].y);
      const label = `${dMm.toFixed(1)} mm (ΔX:${dx.toFixed(0)} / ΔY:${dy.toFixed(0)})`;
      const mx = (pA.x + pB.x) / 2;
      const my = (pA.y + pB.y) / 2 - 10;

      ctx.font = "bold 12px sans-serif";
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.fillRect(mx - tw / 2 - 6, my - 13, tw + 12, 20);
      ctx.fillStyle = "#f9a8d4";
      ctx.textAlign = "center";
      ctx.fillText(label, mx, my + 1);
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawDimensionEntity(
  ctx: CanvasRenderingContext2D,
  ent: Extract<CadEntity, { type: "dimension" }>,
  vp: ViewportTransform
) {
  let d1: Point2D;
  let d2: Point2D;
  let distVal: number;

  if (ent.dimMode === "horizontal") {
    const yLine = ent.p1.y + ent.offset;
    d1 = { x: ent.p1.x, y: yLine };
    d2 = { x: ent.p2.x, y: yLine };
    distVal = Math.abs(ent.p2.x - ent.p1.x);
  } else if (ent.dimMode === "vertical") {
    const xLine = ent.p1.x + ent.offset;
    d1 = { x: xLine, y: ent.p1.y };
    d2 = { x: xLine, y: ent.p2.y };
    distVal = Math.abs(ent.p2.y - ent.p1.y);
  } else {
    const ang = Math.atan2(ent.p2.y - ent.p1.y, ent.p2.x - ent.p1.x);
    const nx = -Math.sin(ang) * ent.offset;
    const ny = Math.cos(ang) * ent.offset;
    d1 = { x: ent.p1.x + nx, y: ent.p1.y + ny };
    d2 = { x: ent.p2.x + nx, y: ent.p2.y + ny };
    distVal = dist2D(ent.p1, ent.p2);
  }

  const sP1 = worldToScreen(ent.p1, vp);
  const sP2 = worldToScreen(ent.p2, vp);
  const sD1 = worldToScreen(d1, vp);
  const sD2 = worldToScreen(d2, vp);

  ctx.save();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(sP1.x, sP1.y);
  ctx.lineTo(sD1.x, sD1.y);
  ctx.moveTo(sP2.x, sP2.y);
  ctx.lineTo(sD2.x, sD2.y);
  ctx.moveTo(sD1.x, sD1.y);
  ctx.lineTo(sD2.x, sD2.y);
  ctx.stroke();

  for (const pt of [sD1, sD2]) {
    ctx.beginPath();
    ctx.moveTo(pt.x - 4, pt.y + 4);
    ctx.lineTo(pt.x + 4, pt.y - 4);
    ctx.stroke();
  }

  const label = ent.overrideText || Math.round(distVal).toLocaleString();
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, (sD1.x + sD2.x) / 2, (sD1.y + sD2.y) / 2 - 5);
  ctx.restore();
}

function drawRevisionCloudRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const step = 16;
  const drawScallopEdge = (x1: number, y1: number, x2: number, y2: number) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const count = Math.max(2, Math.round(len / step));
    for (let i = 0; i < count; i++) {
      const t1 = i / count;
      const t2 = (i + 1) / count;
      const ax = x1 + (x2 - x1) * t1;
      const ay = y1 + (y2 - y1) * t1;
      const bx = x1 + (x2 - x1) * t2;
      const by = y1 + (y2 - y1) * t2;
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const nx = -(by - ay) * 0.45;
      const ny = (bx - ax) * 0.45;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(mx + nx, my + ny, bx, by);
      ctx.stroke();
    }
  };

  drawScallopEdge(x, y, x + w, y);
  drawScallopEdge(x + w, y, x + w, y + h);
  drawScallopEdge(x + w, y + h, x, y + h);
  drawScallopEdge(x, y + h, x, y);
}

function drawTitleBlockFrame(
  ctx: CanvasRenderingContext2D,
  doc: CadDocument,
  vp: ViewportTransform,
  opts: RenderOptions
) {
  const tb = doc.titleBlock;
  const spec = opts.overrideFrameSpec;
  const paperSize = spec?.paperSize || tb.paperSize || "A3";
  const orientation = spec?.orientation || tb.orientation || "landscape";
  const scaleLabel = spec?.scale || tb.scale || "1:50";

  const rect = spec?.worldBounds
    ? {
        ...spec.worldBounds,
        scaleDenom: Math.max(1, Number(scaleLabel.split(":")[1]) || 50),
      }
    : getTitleFrameWorldRect(doc, {
        paperSize,
        orientation,
        scale: scaleLabel,
      });

  const topLeft = worldToScreen(
    { x: rect.fx, y: rect.fy + rect.frameH },
    vp
  );
  const wPx = rect.frameW * vp.zoom;
  const hPx = rect.frameH * vp.zoom;

  // Inner margin border (10mm paper margin)
  const marginWorld = 10 * rect.scaleDenom;
  const innerTopLeft = worldToScreen(
    {
      x: rect.fx + marginWorld,
      y: rect.fy + rect.frameH - marginWorld,
    },
    vp
  );
  const innerW = Math.max(10, (rect.frameW - marginWorld * 2) * vp.zoom);
  const innerH = Math.max(10, (rect.frameH - marginWorld * 2) * vp.zoom);

  ctx.save();
  ctx.strokeStyle = opts.darkCanvas ? "#475569" : "#94a3b8";
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(topLeft.x, topLeft.y, wPx, hPx);

  ctx.setLineDash([]);
  ctx.strokeStyle = opts.darkCanvas ? "#94a3b8" : "#1e293b";
  ctx.fillStyle = opts.darkCanvas ? "#cbd5e1" : "#0f172a";
  ctx.lineWidth = 1.8;
  ctx.strokeRect(innerTopLeft.x, innerTopLeft.y, innerW, innerH);

  // Title Block Table at bottom-right of inner frame
  const boxW = Math.min(innerW * 0.46, 390);
  const boxH = Math.min(innerH * 0.28, 152);
  if (boxW > 95 && boxH > 48) {
    const bx = innerTopLeft.x + innerW - boxW;
    const by = innerTopLeft.y + innerH - boxH;
    ctx.fillStyle = opts.darkCanvas
      ? "rgba(15, 23, 42, 0.85)"
      : "rgba(255, 255, 255, 0.94)";
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.fillStyle = opts.darkCanvas ? "#e2e8f0" : "#0f172a";
    const textMaxWidth =
      opts.qrImageElement &&
      tb.qrEmbed?.enabled &&
      (tb.qrEmbed.placement || "titleBlock") === "titleBlock"
        ? Math.max(60, boxW - 102)
        : boxW - 14;

    ctx.font = "bold 11px sans-serif";
    ctx.fillText(
      tb.projectName || "（工事名称未設定）",
      bx + 8,
      by + 17,
      textMaxWidth
    );
    ctx.font = "bold 12px sans-serif";
    ctx.fillText(
      `[${tb.drawingNumber}] ${tb.drawingTitle} (${paperSize}${orientation === "portrait" ? "縦" : "横"} / ${scaleLabel})`,
      bx + 8,
      by + 35,
      textMaxWidth
    );
    ctx.font = "10px sans-serif";
    ctx.fillText(
      `${tb.companyName} | 担当: ${tb.authorName} | 検図: ${tb.checkedBy || "-"} | ${tb.issueDate}`,
      bx + 8,
      by + 51,
      textMaxWidth
    );
    ctx.fillText(
      `基準: ${tb.siteBenchmarkNote}`,
      bx + 8,
      by + 67,
      textMaxWidth
    );

    let py = by + 84;
    for (const row of tb.parameters.slice(0, 4)) {
      if (row.value && py < by + boxH - 5) {
        ctx.fillText(`■ ${row.label}: ${row.value}`, bx + 8, py, textMaxWidth);
        py += 15;
      }
    }
  }

  if (opts.qrImageElement && tb.qrEmbed?.enabled) {
    drawEmbeddedQrOnCanvas(ctx, doc, vp, rect, opts, {
      innerX: innerTopLeft.x,
      innerY: innerTopLeft.y,
      innerW,
      innerH,
      boxW,
      boxH,
    });
  }

  ctx.restore();
}

function drawEmbeddedQrOnCanvas(
  ctx: CanvasRenderingContext2D,
  doc: CadDocument,
  vp: ViewportTransform,
  frameRect: {
    fx: number;
    fy: number;
    frameW: number;
    frameH: number;
    scaleDenom: number;
  },
  opts: RenderOptions,
  framePixels?: {
    innerX: number;
    innerY: number;
    innerW: number;
    innerH: number;
    boxW: number;
    boxH: number;
  }
) {
  if (!opts.qrImageElement || !doc.titleBlock?.qrEmbed) return;
  const qrCfg = doc.titleBlock.qrEmbed;
  const paperMm = Math.max(14, Math.min(45, qrCfg.sizeMm || 22));
  const worldQrSize = paperMm * frameRect.scaleDenom;
  const qrPx = Math.max(44, Math.min(130, worldQrSize * vp.zoom));

  let drawX = 0;
  let drawY = 0;

  if (qrCfg.placement === "custom" && qrCfg.customPosMm) {
    const sp = worldToScreen(qrCfg.customPosMm, vp);
    drawX = sp.x;
    drawY = sp.y - qrPx;
  } else if (framePixels && qrCfg.placement === "topRight") {
    drawX = framePixels.innerX + framePixels.innerW - qrPx - 10;
    drawY = framePixels.innerY + 10;
  } else if (framePixels && qrCfg.placement === "bottomLeft") {
    drawX = framePixels.innerX + 10;
    drawY = framePixels.innerY + framePixels.innerH - qrPx - 20;
  } else if (framePixels) {
    // Default: inside Title Block right side
    drawX = framePixels.innerX + framePixels.innerW - qrPx - 8;
    drawY =
      framePixels.innerY +
      framePixels.innerH -
      Math.max(framePixels.boxH - 8, qrPx + 20);
  } else {
    const sp = worldToScreen({ x: 0, y: 0 }, vp);
    drawX = sp.x;
    drawY = sp.y;
  }

  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1;
  ctx.fillRect(drawX - 3, drawY - 3, qrPx + 6, qrPx + 18);
  ctx.strokeRect(drawX - 3, drawY - 3, qrPx + 6, qrPx + 18);
  ctx.drawImage(opts.qrImageElement, drawX, drawY, qrPx, qrPx);
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 9px sans-serif";
  ctx.textAlign = "center";
  const badge =
    opts.qrBadgeLabel ||
    (qrCfg.mode === "pinned" && qrCfg.pinnedRevisionNo
      ? `QR:Rev.${qrCfg.pinnedRevisionNo}固定`
      : "QR:最新版閲覧");
  ctx.fillText(badge, drawX + qrPx / 2, drawY + qrPx + 11, qrPx + 4);
  ctx.restore();
}
