import { gunzipSync, gzipSync } from "node:zlib";
import type { CadDocument } from "@/lib/cad/types";

export type RevisionStorageBackend = "DB_GZIP" | "GCS_GZIP" | "LEGACY_JSON";

export interface RevisionSnapshotPayload {
  v: 1;
  cadData: CadDocument;
  drawingViewsJson: unknown;
}

export interface RevisionStoredBlob {
  storageBackend: RevisionStorageBackend;
  storageKey: string | null;
  compressedCadData: Buffer | null;
  compressedBytes: number;
}

export interface RevisionReadableRecord {
  storageBackend?: string | null;
  storageKey?: string | null;
  compressedCadData?: Uint8Array | Buffer | null;
  cadData?: unknown;
}

function getGcsBucketName(): string | null {
  const raw = (process.env.FITCAD_REVISION_GCS_BUCKET || "").trim();
  return raw ? raw : null;
}

async function resolveGcsAccessToken(): Promise<string> {
  const envToken = (process.env.GOOGLE_ACCESS_TOKEN || "").trim();
  if (envToken) return envToken;
  // Cloud Run / GCE metadata server
  const res = await fetch(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    {
      headers: { "Metadata-Flavor": "Google" },
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch GCS metadata token: ${res.status}`);
  }
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) {
    throw new Error("Empty GCS metadata access token");
  }
  return json.access_token;
}

export function compressRevisionPayload(
  cadData: CadDocument,
  drawingViewsJson: unknown
): Buffer {
  const payload: RevisionSnapshotPayload = {
    v: 1,
    cadData,
    drawingViewsJson: Array.isArray(drawingViewsJson) ? drawingViewsJson : [],
  };
  return gzipSync(Buffer.from(JSON.stringify(payload), "utf8"), { level: 6 });
}

export function decompressRevisionPayload(
  gzipBuffer: Uint8Array | Buffer
): RevisionSnapshotPayload {
  const raw = gunzipSync(Buffer.from(gzipBuffer)).toString("utf8");
  const parsed = JSON.parse(raw) as unknown;
  if (
    parsed &&
    typeof parsed === "object" &&
    "v" in parsed &&
    (parsed as { v?: unknown }).v === 1 &&
    "cadData" in parsed
  ) {
    const typed = parsed as Partial<RevisionSnapshotPayload>;
    return {
      v: 1,
      cadData: typed.cadData as CadDocument,
      drawingViewsJson: Array.isArray(typed.drawingViewsJson)
        ? typed.drawingViewsJson
        : [],
    };
  }
  return {
    v: 1,
    cadData: parsed as CadDocument,
    drawingViewsJson: [],
  };
}

/**
 * 過去版 gzip データをオブジェクトストレージ（FITCAD_REVISION_GCS_BUCKET 設定時）
 * または PostgreSQL compressedCadData（既定 DB_GZIP）へ保存するプラガブルアダプタ。
 */
export async function storeRevisionBlob(params: {
  tenantId: string;
  drawingId: string;
  revisionKey: string;
  cadData: CadDocument;
  drawingViewsJson: unknown;
}): Promise<RevisionStoredBlob> {
  const gz = compressRevisionPayload(params.cadData, params.drawingViewsJson);
  const bucket = getGcsBucketName();
  if (bucket) {
    const objectKey = `revisions/${params.tenantId}/${params.drawingId}/${params.revisionKey}.json.gz`;
    try {
      const token = await resolveGcsAccessToken();
      const uploadUrl = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?uploadType=media&name=${encodeURIComponent(objectKey)}`;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/gzip",
        },
        body: new Uint8Array(gz),
      });
      if (!res.ok) {
        throw new Error(`GCS upload failed (${res.status})`);
      }
      return {
        storageBackend: "GCS_GZIP",
        storageKey: objectKey,
        compressedCadData: null,
        compressedBytes: gz.byteLength,
      };
    } catch (err) {
      // 一時障害時はデータロストを防ぐため DB_GZIP へフォールバック
      console.warn("[revision-storage] GCS upload fallback to DB_GZIP:", err);
    }
  }

  return {
    storageBackend: "DB_GZIP",
    storageKey: null,
    compressedCadData: gz,
    compressedBytes: gz.byteLength,
  };
}

export async function readRevisionPayload(
  rev: RevisionReadableRecord
): Promise<RevisionSnapshotPayload | null> {
  if (rev.storageBackend === "GCS_GZIP" && rev.storageKey) {
    const bucket = getGcsBucketName();
    if (!bucket) return null;
    try {
      const token = await resolveGcsAccessToken();
      const dlUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(rev.storageKey)}?alt=media`;
      const res = await fetch(dlUrl, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return decompressRevisionPayload(new Uint8Array(arr));
    } catch (err) {
      console.warn("[revision-storage] GCS read failed:", err);
      return null;
    }
  }

  if (rev.compressedCadData && rev.compressedCadData.byteLength > 0) {
    return decompressRevisionPayload(rev.compressedCadData);
  }

  if (rev.cadData) {
    return {
      v: 1,
      cadData: rev.cadData as CadDocument,
      drawingViewsJson: [],
    };
  }

  return null;
}

export async function deleteRevisionBlob(rev: {
  storageBackend?: string | null;
  storageKey?: string | null;
}): Promise<void> {
  if (rev.storageBackend !== "GCS_GZIP" || !rev.storageKey) return;
  const bucket = getGcsBucketName();
  if (!bucket) return;
  try {
    const token = await resolveGcsAccessToken();
    const delUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(rev.storageKey)}`;
    await fetch(delUrl, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (err) {
    console.warn("[revision-storage] GCS delete failed:", err);
  }
}
