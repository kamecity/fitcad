-- Non-destructive migration: revision classes/gzip storage, timed share controls, and guest shared schedules

-- 1. DrawingRevision extensions
ALTER TABLE "DrawingRevision"
  ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'MANUAL_SNAPSHOT',
  ADD COLUMN IF NOT EXISTS "triggerType" TEXT NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN IF NOT EXISTS "label" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "isProtected" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "contentHash" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "compressedCadData" BYTEA,
  ADD COLUMN IF NOT EXISTS "storageBackend" TEXT NOT NULL DEFAULT 'DB_GZIP',
  ADD COLUMN IF NOT EXISTS "storageKey" TEXT,
  ADD COLUMN IF NOT EXISTS "compressedBytes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);

-- Allow null cadData for new gzip-compressed revisions
ALTER TABLE "DrawingRevision"
  ALTER COLUMN "cadData" DROP NOT NULL;

-- Mark pre-existing uncompressed JSON revisions explicitly
UPDATE "DrawingRevision"
SET "storageBackend" = 'LEGACY_JSON'
WHERE "cadData" IS NOT NULL AND "compressedCadData" IS NULL AND "storageBackend" = 'DB_GZIP';

CREATE INDEX IF NOT EXISTS "DrawingRevision_drawingId_kind_createdAt_idx"
  ON "DrawingRevision"("drawingId", "kind", "createdAt");

CREATE INDEX IF NOT EXISTS "DrawingRevision_drawingId_isProtected_idx"
  ON "DrawingRevision"("drawingId", "isProtected");

-- 2. ShareLink extensions
ALTER TABLE "ShareLink"
  ADD COLUMN IF NOT EXISTS "guestExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "disableDownload" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "disableCopy" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "disableReshare" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "createdByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "reissueRequestedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "reissueRequestCount" INTEGER NOT NULL DEFAULT 0;

-- 3. ModelSet extensions
ALTER TABLE "ModelSet"
  ADD COLUMN IF NOT EXISTS "shareGuestExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "shareDisableDownload" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "shareDisableCopy" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "shareDisableReshare" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "shareReissueRequestedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "shareReissueRequestCount" INTEGER NOT NULL DEFAULT 0;

-- 4. GuestSharedSchedule table
CREATE TABLE IF NOT EXISTS "GuestSharedSchedule" (
  "id" TEXT NOT NULL,
  "guestDeviceId" TEXT NOT NULL,
  "scheduleId" TEXT NOT NULL,
  "shareToken" TEXT NOT NULL,
  "lastViewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GuestSharedSchedule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GuestSharedSchedule_guestDeviceId_fkey"
    FOREIGN KEY ("guestDeviceId") REFERENCES "GuestDevice"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "GuestSharedSchedule_guestDeviceId_scheduleId_key"
  ON "GuestSharedSchedule"("guestDeviceId", "scheduleId");

CREATE INDEX IF NOT EXISTS "GuestSharedSchedule_scheduleId_idx"
  ON "GuestSharedSchedule"("scheduleId");
