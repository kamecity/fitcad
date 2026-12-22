-- AlterTable: Separate management file name ("title") and title-block display title ("drawingTitle", empty falls back to "title")
ALTER TABLE "Drawing" ADD COLUMN IF NOT EXISTS "drawingTitle" TEXT NOT NULL DEFAULT '';

-- Data Cleanup: Remove abolished "defaultProjectName" key from Tenant.brandSettings (project name is now always resolved directly from Project.name)
UPDATE "Tenant"
SET "brandSettings" = ("brandSettings"::jsonb - 'defaultProjectName')::json
WHERE ("brandSettings"::jsonb ? 'defaultProjectName');
