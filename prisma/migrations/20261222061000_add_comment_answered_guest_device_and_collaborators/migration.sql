-- Add ANSWERED status to DrawingCommentStatus enum
ALTER TYPE "DrawingCommentStatus" ADD VALUE IF NOT EXISTS 'ANSWERED';

-- Track copied source drawing ID for ownership badge ("同期共有")
ALTER TABLE "Drawing" ADD COLUMN IF NOT EXISTS "sourceDrawingId" TEXT;
CREATE INDEX IF NOT EXISTS "Drawing_sourceDrawingId_idx" ON "Drawing"("sourceDrawingId");

-- Allow guest-authored comments and replies
ALTER TABLE "DrawingComment" ALTER COLUMN "authorId" DROP NOT NULL;
ALTER TABLE "DrawingComment" ADD COLUMN IF NOT EXISTS "guestDeviceId" TEXT;

ALTER TABLE "DrawingCommentReply" ALTER COLUMN "authorId" DROP NOT NULL;
ALTER TABLE "DrawingCommentReply" ADD COLUMN IF NOT EXISTS "guestDeviceId" TEXT;

-- Guest device tracking for anonymous QR viewers
CREATE TABLE IF NOT EXISTS "GuestDevice" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "displayName" TEXT NOT NULL DEFAULT '',
    "mergedUserId" TEXT,
    "mergedAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GuestDevice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "GuestDevice_token_key" ON "GuestDevice"("token");
CREATE INDEX IF NOT EXISTS "GuestDevice_mergedUserId_idx" ON "GuestDevice"("mergedUserId");

-- Shared drawings remembered per guest device
CREATE TABLE IF NOT EXISTS "GuestSharedDrawing" (
    "id" TEXT NOT NULL,
    "guestDeviceId" TEXT NOT NULL,
    "drawingId" TEXT NOT NULL,
    "shareLinkId" TEXT,
    "shareToken" TEXT NOT NULL,
    "lastViewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GuestSharedDrawing_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "GuestSharedDrawing_guestDeviceId_drawingId_key" ON "GuestSharedDrawing"("guestDeviceId", "drawingId");
CREATE INDEX IF NOT EXISTS "GuestSharedDrawing_drawingId_idx" ON "GuestSharedDrawing"("drawingId");

-- Cross-tenant / external account per-drawing collaborators
CREATE TABLE IF NOT EXISTS "DrawingCollaborator" (
    "id" TEXT NOT NULL,
    "drawingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "ProjectMemberRole" NOT NULL DEFAULT 'VIEWER_COMMENTER',
    "invitedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DrawingCollaborator_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "DrawingCollaborator_drawingId_userId_key" ON "DrawingCollaborator"("drawingId", "userId");
CREATE INDEX IF NOT EXISTS "DrawingCollaborator_userId_idx" ON "DrawingCollaborator"("userId");

-- Indexes for comments & replies
CREATE INDEX IF NOT EXISTS "DrawingComment_guestDeviceId_idx" ON "DrawingComment"("guestDeviceId");
CREATE INDEX IF NOT EXISTS "DrawingComment_status_updatedAt_idx" ON "DrawingComment"("status", "updatedAt");
CREATE INDEX IF NOT EXISTS "DrawingCommentReply_guestDeviceId_idx" ON "DrawingCommentReply"("guestDeviceId");

-- Foreign keys (safe guarded DO blocks)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DrawingComment_guestDeviceId_fkey') THEN
    ALTER TABLE "DrawingComment" ADD CONSTRAINT "DrawingComment_guestDeviceId_fkey" FOREIGN KEY ("guestDeviceId") REFERENCES "GuestDevice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DrawingCommentReply_guestDeviceId_fkey') THEN
    ALTER TABLE "DrawingCommentReply" ADD CONSTRAINT "DrawingCommentReply_guestDeviceId_fkey" FOREIGN KEY ("guestDeviceId") REFERENCES "GuestDevice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GuestSharedDrawing_guestDeviceId_fkey') THEN
    ALTER TABLE "GuestSharedDrawing" ADD CONSTRAINT "GuestSharedDrawing_guestDeviceId_fkey" FOREIGN KEY ("guestDeviceId") REFERENCES "GuestDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GuestSharedDrawing_drawingId_fkey') THEN
    ALTER TABLE "GuestSharedDrawing" ADD CONSTRAINT "GuestSharedDrawing_drawingId_fkey" FOREIGN KEY ("drawingId") REFERENCES "Drawing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DrawingCollaborator_drawingId_fkey') THEN
    ALTER TABLE "DrawingCollaborator" ADD CONSTRAINT "DrawingCollaborator_drawingId_fkey" FOREIGN KEY ("drawingId") REFERENCES "Drawing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DrawingCollaborator_userId_fkey') THEN
    ALTER TABLE "DrawingCollaborator" ADD CONSTRAINT "DrawingCollaborator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
