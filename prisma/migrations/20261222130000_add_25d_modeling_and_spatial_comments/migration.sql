-- AlterTable: Add optional 2.5D modeling metadata columns on Drawing (non-destructive with defaults)
ALTER TABLE "Drawing"
  ADD COLUMN IF NOT EXISTS "drawingKind" TEXT NOT NULL DEFAULT 'PLAN',
  ADD COLUMN IF NOT EXISTS "discipline" TEXT NOT NULL DEFAULT 'ARCHITECTURAL',
  ADD COLUMN IF NOT EXISTS "floorLabel" TEXT NOT NULL DEFAULT '1F',
  ADD COLUMN IF NOT EXISTS "baseElevationMm" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "extrusionHeightMm" DOUBLE PRECISION NOT NULL DEFAULT 2800,
  ADD COLUMN IF NOT EXISTS "originX" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "originY" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- CreateTable: ModelSet
CREATE TABLE IF NOT EXISTS "ModelSet" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "projectId" TEXT,
  "folderId" TEXT,
  "name" TEXT NOT NULL,
  "drawingIdsJson" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "excludedDrawingIdsJson" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "isProtected" BOOLEAN NOT NULL DEFAULT false,
  "shareToken" TEXT,
  "shareActive" BOOLEAN NOT NULL DEFAULT false,
  "allowComments" BOOLEAN NOT NULL DEFAULT true,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "ModelSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ModelComment
CREATE TABLE IF NOT EXISTS "ModelComment" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "modelSetId" TEXT NOT NULL,
  "pinNo" INTEGER NOT NULL,
  "worldX" DOUBLE PRECISION NOT NULL,
  "worldY" DOUBLE PRECISION NOT NULL,
  "worldZ" DOUBLE PRECISION NOT NULL,
  "cameraYaw" DOUBLE PRECISION NOT NULL DEFAULT 0.68,
  "cameraPitch" DOUBLE PRECISION NOT NULL DEFAULT 0.52,
  "cameraDist" DOUBLE PRECISION NOT NULL DEFAULT 14000,
  "cameraTargetX" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "cameraTargetY" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "cameraTargetZ" DOUBLE PRECISION NOT NULL DEFAULT 1000,
  "body" TEXT NOT NULL,
  "status" "DrawingCommentStatus" NOT NULL DEFAULT 'OPEN',
  "authorId" TEXT,
  "guestDeviceId" TEXT,
  "authorName" TEXT NOT NULL,
  "resolvedAt" TIMESTAMP(3),
  "resolvedByName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ModelComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ModelCommentReply
CREATE TABLE IF NOT EXISTS "ModelCommentReply" (
  "id" TEXT NOT NULL,
  "commentId" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "authorId" TEXT,
  "guestDeviceId" TEXT,
  "authorName" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ModelCommentReply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ModelSet_shareToken_key" ON "ModelSet"("shareToken");
CREATE INDEX IF NOT EXISTS "ModelSet_tenantId_deletedAt_idx" ON "ModelSet"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "ModelSet_projectId_folderId_idx" ON "ModelSet"("projectId", "folderId");
CREATE INDEX IF NOT EXISTS "ModelComment_modelSetId_createdAt_idx" ON "ModelComment"("modelSetId", "createdAt");
CREATE INDEX IF NOT EXISTS "ModelComment_tenantId_modelSetId_status_idx" ON "ModelComment"("tenantId", "modelSetId", "status");
CREATE INDEX IF NOT EXISTS "ModelComment_guestDeviceId_idx" ON "ModelComment"("guestDeviceId");
CREATE INDEX IF NOT EXISTS "ModelCommentReply_commentId_createdAt_idx" ON "ModelCommentReply"("commentId", "createdAt");
CREATE INDEX IF NOT EXISTS "ModelCommentReply_guestDeviceId_idx" ON "ModelCommentReply"("guestDeviceId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ModelSet" ADD CONSTRAINT "ModelSet_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ModelSet" ADD CONSTRAINT "ModelSet_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ModelSet" ADD CONSTRAINT "ModelSet_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "Folder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ModelSet" ADD CONSTRAINT "ModelSet_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ModelComment" ADD CONSTRAINT "ModelComment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ModelComment" ADD CONSTRAINT "ModelComment_modelSetId_fkey" FOREIGN KEY ("modelSetId") REFERENCES "ModelSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ModelComment" ADD CONSTRAINT "ModelComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ModelComment" ADD CONSTRAINT "ModelComment_guestDeviceId_fkey" FOREIGN KEY ("guestDeviceId") REFERENCES "GuestDevice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ModelCommentReply" ADD CONSTRAINT "ModelCommentReply_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "ModelComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ModelCommentReply" ADD CONSTRAINT "ModelCommentReply_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ModelCommentReply" ADD CONSTRAINT "ModelCommentReply_guestDeviceId_fkey" FOREIGN KEY ("guestDeviceId") REFERENCES "GuestDevice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
