-- AlterTable: ShareLink.allowComments
ALTER TABLE "ShareLink"
  ADD COLUMN IF NOT EXISTS "allowComments" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: DrawingCollaborator sync snapshot fields
ALTER TABLE "DrawingCollaborator"
  ADD COLUMN IF NOT EXISTS "isSynced" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "syncedTitle" TEXT,
  ADD COLUMN IF NOT EXISTS "syncedDrawingTitle" TEXT,
  ADD COLUMN IF NOT EXISTS "syncedDrawingNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "syncedScale" TEXT,
  ADD COLUMN IF NOT EXISTS "syncedPaperSize" TEXT,
  ADD COLUMN IF NOT EXISTS "syncedRevisionNo" INTEGER,
  ADD COLUMN IF NOT EXISTS "syncedCadData" JSONB,
  ADD COLUMN IF NOT EXISTS "syncedDataSizeBytes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "syncedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "sourceDeleted" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DrawingCollaborator_drawingId_isSynced_idx"
  ON "DrawingCollaborator"("drawingId", "isSynced");
