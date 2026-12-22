-- CreateEnum
CREATE TYPE "ProjectMemberRole" AS ENUM ('EDITOR', 'VIEWER_COMMENTER');

-- CreateEnum
CREATE TYPE "DrawingCommentStatus" AS ENUM ('OPEN', 'RESOLVED');

-- DropIndex
DROP INDEX "Drawing_tenantId_folderId_idx";

-- DropIndex
DROP INDEX "Folder_tenantId_parentId_idx";

-- AlterTable
ALTER TABLE "Drawing" ADD COLUMN     "projectId" TEXT,
ALTER COLUMN "drawingNumber" SET DEFAULT '-',
ALTER COLUMN "scale" SET DEFAULT '1:100';

-- AlterTable
ALTER TABLE "Folder" ADD COLUMN     "externalFolderId" TEXT,
ADD COLUMN     "externalSiteCode" TEXT,
ADD COLUMN     "projectId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "defaultOutputPaperSize" TEXT NOT NULL DEFAULT 'A3',
ADD COLUMN     "defaultOutputScale" TEXT NOT NULL DEFAULT '1:100',
ADD COLUMN     "externalMemberId" TEXT;

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isDefaultWork" BOOLEAN NOT NULL DEFAULT false,
    "externalProjectId" TEXT,
    "externalSiteCode" TEXT,
    "externalSyncedAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectMember" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "ProjectMemberRole" NOT NULL DEFAULT 'EDITOR',
    "externalMemberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrawingComment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "drawingId" TEXT NOT NULL,
    "pinNo" INTEGER NOT NULL,
    "worldX" DOUBLE PRECISION NOT NULL,
    "worldY" DOUBLE PRECISION NOT NULL,
    "body" TEXT NOT NULL,
    "status" "DrawingCommentStatus" NOT NULL DEFAULT 'OPEN',
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "resolvedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DrawingComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrawingCommentReply" (
    "id" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrawingCommentReply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Project_tenantId_isDefaultWork_idx" ON "Project"("tenantId", "isDefaultWork");

-- CreateIndex
CREATE INDEX "Project_tenantId_externalSiteCode_idx" ON "Project"("tenantId", "externalSiteCode");

-- CreateIndex
CREATE UNIQUE INDEX "Project_tenantId_externalProjectId_key" ON "Project"("tenantId", "externalProjectId");

-- CreateIndex
CREATE INDEX "ProjectMember_userId_idx" ON "ProjectMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectMember_projectId_userId_key" ON "ProjectMember"("projectId", "userId");

-- CreateIndex
CREATE INDEX "DrawingComment_drawingId_pinNo_idx" ON "DrawingComment"("drawingId", "pinNo");

-- CreateIndex
CREATE INDEX "DrawingComment_tenantId_drawingId_status_idx" ON "DrawingComment"("tenantId", "drawingId", "status");

-- CreateIndex
CREATE INDEX "DrawingCommentReply_commentId_createdAt_idx" ON "DrawingCommentReply"("commentId", "createdAt");

-- CreateIndex
CREATE INDEX "Drawing_tenantId_projectId_folderId_idx" ON "Drawing"("tenantId", "projectId", "folderId");

-- CreateIndex
CREATE INDEX "Folder_tenantId_projectId_parentId_idx" ON "Folder"("tenantId", "projectId", "parentId");

-- CreateIndex
CREATE INDEX "User_tenantId_externalMemberId_idx" ON "User"("tenantId", "externalMemberId");

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMember" ADD CONSTRAINT "ProjectMember_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMember" ADD CONSTRAINT "ProjectMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Drawing" ADD CONSTRAINT "Drawing_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawingComment" ADD CONSTRAINT "DrawingComment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawingComment" ADD CONSTRAINT "DrawingComment_drawingId_fkey" FOREIGN KEY ("drawingId") REFERENCES "Drawing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawingComment" ADD CONSTRAINT "DrawingComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawingCommentReply" ADD CONSTRAINT "DrawingCommentReply_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "DrawingComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawingCommentReply" ADD CONSTRAINT "DrawingCommentReply_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
