/**
 * 将来の現場写真・画像アップロード機能向け クライアントサイド画像リサイズ・圧縮ヘルパー
 * アップロード前にブラウザ上で長辺1600px以下・WebP/JPEGへ軽量化し、サーバー負荷ゼロでR2等の外部オブジェクトストレージへ直送可能にする。
 */
export interface CompressedImageResult {
  blob: Blob;
  width: number;
  height: number;
  mimeType: "image/webp" | "image/jpeg";
  sizeBytes: number;
}

export async function compressImageInBrowser(
  file: File | Blob,
  opts?: { maxLongEdgePx?: number; quality?: number }
): Promise<CompressedImageResult> {
  const maxLongEdge = opts?.maxLongEdgePx ?? 1600;
  const quality = opts?.quality ?? 0.82;

  const bitmap = await createImageBitmap(file);
  const srcW = bitmap.width;
  const srcH = bitmap.height;
  const scale =
    Math.max(srcW, srcH) > maxLongEdge
      ? maxLongEdge / Math.max(srcW, srcH)
      : 1;
  const dstW = Math.max(1, Math.round(srcW * scale));
  const dstH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Canvas 2D context unavailable");
  }
  ctx.drawImage(bitmap, 0, 0, dstW, dstH);
  bitmap.close();

  const tryEncode = (mime: "image/webp" | "image/jpeg") =>
    new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), mime, quality)
    );

  let mimeType: "image/webp" | "image/jpeg" = "image/webp";
  let blob = await tryEncode("image/webp");
  if (!blob || blob.type !== "image/webp") {
    mimeType = "image/jpeg";
    blob = await tryEncode("image/jpeg");
  }
  if (!blob) {
    throw new Error("Image compression failed");
  }

  return {
    blob,
    width: dstW,
    height: dstH,
    mimeType,
    sizeBytes: blob.size,
  };
}
