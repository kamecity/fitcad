import type { CadDocument, CadEntity, LineStyle, Point2D } from "./types";
import {
  detectLayerInterferences,
  dist2D,
  resolveEntityDisplayColor,
} from "./geometry";

export interface ViewportTransform {
  panX: number; // screen pixels
  panY: number; // screen pixels
  zoom: number; // pixels per mm
}

export function worldToScreen(
  pt: Point2D,
  vp: ViewportTransform
): Point2D {
  return {
    x: vp.panX + pt.x * vp.zoom,
    y: vp.panY - pt.y * vp.zoom, // CAD Y-axis points UP, screen Y points DOWN
  };
}

export function screenToWorld(
  pt: Point2D,
  vp: ViewportTransform
): Point2D {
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
  // Background
  ctx.fillStyle = opts.darkCanvas ? "#090e1a" : "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // Subtle background coordinate grid
  const rawStep = doc.gridStepMm || 100;
  let stepMm = rawStep;
  while (stepMm * vp.zoom < 18) stepMm *= 5;
  while (stepMm * vp.zoom > 140) stepMm /= 2;

  const topLeft = screenToWorld({ x: 0, y: 0 }, vp);
  const bottomRight = screenToWorld({ x: width, y: height }, vp);
  const minX = Math.floor(Math.min(topLeft.x, bottomRight.x) / stepMm) * stepMm;
  const maxX = Math.ceil(Math.max(topLeft.x, bottomRight.x) / stepMm) * stepMm;
  const minY = Math.floor(Math.min(topLeft.y, bottomRight.y) / stepMm) * stepMm;
  const maxY = Math.ceil(Math.max(topLeft.y, bottomRight.y) / stepMm) * stepMm;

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

  // Origin axes (0,0)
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

  // Title Block Frame & Parameter Table
  if (doc.titleBlock?.enabled) {
    drawTitleBlockFrame(ctx, doc, vp, opts.darkCanvas);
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

      // Axis bubble symbol at p1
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
      ctx.strokeRect(
        s1.x,
        s1.y,
        ent.width * vp.zoom,
        ent.height * vp.zoom
      );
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
      // Convert world CCW angles to screen CW angles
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

      // Arrowhead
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
      const px = Math.max(10, Math.min(48, ent.fontSize * vp.zoom));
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

  // Interference Collision Highlight Markers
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

  // Two-point Measurement Overlay (Editor & QR Viewer)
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

  // Extension lines
  ctx.save();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(sP1.x, sP1.y);
  ctx.lineTo(sD1.x, sD1.y);
  ctx.moveTo(sP2.x, sP2.y);
  ctx.lineTo(sD2.x, sD2.y);
  // Dimension line
  ctx.moveTo(sD1.x, sD1.y);
  ctx.lineTo(sD2.x, sD2.y);
  ctx.stroke();

  // Architectural tick marks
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
  darkCanvas: boolean
) {
  const tb = doc.titleBlock;
  const scaleDenom = Number(tb.scale.split(":")[1]) || 50;
  const paperMm: Record<string, { w: number; h: number }> = {
    A1: { w: 841, h: 594 },
    A2: { w: 594, h: 420 },
    A3: { w: 420, h: 297 },
    A4: { w: 297, h: 210 },
  };
  const paper = paperMm[tb.paperSize] || paperMm.A3;
  const frameW = paper.w * scaleDenom;
  const frameH = paper.h * scaleDenom;
  const fx = -2200;
  const fy = -1800;

  const topLeft = worldToScreen({ x: fx, y: fy + frameH }, vp);
  const wPx = frameW * vp.zoom;
  const hPx = frameH * vp.zoom;

  ctx.save();
  ctx.strokeStyle = darkCanvas ? "#64748b" : "#334155";
  ctx.fillStyle = darkCanvas ? "#cbd5e1" : "#1e293b";
  ctx.lineWidth = 1.6;
  ctx.strokeRect(topLeft.x, topLeft.y, wPx, hPx);

  // Inner Title Block Box (bottom-right)
  const boxW = Math.min(wPx * 0.42, 340);
  const boxH = Math.min(hPx * 0.28, 150);
  if (boxW > 90 && boxH > 45) {
    const bx = topLeft.x + wPx - boxW;
    const by = topLeft.y + hPx - boxH;
    ctx.strokeRect(bx, by, boxW, boxH);
    ctx.font = "bold 11px sans-serif";
    ctx.fillText(`${tb.projectName}`, bx + 8, by + 16);
    ctx.font = "bold 12px sans-serif";
    ctx.fillText(
      `[${tb.drawingNumber}] ${tb.drawingTitle} (${tb.paperSize} / ${tb.scale})`,
      bx + 8,
      by + 34
    );
    ctx.font = "10px sans-serif";
    ctx.fillText(
      `${tb.companyName} | 担当: ${tb.authorName} | 検図: ${tb.checkedBy} | ${tb.issueDate}`,
      bx + 8,
      by + 50
    );
    ctx.fillText(`基準: ${tb.siteBenchmarkNote}`, bx + 8, by + 66);

    // Linked Parameter Specification Table
    let py = by + 84;
    for (const row of tb.parameters.slice(0, 4)) {
      if (py < by + boxH - 4) {
        ctx.fillText(`■ ${row.label}: ${row.value}`, bx + 8, py);
        py += 15;
      }
    }
  }
  ctx.restore();
}
