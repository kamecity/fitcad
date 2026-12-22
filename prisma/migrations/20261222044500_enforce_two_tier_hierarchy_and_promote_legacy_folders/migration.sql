-- Enforce 2-tier hierarchy (Tier 1: Project, Tier 2: Folder) while keeping Folder.parentId column for future expansion.
-- Promote legacy root folders stored under default "work" project (e.g. "大井町RC5階建 新築工事") to top-level Projects,
-- re-parent their child folders (e.g. "01_躯体施工図") as Tier-2 folders directly under the promoted Project,
-- and update all affected Drawing.projectId values safely (non-destructive).

DO $$
DECLARE
  f RECORD;
  target_proj_id TEXT;
BEGIN
  FOR f IN
    SELECT fld."id", fld."tenantId", fld."name", fld."projectId"
    FROM "Folder" fld
    INNER JOIN "Project" p ON p."id" = fld."projectId"
    WHERE fld."deletedAt" IS NULL
      AND fld."parentId" IS NULL
      AND p."isDefaultWork" = TRUE
      AND (
        EXISTS (
          SELECT 1 FROM "Folder" c
          WHERE c."parentId" = fld."id"
            AND c."deletedAt" IS NULL
        )
        OR EXISTS (
          SELECT 1 FROM "Project" existing_p
          WHERE existing_p."tenantId" = fld."tenantId"
            AND existing_p."name" = fld."name"
            AND existing_p."isDefaultWork" = FALSE
            AND existing_p."deletedAt" IS NULL
        )
      )
  LOOP
    SELECT ep."id" INTO target_proj_id
    FROM "Project" ep
    WHERE ep."tenantId" = f."tenantId"
      AND ep."name" = f."name"
      AND ep."isDefaultWork" = FALSE
      AND ep."deletedAt" IS NULL
    ORDER BY ep."createdAt" ASC
    LIMIT 1;

    IF target_proj_id IS NULL THEN
      target_proj_id := 'proj_prom_' || md5(f."id");
      INSERT INTO "Project" ("id", "tenantId", "name", "isDefaultWork", "sortOrder", "createdAt", "updatedAt")
      VALUES (target_proj_id, f."tenantId", f."name", FALSE, 1, NOW(), NOW());
    END IF;

    -- Move drawings placed directly inside legacy folder f to the promoted project root (folderId = NULL)
    UPDATE "Drawing"
    SET "projectId" = target_proj_id,
        "folderId" = NULL,
        "syncVersion" = "syncVersion" + 1
    WHERE "tenantId" = f."tenantId"
      AND "folderId" = f."id"
      AND "deletedAt" IS NULL;

    -- Re-link drawings inside child folders of f to the promoted project (preserve folderId)
    UPDATE "Drawing"
    SET "projectId" = target_proj_id,
        "syncVersion" = "syncVersion" + 1
    WHERE "tenantId" = f."tenantId"
      AND "folderId" IN (
        SELECT c."id" FROM "Folder" c
        WHERE c."parentId" = f."id"
          AND c."deletedAt" IS NULL
      )
      AND "deletedAt" IS NULL;

    -- Promote child folders of f to Tier-2 folders directly under the promoted project (parentId = NULL)
    UPDATE "Folder"
    SET "projectId" = target_proj_id,
        "parentId" = NULL,
        "syncVersion" = "syncVersion" + 1
    WHERE "tenantId" = f."tenantId"
      AND "parentId" = f."id"
      AND "deletedAt" IS NULL;

    -- Soft-delete the legacy wrapper folder f
    UPDATE "Folder"
    SET "deletedAt" = NOW(),
        "syncVersion" = "syncVersion" + 1
    WHERE "id" = f."id";
  END LOOP;

  -- Flatten any remaining active folders with parentId set
  UPDATE "Folder"
  SET "parentId" = NULL
  WHERE "parentId" IS NOT NULL
    AND "deletedAt" IS NULL;
END $$;
