import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import {
  getPaperSheetMm,
  type CadDocument,
  type PaperOrientation,
  type PaperSize,
  type PrintConfig,
} from "./types";
import {
  computeDrawingContentBounds,
  getTitleFrameWorldRect,
  renderCadScene,
  type ViewportTransform,
} from "./renderer";

export interface PdfExportOptions {
  doc: CadDocument;
  printConfig: PrintConfig;
  shareUrl?: string | null;
  qrBadgeLabel?: string;
  fileName: string;
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });
}

/**
 * 独立した出力設定（用紙サイズ A4〜A1 / 縦横向き / 実寸縮尺または用紙フィット）および
 * 図面枠埋め込みQRコードを合成した高解像度PDFまたはブラウザ印刷を実行する
 */
export async function renderPrintableSheetCanvas(options: {
  doc: CadDocument;
  printConfig: PrintConfig;
  shareUrl?: string | null;
  qrBadgeLabel?: string;
  dpi?: number;
}): Promise<{
  canvas: HTMLCanvasElement;
  sheetWidthMm: number;
  sheetHeightMm: number;
  effectiveScaleLabel: string;
}> {
  const { doc, printConfig } = options;
  const dpi = options.dpi || 220; // Crisp 220 DPI for A4/A3/A2/A1 engineering sheet output
  const sheet = getPaperSheetMm(printConfig.paperSize, printConfig.orientation);

  // Limit max pixel dimension to 4200px so A1 canvas stays fast and memory-safe in all browsers
  const pxPerMmRaw = dpi / 25.4;
  const maxPx = 4200;
  const clampRatio = Math.min(
    1,
    maxPx / Math.max(sheet.widthMm * pxPerMmRaw, sheet.heightMm * pxPerMmRaw)
  );
  const pxPerMm = pxPerMmRaw * clampRatio;

  const canvasW = Math.round(sheet.widthMm * pxPerMm);
  const canvasH = Math.round(sheet.heightMm * pxPerMm);

  const offscreen = document.createElement("canvas");
  offscreen.width = canvasW;
  offscreen.height = canvasH;

  let qrImg: HTMLImageElement | null = null;
  if (printConfig.includeQrCode && options.shareUrl) {
    const qrDataUrl = await QRCode.toDataURL(options.shareUrl, {
      margin: 1,
      width: 320,
      errorCorrectionLevel: "M",
    });
    qrImg = await loadImageElement(qrDataUrl);
  }

  let vp: ViewportTransform;
  let effectiveScaleLabel = printConfig.scale;
  let frameBounds: { fx: number; fy: number; frameW: number; frameH: number };

  if (printConfig.scaleMode === "fixed") {
    const scaleDenom = Math.max(
      1,
      Number(printConfig.scale.split(":")[1]) || 50
    );
    const zoom = pxPerMm / scaleDenom; // 1 world mm -> (1 / scaleDenom) paper mm -> pixels
    const frameW = sheet.widthMm * scaleDenom;
    const frameH = sheet.heightMm * scaleDenom;

    // Center content or align with robust frame bounds (handles JWW center-origin drawings)
    let fx: number;
    let fy: number;
    if (doc.titleBlock?.enabled) {
      const f = getTitleFrameWorldRect(doc, {
        paperSize: printConfig.paperSize,
        orientation: printConfig.orientation,
        scale: printConfig.scale,
      });
      fx = f.fx;
      fy = f.fy;
    } else {
      const contentBounds = computeDrawingContentBounds(doc);
      const cx = (contentBounds.minX + contentBounds.maxX) / 2;
      const cy = (contentBounds.minY + contentBounds.maxY) / 2;
      fx = cx - frameW / 2;
      fy = cy - frameH / 2;
    }

    frameBounds = { fx, fy, frameW, frameH };
    vp = {
      zoom,
      panX: -fx * zoom,
      panY: canvasH + fy * zoom,
    };
  } else {
    // Fit to Paper (自動拡大縮小): Fit all visible entities into inner printable area (with 14mm margin)
    const bounds = computeDrawingContentBounds(doc);
    const contentW = Math.max(500, bounds.maxX - bounds.minX);
    const contentH = Math.max(500, bounds.maxY - bounds.minY);
    const usablePaperW = Math.max(50, sheet.widthMm - 28);
    const usablePaperH = Math.max(50, sheet.heightMm - 28);

    const scaleDenomFit = Math.max(
      contentW / usablePaperW,
      contentH / usablePaperH
    );
    effectiveScaleLabel = `FIT (約1:${Math.round(scaleDenomFit)})`;
    const zoom = pxPerMm / scaleDenomFit;
    const frameW = sheet.widthMm * scaleDenomFit;
    const frameH = sheet.heightMm * scaleDenomFit;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const fx = cx - frameW / 2;
    const fy = cy - frameH / 2;

    frameBounds = { fx, fy, frameW, frameH };
    vp = {
      zoom,
      panX: -fx * zoom,
      panY: canvasH + fy * zoom,
    };
  }

  // Ensure QR config is active on clone if requested for PDF output
  const renderDoc: CadDocument = {
    ...doc,
    titleBlock: {
      ...doc.titleBlock,
      qrEmbed: {
        enabled: Boolean(printConfig.includeQrCode && qrImg),
        shareToken: doc.titleBlock?.qrEmbed?.shareToken || "",
        mode: doc.titleBlock?.qrEmbed?.mode || "latest",
        pinnedRevisionNo: doc.titleBlock?.qrEmbed?.pinnedRevisionNo ?? null,
        placement: doc.titleBlock?.qrEmbed?.placement || "titleBlock",
        customPosMm: doc.titleBlock?.qrEmbed?.customPosMm,
        sizeMm: doc.titleBlock?.qrEmbed?.sizeMm || 22,
      },
    },
  };

  const ctx = offscreen.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  renderCadScene(ctx, canvasW, canvasH, renderDoc, vp, {
    darkCanvas: false, // Print & PDF always use clean white engineering paper
    printColorMode: printConfig.colorMode || "color_adjusted",
    selectedIds: new Set(),
    qrImageElement: qrImg,
    qrBadgeLabel: options.qrBadgeLabel,
    hideBackgroundGrid: true,
    hideClashMarkers: true,
    overrideFrameSpec: {
      enabled: printConfig.includeTitleFrame,
      paperSize: printConfig.paperSize,
      orientation: printConfig.orientation,
      scale: effectiveScaleLabel,
      worldBounds: frameBounds,
    },
  });

  // Fallback check if titleFrame is off but QR is on
  void getTitleFrameWorldRect;

  return {
    canvas: offscreen,
    sheetWidthMm: sheet.widthMm,
    sheetHeightMm: sheet.heightMm,
    effectiveScaleLabel,
  };
}

export async function exportCadDocumentToPdf(
  options: PdfExportOptions
): Promise<void> {
  const { canvas, sheetWidthMm, sheetHeightMm } =
    await renderPrintableSheetCanvas({
      doc: options.doc,
      printConfig: options.printConfig,
      shareUrl: options.shareUrl,
      qrBadgeLabel: options.qrBadgeLabel,
    });

  const formatLower = options.printConfig.paperSize.toLowerCase() as
    | "a1"
    | "a2"
    | "a3"
    | "a4";
  const orientation: "landscape" | "portrait" =
    options.printConfig.orientation;

  const pdf = new jsPDF({
    orientation,
    unit: "mm",
    format: formatLower,
    compress: true,
  });

  const imgData = canvas.toDataURL("image/jpeg", 0.94);
  pdf.addImage(imgData, "JPEG", 0, 0, sheetWidthMm, sheetHeightMm);
  pdf.save(
    options.fileName.endsWith(".pdf")
      ? options.fileName
      : `${options.fileName}.pdf`
  );
}

export async function openBrowserPrintDialog(options: {
  doc: CadDocument;
  printConfig: PrintConfig;
  shareUrl?: string | null;
  qrBadgeLabel?: string;
  paperSize: PaperSize;
  orientation: PaperOrientation;
}): Promise<void> {
  const { canvas, sheetWidthMm, sheetHeightMm } =
    await renderPrintableSheetCanvas({
      doc: options.doc,
      printConfig: options.printConfig,
      shareUrl: options.shareUrl,
      qrBadgeLabel: options.qrBadgeLabel,
    });

  const dataUrl = canvas.toDataURL("image/png");
  const printWin = window.open("", "_blank", "width=1024,height=768");
  if (!printWin) return;

  printWin.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>FitCAD 印刷 (${options.paperSize} ${options.orientation === "landscape" ? "横" : "縦"})</title>
  <style>
    @page { size: ${options.paperSize} ${options.orientation}; margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; }
    img { width: ${sheetWidthMm}mm; height: ${sheetHeightMm}mm; display: block; object-fit: contain; }
  </style>
</head>
<body>
  <img src="${dataUrl}" onload="window.focus(); window.print();" />
</body>
</html>`);
  printWin.document.close();
}
