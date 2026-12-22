-- Migration 13: SaaS Multi-Tenant Membership, Invitations, 6-Tier PlanCode, Stripe Billing, Monthly Clash Limit & External API Control

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE "PlanCode" AS ENUM (
    'PERSONAL_FREE',
    'PERSONAL_ADFREE',
    'PERSONAL_PRO',
    'PERSONAL_MAX',
    'CORP_FREE',
    'CORP_STANDARD'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "StripeSubscriptionStatus" AS ENUM (
    'NONE',
    'ACTIVE',
    'CANCEL_AT_PERIOD_END',
    'PAST_DUE',
    'CANCELED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "MembershipRole" AS ENUM ('OWNER', 'ADMIN', 'MEMBER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "MembershipStatus" AS ENUM ('ACTIVE', 'INVITED', 'REVOKED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. SystemConfig additions
ALTER TABLE "SystemConfig"
  ADD COLUMN IF NOT EXISTS "externalApiEnabled" BOOLEAN NOT NULL DEFAULT false;

-- 3. Tenant additions
ALTER TABLE "Tenant"
  ADD COLUMN IF NOT EXISTS "planCode" "PlanCode" NOT NULL DEFAULT 'PERSONAL_FREE',
  ADD COLUMN IF NOT EXISTS "isAdHidden" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "seatLimit" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "storageLimitMb" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS "modelLimit" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS "clashCheckMonthlyLimit" INTEGER DEFAULT 5,
  ADD COLUMN IF NOT EXISTS "clashCheckUsedMonth" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "clashCheckUsedCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "stripeCustomerId" TEXT,
  ADD COLUMN IF NOT EXISTS "stripeSubscriptionId" TEXT,
  ADD COLUMN IF NOT EXISTS "stripeStatus" "StripeSubscriptionStatus" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "currentPeriodEnd" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "apiEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "apiKeyHash" TEXT,
  ADD COLUMN IF NOT EXISTS "apiKeyPrefix" TEXT,
  ADD COLUMN IF NOT EXISTS "apiAllowedIps" TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE UNIQUE INDEX IF NOT EXISTS "Tenant_stripeCustomerId_key" ON "Tenant"("stripeCustomerId");
CREATE UNIQUE INDEX IF NOT EXISTS "Tenant_stripeSubscriptionId_key" ON "Tenant"("stripeSubscriptionId");

-- Backfill existing Tenant rows cleanly based on existing planType / maxBillableSeats
UPDATE "Tenant"
SET
  "planCode" = CASE "planType"::text
    WHEN 'PERSONAL_FREE' THEN 'PERSONAL_FREE'::"PlanCode"
    WHEN 'PERSONAL_PAID' THEN 'PERSONAL_PRO'::"PlanCode"
    WHEN 'CORPORATE_FREE' THEN 'CORP_FREE'::"PlanCode"
    WHEN 'CORPORATE_PAID' THEN 'CORP_STANDARD'::"PlanCode"
    ELSE 'PERSONAL_FREE'::"PlanCode"
  END,
  "isAdHidden" = CASE WHEN "planType"::text IN ('PERSONAL_PAID', 'CORPORATE_PAID') THEN true ELSE false END,
  "seatLimit" = CASE WHEN "tenantType"::text = 'PERSONAL' THEN 1 ELSE GREATEST(1, "maxBillableSeats") END,
  "storageLimitMb" = CASE "planType"::text
    WHEN 'PERSONAL_FREE' THEN 100
    WHEN 'PERSONAL_PAID' THEN 10240
    WHEN 'CORPORATE_FREE' THEN 1000
    WHEN 'CORPORATE_PAID' THEN 102400
    ELSE 100
  END,
  "modelLimit" = CASE "planType"::text
    WHEN 'PERSONAL_FREE' THEN 5
    WHEN 'PERSONAL_PAID' THEN 100
    WHEN 'CORPORATE_FREE' THEN 10
    WHEN 'CORPORATE_PAID' THEN 500
    ELSE 5
  END,
  "clashCheckMonthlyLimit" = CASE WHEN "planType"::text IN ('PERSONAL_PAID', 'CORPORATE_PAID') THEN NULL ELSE 5 END;

-- 4. User additions
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "googleSub" TEXT,
  ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "isSuspended" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS "User_googleSub_key" ON "User"("googleSub");

-- Backfill googleSub from unique firebaseUid if not duplicate
UPDATE "User" u
SET "googleSub" = u."firebaseUid"
WHERE u."firebaseUid" IS NOT NULL
  AND u."googleSub" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "User" u2 WHERE u2."id" <> u."id" AND u2."firebaseUid" = u."firebaseUid"
  );

-- 5. ModelSet additions
ALTER TABLE "ModelSet"
  ADD COLUMN IF NOT EXISTS "shareExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "clashSummaryJson" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "lastClashCheckedAt" TIMESTAMP(3);

-- 6. New tables: Membership, Invitation, GuestSharedModel, ModelSetCollaborator, StripeWebhookEvent
CREATE TABLE IF NOT EXISTS "Membership" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "role" "MembershipRole" NOT NULL DEFAULT 'MEMBER',
  "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Membership_userId_tenantId_key" ON "Membership"("userId", "tenantId");
CREATE INDEX IF NOT EXISTS "Membership_tenantId_status_idx" ON "Membership"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "Membership_userId_status_idx" ON "Membership"("userId", "status");

DO $$ BEGIN
  ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "Membership" ADD CONSTRAINT "Membership_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Backfill Membership for all existing users
INSERT INTO "Membership" ("id", "userId", "tenantId", "role", "status", "createdAt", "updatedAt")
SELECT
  'mbr_' || u."id",
  u."id",
  u."tenantId",
  CASE u."tenantRole"::text
    WHEN 'ADMIN_AND_USER' THEN 'OWNER'::"MembershipRole"
    WHEN 'ADMIN_ONLY' THEN 'ADMIN'::"MembershipRole"
    ELSE 'MEMBER'::"MembershipRole"
  END,
  CASE WHEN u."isActive" THEN 'ACTIVE'::"MembershipStatus" ELSE 'REVOKED'::"MembershipStatus" END,
  u."createdAt",
  CURRENT_TIMESTAMP
FROM "User" u
ON CONFLICT ("userId", "tenantId") DO NOTHING;

CREATE TABLE IF NOT EXISTS "Invitation" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "email" TEXT,
  "role" "MembershipRole" NOT NULL DEFAULT 'MEMBER',
  "maxUses" INTEGER NOT NULL DEFAULT 10,
  "usedCount" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Invitation_token_key" ON "Invitation"("token");
CREATE INDEX IF NOT EXISTS "Invitation_tenantId_isActive_idx" ON "Invitation"("tenantId", "isActive");

DO $$ BEGIN
  ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "GuestSharedModel" (
  "id" TEXT NOT NULL,
  "guestDeviceId" TEXT NOT NULL,
  "modelSetId" TEXT NOT NULL,
  "shareToken" TEXT NOT NULL,
  "lastViewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GuestSharedModel_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GuestSharedModel_guestDeviceId_modelSetId_key" ON "GuestSharedModel"("guestDeviceId", "modelSetId");
CREATE INDEX IF NOT EXISTS "GuestSharedModel_modelSetId_idx" ON "GuestSharedModel"("modelSetId");

DO $$ BEGIN
  ALTER TABLE "GuestSharedModel" ADD CONSTRAINT "GuestSharedModel_guestDeviceId_fkey" FOREIGN KEY ("guestDeviceId") REFERENCES "GuestDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "GuestSharedModel" ADD CONSTRAINT "GuestSharedModel_modelSetId_fkey" FOREIGN KEY ("modelSetId") REFERENCES "ModelSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ModelSetCollaborator" (
  "id" TEXT NOT NULL,
  "modelSetId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" "ProjectMemberRole" NOT NULL DEFAULT 'VIEWER_COMMENTER',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ModelSetCollaborator_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ModelSetCollaborator_modelSetId_userId_key" ON "ModelSetCollaborator"("modelSetId", "userId");
CREATE INDEX IF NOT EXISTS "ModelSetCollaborator_userId_idx" ON "ModelSetCollaborator"("userId");

DO $$ BEGIN
  ALTER TABLE "ModelSetCollaborator" ADD CONSTRAINT "ModelSetCollaborator_modelSetId_fkey" FOREIGN KEY ("modelSetId") REFERENCES "ModelSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ModelSetCollaborator" ADD CONSTRAINT "ModelSetCollaborator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "StripeWebhookEvent" (
  "id" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StripeWebhookEvent_pkey" PRIMARY KEY ("id")
);
