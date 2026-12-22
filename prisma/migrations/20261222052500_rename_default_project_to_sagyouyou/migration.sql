-- Rename existing tenant default work projects ("work") to "作業用" while preserving isDefaultWork and all IDs/relations.
UPDATE "Project"
SET "name" = '作業用',
    "updatedAt" = NOW()
WHERE "isDefaultWork" = TRUE
  AND "deletedAt" IS NULL
  AND "name" <> '作業用';
