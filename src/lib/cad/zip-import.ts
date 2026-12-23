import JSZip from "jszip";
import iconv from "iconv-lite";

export const MAX_ZIP_CAD_FILES = 50;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 100 * 1024 * 1024; // 100MB

export interface ExtractedCadFile {
  fileName: string;
  originalPath: string;
  buffer: Buffer;
}

export type ExtractCadFromZipResult =
  | {
      ok: true;
      files: ExtractedCadFile[];
      skippedCount: number;
      limitReached: boolean;
      totalUncompressedBytes: number;
    }
  | {
      ok: false;
      error: string;
    };

const utf8FatalDecoder = new TextDecoder("utf-8", { fatal: true });

export function decodeZipFileNameBytes(
  bytes: Uint8Array | string[] | Buffer
): string {
  if (typeof bytes === "string") return bytes;
  if (Array.isArray(bytes)) return bytes.join("");
  try {
    return utf8FatalDecoder.decode(bytes);
  } catch {
    return iconv.decode(Buffer.from(bytes), "cp932");
  }
}

export function deriveZipFolderName(zipFileName: string): string {
  const base = zipFileName.replace(/\\/g, "/").split("/").pop() || zipFileName;
  const withoutExt = base.replace(/\.zip$/i, "").trim();
  const sanitized = withoutExt.slice(0, 80).trim();
  return sanitized || "ZIP取込";
}

function isSupportedCadExt(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith(".dxf") || lower.endsWith(".jww");
}

function isMacOsNoisePath(normalizedPath: string, baseName: string): boolean {
  const segments = normalizedPath.split("/").filter(Boolean);
  if (segments.some((s) => s === "__MACOSX")) return true;
  if (baseName.startsWith("._")) return true;
  if (baseName.toLowerCase() === ".ds_store") return true;
  return false;
}

/**
 * ZIP バッファを安全に展開し、.dxf / .jww のみをフラット化して抽出する。
 * - ファイル名は UTF-8 / Shift_JIS (CP932) を自動判別
 * - __MACOSX および対象外拡張子をスキップ
 * - ZIPボム対策として合計展開サイズ 100MB、最大ファイル数 50件でガード
 */
export async function extractCadFilesFromZip(
  zipBuffer: Buffer,
  options?: { maxFiles?: number; maxTotalBytes?: number }
): Promise<ExtractCadFromZipResult> {
  const maxFiles = options?.maxFiles ?? MAX_ZIP_CAD_FILES;
  const maxTotalBytes = options?.maxTotalBytes ?? MAX_ZIP_UNCOMPRESSED_BYTES;

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBuffer, {
      decodeFileName: decodeZipFileNameBytes,
    });
  } catch {
    return {
      ok: false,
      error: "ZIPファイルの読み込みに失敗しました。破損しているか非対応の形式です。",
    };
  }

  const files: ExtractedCadFile[] = [];
  let skippedCount = 0;
  let limitReached = false;
  let totalUncompressedBytes = 0;

  const entries = Object.values(zip.files);
  for (const entry of entries) {
    if (entry.dir) continue;

    const normalizedPath = entry.name.replace(/\\/g, "/");
    const baseName = normalizedPath.split("/").pop()?.trim() || "";
    if (!baseName) continue;

    if (isMacOsNoisePath(normalizedPath, baseName)) {
      continue;
    }

    if (!isSupportedCadExt(baseName)) {
      skippedCount += 1;
      continue;
    }

    if (files.length >= maxFiles) {
      limitReached = true;
      skippedCount += 1;
      continue;
    }

    // Check internal declared size first if present to avoid needless decompression
    const internalData = (
      entry as unknown as {
        _data?: { uncompressedSize?: number };
      }
    )._data;
    if (
      typeof internalData?.uncompressedSize === "number" &&
      internalData.uncompressedSize > 0 &&
      totalUncompressedBytes + internalData.uncompressedSize > maxTotalBytes
    ) {
      return {
        ok: false,
        error: `ZIP展開後の合計サイズが上限（${Math.round(maxTotalBytes / (1024 * 1024))}MB）を超えています。`,
      };
    }

    const buf = await entry.async("nodebuffer");
    totalUncompressedBytes += buf.byteLength;
    if (totalUncompressedBytes > maxTotalBytes) {
      return {
        ok: false,
        error: `ZIP展開後の合計サイズが上限（${Math.round(maxTotalBytes / (1024 * 1024))}MB）を超えています。`,
      };
    }

    files.push({
      fileName: baseName,
      originalPath: normalizedPath,
      buffer: buf,
    });
  }

  return {
    ok: true,
    files,
    skippedCount,
    limitReached,
    totalUncompressedBytes,
  };
}
