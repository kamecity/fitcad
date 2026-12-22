-- Migration 14: Personal Free 10 drawings / 10MB quota unification, per-workspace comment titles, and sysadmin email lock

-- 1. Update SystemConfig & Tenant defaults for PERSONAL_FREE (10 drawings / 10 MB)
ALTER TABLE "SystemConfig"
  ALTER COLUMN "personalFreeMaxDrawings" SET DEFAULT 10,
  ALTER COLUMN "personalFreeMaxDbBytes" SET DEFAULT 10485760;

ALTER TABLE "Tenant"
  ALTER COLUMN "storageLimitMb" SET DEFAULT 10;

UPDATE "SystemConfig"
SET
  "personalFreeMaxDrawings" = 10,
  "personalFreeMaxDbBytes" = 10485760
WHERE "id" = 'default'
  AND ("personalFreeMaxDrawings" IN (30, 100) OR "personalFreeMaxDbBytes" IN (31457280, 104857600));

UPDATE "Tenant"
SET
  "storageLimitMb" = 10,
  "quotaMaxDrawings" = CASE WHEN "quotaMaxDrawings" IN (30, 100) THEN NULL ELSE "quotaMaxDrawings" END,
  "quotaMaxDbBytes" = CASE WHEN "quotaMaxDbBytes" IN (31457280, 104857600) THEN NULL ELSE "quotaMaxDbBytes" END
WHERE "planCode" IN ('PERSONAL_FREE', 'PERSONAL_ADFREE')
  AND "storageLimitMb" = 100;

-- 2. Add comment title columns for Personal profile, Corporate Membership (per-tenant), and GuestDevice
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "personalTitle" TEXT NOT NULL DEFAULT '';

ALTER TABLE "Membership"
  ADD COLUMN IF NOT EXISTS "commentTitle" TEXT NOT NULL DEFAULT '';

ALTER TABLE "GuestDevice"
  ADD COLUMN IF NOT EXISTS "guestTitle" TEXT NOT NULL DEFAULT '';

-- 3. Strictly lock SYSADMIN role to ryosuke.kamei@gmail.com only
UPDATE "User"
SET "systemRole" = 'NONE'
WHERE "systemRole" = 'SYSADMIN'
  AND LOWER("email") <> 'ryosuke.kamei@gmail.com';
