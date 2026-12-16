-- CreateEnum
CREATE TYPE "TenantType" AS ENUM ('PERSONAL', 'CORPORATE');

-- CreateEnum
CREATE TYPE "PlanType" AS ENUM ('PERSONAL_FREE', 'PERSONAL_PAID', 'CORPORATE_FREE', 'CORPORATE_PAID');

-- CreateEnum
CREATE TYPE "TenantRole" AS ENUM ('ADMIN_AND_USER', 'CAD_USER', 'ADMIN_ONLY');

-- CreateEnum
CREATE TYPE "SystemRole" AS ENUM ('NONE', 'SYSADMIN');

-- CreateEnum
CREATE TYPE "BillingStatus" AS ENUM ('UNBILLED', 'PENDING', 'PAID', 'OVERDUE');

-- CreateTable
CREATE TABLE "SystemConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "appCode" TEXT NOT NULL DEFAULT '24',
    "personalFreeMaxDrawings" INTEGER NOT NULL DEFAULT 100,
    "personalFreeMaxDbBytes" BIGINT NOT NULL DEFAULT 104857600,
    "corporateFreeMaxDrawings" INTEGER NOT NULL DEFAULT 1000,
    "corporateFreeMaxDbBytes" BIGINT NOT NULL DEFAULT 1048576000,
    "personalPaidMaxDrawings" INTEGER NOT NULL DEFAULT 5000,
    "personalPaidMaxDbBytes" BIGINT NOT NULL DEFAULT 10737418240,
    "corporatePaidMaxDrawings" INTEGER NOT NULL DEFAULT 50000,
    "corporatePaidMaxDbBytes" BIGINT NOT NULL DEFAULT 107374182400,
    "defaultLanguage" TEXT NOT NULL DEFAULT 'ja',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminApprovedDevice" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "approvedBy" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminApprovedDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdCampaign" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sponsorName" TEXT NOT NULL,
    "bannerText" TEXT NOT NULL,
    "targetUrl" TEXT NOT NULL,
    "placement" TEXT NOT NULL DEFAULT 'DASHBOARD_TOP',
    "targetPlans" "PlanType"[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 10,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tenant" (
    "id" TEXT NOT NULL,
    "appCode" TEXT NOT NULL DEFAULT '24',
    "tenantNumber" TEXT NOT NULL,
    "tenantCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tenantType" "TenantType" NOT NULL DEFAULT 'PERSONAL',
    "planType" "PlanType" NOT NULL DEFAULT 'PERSONAL_FREE',
    "defaultLanguage" TEXT NOT NULL DEFAULT 'ja',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "maxBillableSeats" INTEGER NOT NULL DEFAULT 1,
    "billingStatus" "BillingStatus" NOT NULL DEFAULT 'UNBILLED',
    "lastPaymentConfirmedAt" TIMESTAMP(3),
    "billingNote" TEXT,
    "quotaMaxDrawings" INTEGER,
    "quotaMaxDbBytes" BIGINT,
    "usedDrawingCount" INTEGER NOT NULL DEFAULT 0,
    "usedDbBytes" BIGINT NOT NULL DEFAULT 0,
    "featureFlags" JSONB NOT NULL DEFAULT '{}',
    "brandSettings" JSONB NOT NULL DEFAULT '{}',
    "externalIntegration" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorporateBillingRecord" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "billingMonth" TEXT NOT NULL,
    "billableSeats" INTEGER NOT NULL,
    "amountYen" INTEGER NOT NULL,
    "status" "BillingStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "confirmedBy" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorporateBillingRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "firebaseUid" TEXT,
    "displayName" TEXT NOT NULL,
    "tenantRole" "TenantRole" NOT NULL DEFAULT 'ADMIN_AND_USER',
    "systemRole" "SystemRole" NOT NULL DEFAULT 'NONE',
    "preferredLanguage" TEXT NOT NULL DEFAULT 'ja',
    "preferredTheme" TEXT NOT NULL DEFAULT 'system',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "allocatedMaxDrawings" INTEGER,
    "allocatedMaxDbBytes" BIGINT,
    "usedDrawingCount" INTEGER NOT NULL DEFAULT 0,
    "usedDbBytes" BIGINT NOT NULL DEFAULT 0,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Folder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "parentId" TEXT,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "syncVersion" INTEGER NOT NULL DEFAULT 1,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Folder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Drawing" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "folderId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "drawingNumber" TEXT NOT NULL DEFAULT 'A-01',
    "scale" TEXT NOT NULL DEFAULT '1:50',
    "paperSize" TEXT NOT NULL DEFAULT 'A3',
    "unit" TEXT NOT NULL DEFAULT 'mm',
    "currentRevisionNo" INTEGER NOT NULL DEFAULT 1,
    "cadData" JSONB NOT NULL,
    "dataSizeBytes" INTEGER NOT NULL DEFAULT 0,
    "syncVersion" INTEGER NOT NULL DEFAULT 1,
    "contentHash" TEXT NOT NULL DEFAULT '',
    "clientUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Drawing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrawingRevision" (
    "id" TEXT NOT NULL,
    "drawingId" TEXT NOT NULL,
    "revisionNo" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "cadData" JSONB NOT NULL,
    "dataSizeBytes" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrawingRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShareLink" (
    "id" TEXT NOT NULL,
    "drawingId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "passcodeHash" TEXT,
    "expiresAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "accessCount" INTEGER NOT NULL DEFAULT 0,
    "lastAccessedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShareLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncChangeLog" (
    "id" BIGSERIAL NOT NULL,
    "tenantId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "syncVersion" INTEGER NOT NULL,
    "deviceId" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SyncChangeLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminApprovedDevice_deviceId_key" ON "AdminApprovedDevice"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_tenantCode_key" ON "Tenant"("tenantCode");

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_appCode_tenantNumber_key" ON "Tenant"("appCode", "tenantNumber");

-- CreateIndex
CREATE UNIQUE INDEX "CorporateBillingRecord_tenantId_billingMonth_key" ON "CorporateBillingRecord"("tenantId", "billingMonth");

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_tenantId_email_key" ON "User"("tenantId", "email");

-- CreateIndex
CREATE INDEX "Folder_tenantId_parentId_idx" ON "Folder"("tenantId", "parentId");

-- CreateIndex
CREATE INDEX "Drawing_tenantId_folderId_idx" ON "Drawing"("tenantId", "folderId");

-- CreateIndex
CREATE INDEX "Drawing_tenantId_syncVersion_idx" ON "Drawing"("tenantId", "syncVersion");

-- CreateIndex
CREATE UNIQUE INDEX "DrawingRevision_drawingId_revisionNo_key" ON "DrawingRevision"("drawingId", "revisionNo");

-- CreateIndex
CREATE UNIQUE INDEX "ShareLink_token_key" ON "ShareLink"("token");

-- CreateIndex
CREATE INDEX "SyncChangeLog_tenantId_id_idx" ON "SyncChangeLog"("tenantId", "id");

-- AddForeignKey
ALTER TABLE "CorporateBillingRecord" ADD CONSTRAINT "CorporateBillingRecord_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Folder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Drawing" ADD CONSTRAINT "Drawing_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Drawing" ADD CONSTRAINT "Drawing_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "Folder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Drawing" ADD CONSTRAINT "Drawing_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawingRevision" ADD CONSTRAINT "DrawingRevision_drawingId_fkey" FOREIGN KEY ("drawingId") REFERENCES "Drawing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawingRevision" ADD CONSTRAINT "DrawingRevision_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_drawingId_fkey" FOREIGN KEY ("drawingId") REFERENCES "Drawing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncChangeLog" ADD CONSTRAINT "SyncChangeLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
